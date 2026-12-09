'use strict';

const crypto = require('node:crypto');

const TWITCH_AUTH = 'https://id.twitch.tv';
const TWITCH_HELIX = 'https://api.twitch.tv/helix';
const TWITCH_EVENTSUB_SOCKET = 'wss://eventsub.wss.twitch.tv/ws';
const TWITCH_SCOPES = Object.freeze([
  'moderator:read:followers',
  'channel:read:subscriptions',
  'channel:read:redemptions',
]);
const EVENT_SUBSCRIPTIONS = Object.freeze([
  { type: 'channel.follow', version: '2' },
  { type: 'channel.subscribe', version: '1' },
  { type: 'channel.subscription.gift', version: '1' },
  { type: 'channel.raid', version: '1' },
  { type: 'channel.channel_points_custom_reward_redemption.add', version: '1' },
]);
const MAX_CREDENTIAL_LENGTH = 8192;

class TwitchProviderError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'TwitchProviderError';
    this.permanent = Boolean(options.permanent);
    this.status = Number(options.status) || 0;
    this.reconnectUrl = typeof options.reconnectUrl === 'string' ? options.reconnectUrl : '';
  }
}

function cleanText(value, maxLength = 500) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function isLoopbackCallback(value) {
  try {
    const url = new URL(String(value || ''));
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const port = Number(url.port);
    return url.protocol === 'http:'
      && ['127.0.0.1', 'localhost', '::1'].includes(hostname)
      && Boolean(url.port) && Number.isInteger(port) && port >= 1 && port <= 65535
      && url.pathname === '/api/providers/twitch/callback'
      && !url.username && !url.password && !url.search && !url.hash;
  } catch (_) {
    return false;
  }
}

function isTwitchEventSubReconnectUrl(value) {
  try {
    const url = new URL(String(value || ''));
    const hostname = url.hostname.toLowerCase();
    return url.protocol === 'wss:'
      && (hostname === 'eventsub.wss.twitch.tv' || hostname.endsWith('.eventsub.wss.twitch.tv'))
      && (!url.port || url.port === '443')
      && url.pathname === '/ws'
      && url.searchParams.has('session_id')
      && !url.username && !url.password && !url.hash;
  } catch (_) {
    return false;
  }
}

function normalizeTwitchNotification(message) {
  if (!message || typeof message !== 'object') return null;
  const type = cleanText(message.payload && message.payload.subscription && message.payload.subscription.type, 100);
  const event = message.payload && message.payload.event;
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null;

  let kind = '';
  let name = '';
  let messageText = '';
  let recipient = '';
  let count = null;
  let customLabel = '';
  let createdAt = '';
  if (type === 'channel.follow') {
    kind = 'follow';
    name = event.user_name;
    createdAt = event.followed_at;
  } else if (type === 'channel.subscribe') {
    kind = event.is_gift ? 'giftSubscription' : 'subscription';
    name = event.user_name;
    createdAt = event.started_at || event.created_at || null;
  } else if (type === 'channel.subscription.gift') {
    kind = 'giftSubscription';
    name = event.is_anonymous ? 'Аноним' : event.user_name;
    count = Number(event.total) || 1;
    customLabel = event.tier;
    createdAt = event.created_at || event.createdAt || null;
  } else if (type === 'channel.raid') {
    kind = 'raid';
    name = event.from_broadcaster_user_name;
    count = Number(event.viewers) || 0;
    createdAt = event.started_at;
  } else if (type === 'channel.channel_points_custom_reward_redemption.add') {
    kind = 'reward';
    name = event.user_name;
    messageText = event.user_input;
    customLabel = event.reward && event.reward.title;
    createdAt = event.redeemed_at;
  } else {
    return null;
  }

  const metadata = message.metadata && typeof message.metadata === 'object' ? message.metadata : {};
  const id = cleanText(metadata.message_id || event.id, 180);
  if (!id) return null;
  const normalized = {
    provider: 'twitch',
    id: `twitch:${id}`,
    kind,
    name: cleanText(name, 100) || 'Аноним',
    message: cleanText(messageText, 2000),
    amount: null,
    currency: '',
    recipient: cleanText(recipient, 100),
    count: Number.isFinite(count) && count > 0 ? Math.min(100000, count) : null,
    customLabel: cleanText(customLabel, 160),
    createdAt: createdAt || null,
    sourceType: 'Twitch',
  };
  return normalized;
}

function decodeMessage(value) {
  if (typeof value === 'string') return value;
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (value instanceof ArrayBuffer) return Buffer.from(value).toString('utf8');
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  return String(value === undefined || value === null ? '' : value);
}

function openTwitchEventSubSession(options = {}) {
  const WebSocketImpl = options.WebSocketImpl || globalThis.WebSocket;
  const signal = options.signal;
  const setTimer = options.setTimeout || setTimeout;
  const clearTimer = options.clearTimeout || clearTimeout;
  if (!WebSocketImpl) return Promise.reject(new TwitchProviderError('WebSocket недоступен в Node.js.', { permanent: true }));
  if (signal && signal.aborted) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let socket;
    let settled = false;
    let welcomed = false;
    const connectionController = new AbortController();
    const connectionSignal = signal ? AbortSignal.any([signal, connectionController.signal]) : connectionController.signal;
    let messageQueue = Promise.resolve();
    let keepaliveTimeoutSeconds = 30;
    let keepaliveTimer = null;
    let handshakeTimer = null;
    const handlers = [];

    const removeListeners = () => {
      while (handlers.length) {
        try { handlers.pop()(); } catch (_) {}
      }
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    const finish = (error) => {
      if (settled) return;
      settled = true;
      connectionController.abort();
      clearTimer(keepaliveTimer);
      clearTimer(handshakeTimer);
      removeListeners();
      try { if (socket && socket.readyState !== 3) socket.close(); } catch (_) {}
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => finish();
    const onOpen = () => {};
    const onClose = () => finish(new TwitchProviderError('WebSocket EventSub закрыт.'));
    const onError = () => finish(new TwitchProviderError('Ошибка соединения Twitch EventSub.'));
    const armKeepalive = (seconds) => {
      clearTimer(keepaliveTimer);
      const timeout = Math.max(5000, Math.min(120000, Number(seconds) * 1000 || 30000));
      keepaliveTimer = setTimer(() => finish(new TwitchProviderError('Twitch EventSub не прислал keepalive вовремя.')), timeout + 5000);
    };
    const addListener = (type, handler) => {
      if (socket && typeof socket.addEventListener === 'function') {
        socket.addEventListener(type, handler);
        handlers.push(() => socket.removeEventListener(type, handler));
      } else if (socket && typeof socket.on === 'function') {
        socket.on(type, handler);
        handlers.push(() => socket.off ? socket.off(type, handler) : socket.removeListener(type, handler));
      }
    };
    const processMessage = async (raw) => {
      if (settled) return;
      const message = JSON.parse(decodeMessage(raw));
      if (!message || typeof message !== 'object' || !message.metadata || typeof message.metadata.message_type !== 'string') return;
      const messageType = message.metadata.message_type;
      if (messageType === 'session_welcome') {
        if (welcomed) return;
        const session = message.payload && message.payload.session;
        if (!session || typeof session.id !== 'string' || !session.id) {
          finish(new TwitchProviderError('Twitch не выдал ID EventSub-сессии.', { permanent: true }));
          return;
        }
        welcomed = true;
        keepaliveTimeoutSeconds = Number(session.keepalive_timeout_seconds) || 30;
        clearTimer(handshakeTimer);
        armKeepalive(keepaliveTimeoutSeconds);
        const subscribed = options.reuseSubscriptions
          ? Number(options.subscriptionCount)
          : await options.subscribe(session.id, connectionSignal);
        if (settled || connectionSignal.aborted) return;
        if (!Number.isFinite(Number(subscribed)) || Number(subscribed) < 1) {
          finish(new TwitchProviderError('Не удалось подписаться ни на одно событие Twitch.', { permanent: true }));
          return;
        }
        try { options.onConnected(Number(subscribed)); } catch (_) {}
        return;
      }
      if (messageType === 'session_keepalive') {
        armKeepalive(keepaliveTimeoutSeconds);
        return;
      }
      if (messageType === 'session_reconnect') {
        const reconnectUrl = message.payload && message.payload.session && message.payload.session.reconnect_url;
        if (!isTwitchEventSubReconnectUrl(reconnectUrl)) {
          finish(new TwitchProviderError('Twitch прислал некорректный адрес обновления EventSub.', { permanent: true }));
          return;
        }
        finish(new TwitchProviderError('Twitch обновляет EventSub-сессию.', { reconnectUrl }));
        return;
      }
      if (messageType === 'revocation') {
        const status = message.payload && message.payload.subscription && message.payload.subscription.status;
        finish(new TwitchProviderError(`Twitch отозвал подписку EventSub (${cleanText(status, 80) || 'unknown'}).`, { permanent: true }));
        return;
      }
      if (messageType === 'notification') {
        armKeepalive(keepaliveTimeoutSeconds);
        const normalized = normalizeTwitchNotification(message);
        if (normalized) {
          try { options.onEvent(normalized); } catch (_) {}
        }
        return;
      }
      if (welcomed) armKeepalive(keepaliveTimeoutSeconds);
    };
    const onMessage = (event) => {
      if (settled) return;
      const raw = event && typeof event === 'object' && 'data' in event ? event.data : event;
      messageQueue = messageQueue.then(() => processMessage(raw)).catch(() => {
        finish(new TwitchProviderError('Twitch прислал некорректное сообщение EventSub.'));
      });
    };

    try { socket = new WebSocketImpl(options.url || TWITCH_EVENTSUB_SOCKET); }
    catch (_) {
      reject(new TwitchProviderError('Не удалось открыть WebSocket Twitch EventSub.'));
      return;
    }
    addListener('open', onOpen);
    addListener('message', onMessage);
    addListener('close', onClose);
    addListener('error', onError);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) {
        finish();
        return;
      }
    }
    handshakeTimer = setTimer(() => finish(new TwitchProviderError('Twitch EventSub не прислал приветствие вовремя.')), 30000);
  });
}

class TwitchProviderManager {
  constructor(options = {}) {
    this.fetch = options.fetch || globalThis.fetch;
    this.WebSocketImpl = options.WebSocketImpl || globalThis.WebSocket;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : function () {};
    this.now = options.now || Date.now;
    this.timers = {
      setTimeout: options.setTimeout || setTimeout,
      clearTimeout: options.clearTimeout || clearTimeout,
    };
    this.requestTimeoutMs = Math.max(1000, Number(options.requestTimeoutMs) || 10000);
    this.pendingOAuth = null;
    this.session = null;
    this.status = { provider: 'twitch', label: 'Twitch', state: 'disconnected', connected: false, detail: '', updatedAt: this.now() };
  }

  _setStatus(state, detail = '') {
    this.status = { provider: 'twitch', label: 'Twitch', state, connected: state === 'connected', detail: cleanText(detail, 180), updatedAt: this.now() };
  }

  getStatus() {
    if (this.pendingOAuth && this.pendingOAuth.expiresAt <= this.now()) {
      this.pendingOAuth = null;
      if (this.status.state === 'connecting') this._setStatus('disconnected');
    }
    return { ...this.status };
  }

  beginOAuth(clientIdValue, clientSecretValue, channelValue, redirectUriValue) {
    const clientId = cleanText(clientIdValue, 256);
    const clientSecret = String(clientSecretValue || '').trim();
    const channelLogin = cleanText(channelValue, 25).toLowerCase();
    const redirectUri = String(redirectUriValue || '').trim();
    if (!clientId || clientId.length > 256 || /[\u0000-\u001f\u007f]/.test(clientId)) {
      throw new TwitchProviderError('Укажите корректный Twitch Client ID.', { permanent: true });
    }
    if (!clientSecret || clientSecret.length > MAX_CREDENTIAL_LENGTH || /[\u0000-\u001f\u007f]/.test(clientSecret)) {
      throw new TwitchProviderError('Укажите корректный Twitch Client Secret.', { permanent: true });
    }
    if (!/^[a-z0-9_]{1,25}$/.test(channelLogin)) {
      throw new TwitchProviderError('Укажите логин Twitch-канала латиницей.', { permanent: true });
    }
    if (!isLoopbackCallback(redirectUri)) {
      throw new TwitchProviderError('Callback должен вести на локальный адрес Dock.', { permanent: true });
    }
    const state = crypto.randomBytes(24).toString('hex');
    this.pendingOAuth = { clientId, clientSecret, channelLogin, redirectUri, state, expiresAt: this.now() + 10 * 60 * 1000 };
    this._setStatus('connecting', 'Ожидает подтверждения в браузере.');
    const authorizationUrl = new URL('/oauth2/authorize', TWITCH_AUTH);
    authorizationUrl.searchParams.set('client_id', clientId);
    authorizationUrl.searchParams.set('redirect_uri', redirectUri);
    authorizationUrl.searchParams.set('response_type', 'code');
    authorizationUrl.searchParams.set('scope', TWITCH_SCOPES.join(' '));
    authorizationUrl.searchParams.set('state', state);
    authorizationUrl.searchParams.set('force_verify', 'true');
    return { authorizationUrl: authorizationUrl.href, redirectUri };
  }

  async completeOAuth(params = {}) {
    const pending = this.pendingOAuth;
    const state = String(params.state || '');
    if (!pending || !state || pending.expiresAt <= this.now() || state !== pending.state) {
      throw new TwitchProviderError('Подтверждение Twitch не прошло проверку. Запустите подключение заново.', { permanent: true });
    }
    this.pendingOAuth = null;
    if (params.error) {
      this._setStatus('error', 'Авторизация отменена в Twitch.');
      throw new TwitchProviderError('Авторизация отменена в Twitch.', { permanent: true });
    }
    const code = String(params.code || '').trim();
    if (!code || code.length > 2048 || /[\u0000-\u001f\u007f]/.test(code)) {
      this._setStatus('error', 'Twitch не вернул код авторизации.');
      throw new TwitchProviderError('Twitch не вернул код авторизации.', { permanent: true });
    }

    this._setStatus('connecting', 'Проверяем доступ Twitch…');
    try {
      const tokenData = await this._requestJson(`${TWITCH_AUTH}/oauth2/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: pending.clientId,
          client_secret: pending.clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: pending.redirectUri,
        }),
      });
      const credentials = this._credentialsFromToken(tokenData, pending);
      const validation = await this._validateToken(credentials);
      if (validation.client_id !== credentials.clientId) throw new TwitchProviderError('Twitch выдал токен для другого приложения.', { permanent: true });
      const scopes = new Set(Array.isArray(validation.scopes) ? validation.scopes : []);
      const missing = TWITCH_SCOPES.filter((scope) => !scopes.has(scope));
      if (missing.length) throw new TwitchProviderError(`Не выданы разрешения Twitch: ${missing.join(', ')}. Подключите аккаунт повторно и подтвердите все запрошенные права.`, { permanent: true });
      const broadcaster = await this._getBroadcaster(credentials, pending.channelLogin);
      const userId = cleanText(validation.user_id, 128);
      if (!userId || broadcaster.id !== userId) {
        throw new TwitchProviderError('Авторизованный Twitch-аккаунт должен совпадать с логином канала.', { permanent: true });
      }
      credentials.broadcasterUserId = broadcaster.id;
      credentials.broadcasterLogin = broadcaster.login;
      credentials.userId = userId;
      this._activate(credentials);
      return this.getStatus();
    } catch (error) {
      const safeError = error instanceof TwitchProviderError ? error : new TwitchProviderError('Не удалось подключить Twitch.');
      this._setStatus('error', safeError.message);
      throw safeError;
    }
  }

  disconnect() {
    if (this.session) {
      this.session.controller.abort();
      this.session = null;
    }
    this.pendingOAuth = null;
    this._setStatus('disconnected');
    return this.getStatus();
  }

  close() { this.disconnect(); }

  _credentialsFromToken(tokenData, pending) {
    const accessToken = String(tokenData && tokenData.access_token || '').trim();
    const refreshToken = String(tokenData && tokenData.refresh_token || '').trim();
    const expiresIn = Number(tokenData && tokenData.expires_in);
    if (!accessToken || accessToken.length > MAX_CREDENTIAL_LENGTH || !refreshToken || refreshToken.length > MAX_CREDENTIAL_LENGTH
      || !Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new TwitchProviderError('Twitch не вернул корректные OAuth-токены.', { permanent: true });
    }
    return {
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      redirectUri: pending.redirectUri,
      channelLogin: pending.channelLogin,
      accessToken,
      refreshToken,
      expiresAt: this.now() + expiresIn * 1000,
      broadcasterUserId: '',
      broadcasterLogin: '',
      userId: '',
    };
  }

  async _requestJson(url, options = {}) {
    if (typeof this.fetch !== 'function') throw new TwitchProviderError('Fetch API недоступен в Node.js.', { permanent: true });
    const signal = options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(this.requestTimeoutMs)])
      : AbortSignal.timeout(this.requestTimeoutMs);
    let response;
    try { response = await this.fetch(url, { ...options, redirect: 'error', signal }); }
    catch (_) {
      if (options.signal && options.signal.aborted) throw new TwitchProviderError('Подключение Twitch остановлено.');
      throw new TwitchProviderError('Не удалось связаться с Twitch.');
    }
    if (!response || !response.ok) {
      const status = Number(response && response.status) || 0;
      try { if (response && response.body && response.body.cancel) await response.body.cancel(); } catch (_) {}
      throw new TwitchProviderError(status ? `Twitch: HTTP ${status}.` : 'Не удалось связаться с Twitch.', {
        permanent: status === 400 || status === 401 || status === 403,
        status,
      });
    }
    try { return await response.json(); }
    catch (_) { throw new TwitchProviderError('Twitch вернул некорректный ответ.'); }
  }

  async _validateToken(credentials, signal) {
    const result = await this._requestJson(`${TWITCH_AUTH}/oauth2/validate`, {
      headers: { Authorization: `OAuth ${credentials.accessToken}` },
      signal,
    });
    return result && typeof result === 'object' ? result : {};
  }

  async _getBroadcaster(credentials, channelLogin, signal) {
    const url = new URL(`${TWITCH_HELIX}/users`);
    url.searchParams.set('login', channelLogin);
    const result = await this._requestJson(url.href, {
      headers: { 'Client-ID': credentials.clientId, Authorization: `Bearer ${credentials.accessToken}` },
      signal,
    });
    const user = result && Array.isArray(result.data) ? result.data[0] : null;
    const id = cleanText(user && user.id, 128);
    const login = cleanText(user && user.login, 25).toLowerCase();
    if (!id || !login || login !== channelLogin) throw new TwitchProviderError('Не найден Twitch-канал с таким логином.', { permanent: true });
    return { id, login };
  }

  async _refreshCredentials(credentials, signal) {
    if (!credentials.refreshToken) throw new TwitchProviderError('Сеанс Twitch истёк. Подключите сервис заново.', { permanent: true, status: 401 });
    const tokenData = await this._requestJson(`${TWITCH_AUTH}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: credentials.refreshToken,
      }),
      signal,
    });
    const accessToken = String(tokenData && tokenData.access_token || '').trim();
    const refreshToken = String(tokenData && tokenData.refresh_token || '').trim();
    const expiresIn = Number(tokenData && tokenData.expires_in);
    if (!accessToken || !refreshToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new TwitchProviderError('Не удалось обновить OAuth-токен Twitch.', { permanent: true });
    }
    credentials.accessToken = accessToken;
    credentials.refreshToken = refreshToken;
    credentials.expiresAt = this.now() + expiresIn * 1000;
  }

  async _ensureFreshToken(credentials, signal) {
    if (credentials.expiresAt <= this.now() + 30000) await this._refreshCredentials(credentials, signal);
  }

  async _requestHelix(credentials, url, options = {}, signal) {
    await this._ensureFreshToken(credentials, signal);
    const headers = { ...(options.headers || {}), 'Client-ID': credentials.clientId, Authorization: `Bearer ${credentials.accessToken}` };
    try { return await this._requestJson(url, { ...options, headers, signal }); }
    catch (error) {
      if (!(error instanceof TwitchProviderError) || error.status !== 401) throw error;
      await this._refreshCredentials(credentials, signal);
      return this._requestJson(url, {
        ...options,
        headers: { ...(options.headers || {}), 'Client-ID': credentials.clientId, Authorization: `Bearer ${credentials.accessToken}` },
        signal,
      });
    }
  }

  async _subscribeToEvents(credentials, sessionId, signal) {
    let count = 0;
    for (const subscription of EVENT_SUBSCRIPTIONS) {
      const condition = subscription.type === 'channel.follow'
        ? { broadcaster_user_id: credentials.broadcasterUserId, moderator_user_id: credentials.userId }
        : subscription.type === 'channel.raid'
          ? { to_broadcaster_user_id: credentials.broadcasterUserId }
          : { broadcaster_user_id: credentials.broadcasterUserId };
      const result = await this._requestHelix(credentials, `${TWITCH_HELIX}/eventsub/subscriptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: subscription.type,
          version: subscription.version,
          condition,
          transport: { method: 'websocket', session_id: sessionId },
        }),
      }, signal);
      if (!result || !Array.isArray(result.data) || !result.data.some((item) => item && item.status === 'enabled')) {
        throw new TwitchProviderError(`Twitch не подтвердил подписку «${subscription.type}».`, { permanent: true });
      }
      count += 1;
    }
    return count;
  }

  _activate(credentials) {
    if (this.session) this.session.controller.abort();
    const session = { controller: new AbortController(), credentials };
    this.session = session;
    this._setStatus('connecting', 'Открываем Twitch EventSub…');
    this._runConnection(session).catch(() => {
      if (this.session === session) this._setStatus('error', 'Не удалось подключить Twitch EventSub.');
    });
  }

  async _runConnection(session) {
    const signal = session.controller.signal;
    let delay = 1000;
    let connectionUrl = TWITCH_EVENTSUB_SOCKET;
    let reuseSubscriptions = false;
    let subscriptionCount = 0;
    while (!signal.aborted && this.session === session) {
      let stable = false;
      try {
        await this._ensureFreshToken(session.credentials, signal);
        await openTwitchEventSubSession({
          url: connectionUrl,
          reuseSubscriptions,
          subscriptionCount,
          WebSocketImpl: this.WebSocketImpl,
          signal,
          setTimeout: this.timers.setTimeout,
          clearTimeout: this.timers.clearTimeout,
          subscribe: (sessionId, requestSignal) => this._subscribeToEvents(session.credentials, sessionId, requestSignal),
          onConnected: (count) => {
            stable = true;
            subscriptionCount = Number(count);
            if (reuseSubscriptions) {
              connectionUrl = TWITCH_EVENTSUB_SOCKET;
              reuseSubscriptions = false;
            }
            delay = 1000;
            if (this.session === session) this._setStatus('connected', `Twitch подключён: ${count} типов событий.`);
          },
          onEvent: (event) => { try { this.onEvent(event); } catch (_) {} },
        });
        if (!signal.aborted) throw new TwitchProviderError('Соединение Twitch EventSub закрыто.');
      } catch (error) {
        if (signal.aborted || this.session !== session) break;
        const providerError = error instanceof TwitchProviderError ? error : new TwitchProviderError('Не удалось подключиться к Twitch.');
        if (providerError.status === 401) session.credentials.expiresAt = 0;
        if (providerError.permanent) {
          this._setStatus('error', providerError.message);
          return;
        }
        if (providerError.reconnectUrl) {
          connectionUrl = providerError.reconnectUrl;
          reuseSubscriptions = true;
          delay = 0;
        } else if (reuseSubscriptions || connectionUrl !== TWITCH_EVENTSUB_SOCKET) {
          connectionUrl = TWITCH_EVENTSUB_SOCKET;
          reuseSubscriptions = false;
        }
        this._setStatus('reconnecting', stable ? 'Переподключаем Twitch EventSub…' : 'Twitch временно недоступен. Повторяем подключение.');
        await new Promise((resolve) => {
          if (signal.aborted) return resolve();
          let timer = null;
          const done = () => {
            if (timer !== null) this.timers.clearTimeout(timer);
            signal.removeEventListener('abort', done);
            resolve();
          };
          timer = this.timers.setTimeout(done, delay);
          signal.addEventListener('abort', done, { once: true });
        });
        delay = Math.min(30000, delay * 2);
      }
    }
  }
}

module.exports = {
  EVENT_SUBSCRIPTIONS,
  TWITCH_EVENTSUB_SOCKET,
  TWITCH_SCOPES,
  TwitchProviderError,
  TwitchProviderManager,
  isLoopbackCallback,
  isTwitchEventSubReconnectUrl,
  normalizeTwitchNotification,
  openTwitchEventSubSession,
};
