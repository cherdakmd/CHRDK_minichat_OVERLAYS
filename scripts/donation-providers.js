'use strict';

const crypto = require('node:crypto');

const DONATION_ALERTS_API = 'https://www.donationalerts.com';
const DONATION_ALERTS_SOCKET = 'wss://centrifugo.donationalerts.com/connection/websocket';
const DONATEPAY_API = 'https://donatepay.ru/api';
const DONATEPAY_SOCKET = 'wss://centrifugo.donatepay.ru/connection/websocket';
const DONATION_ALERTS_SCOPES = 'oauth-user-show oauth-donation-subscribe';
const REQUEST_TIMEOUT_MS = 10000;
const MAX_CREDENTIAL_LENGTH = 8192;
const MAX_DONATION_AMOUNT = 1000000000;
const PROVIDER_LABELS = Object.freeze({ donationalerts: 'DonationAlerts', donatepay: 'DonatePay' });

class ProviderError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'ProviderError';
    this.permanent = Boolean(options.permanent);
    this.status = Number(options.status) || 0;
  }
}

function cleanText(value, maxLength = 500) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function parseJsonValue(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch (_) { return null; }
}

function parseDonationAmount(value) {
  if (typeof value === 'string') {
    const normalized = value.trim().replace(/\s+/g, '').replace(',', '.');
    if (!/^(?:\d+)(?:\.\d{1,8})?$/.test(normalized)) return null;
    value = Number(normalized);
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_DONATION_AMOUNT) return null;
  return Math.round(amount * 100000000) / 100000000;
}

function firstTimestamp(...values) {
  return values.find((value) => (typeof value === 'number' && Number.isFinite(value))
    || (typeof value === 'string' && value.trim())) ?? null;
}

function normalizeCurrency(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return 'UNKNOWN';
  const currency = cleanText(value, 8);
  return currency || 'UNKNOWN';
}

function unwrapPublication(value) {
  let result = parseJsonValue(value);
  for (let depth = 0; depth < 3; depth += 1) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) break;
    const nested = result.data;
    if (!nested || typeof nested !== 'object' || Array.isArray(nested)) break;
    if (result.notification || nested.notification || nested.id !== undefined || nested.alert_type !== undefined) {
      if (nested.notification || nested.id !== undefined || nested.alert_type !== undefined) result = nested;
      else break;
    } else {
      result = nested;
    }
  }
  return result;
}

function normalizeDonationAlerts(payload) {
  const record = unwrapPublication(payload);
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  if (record.alert_type !== undefined && Number(record.alert_type) !== 1) return null;
  // Prefer a donation-specific key over a transport/frame ID so a provider
  // retry cannot count the same payment again under a different publication ID.
  const id = [record.donation_id, record.alert_id, record.id]
    .map((candidate) => cleanText(candidate, 160))
    .find(Boolean) || '';
  const amount = parseDonationAmount(record.amount ?? record.amount_in_user_currency ?? record.amount_main);
  if (!id || amount === null) return null;
  const donation = {
    provider: 'donationalerts',
    id,
    kind: 'donation',
    name: cleanText(record.username ?? record.name, 100) || 'Аноним',
    amount,
    currency: normalizeCurrency(record.currency ?? record.currency_code ?? record.currency_name),
    message: cleanText(record.message ?? record.comment, 2000),
  };
  const createdAt = firstTimestamp(record.created_at, record.createdAt, record.created, record.timestamp, record.time, record.date, record.date_created);
  if (createdAt !== null) donation.createdAt = createdAt;
  return donation;
}

function normalizeDonatePay(payload) {
  const record = unwrapPublication(payload);
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const notification = record.notification;
  if (!notification || String(notification.type || '').toLowerCase() !== 'donation') return null;
  const vars = parseJsonValue(notification.vars);
  if (!vars || typeof vars !== 'object' || Array.isArray(vars)) return null;
  const id = cleanText(notification.id ?? record.id ?? record.transaction?.id, 160);
  const amount = parseDonationAmount(vars.sum ?? record.transaction?.amount);
  if (!id || amount === null) return null;
  const donation = {
    provider: 'donatepay',
    id,
    kind: 'donation',
    name: cleanText(vars.name ?? vars.username, 100) || 'Аноним',
    amount,
    currency: normalizeCurrency(record.transaction?.currency ?? record.currency),
    message: cleanText(vars.comment ?? vars.message, 2000),
  };
  const createdAt = firstTimestamp(
    record.transaction?.created_at, record.transaction?.createdAt, record.transaction?.timestamp,
    record.created_at, record.createdAt, record.created, record.timestamp, record.time, record.date,
    notification.created_at, notification.createdAt, notification.timestamp, vars.created_at, vars.createdAt,
  );
  if (createdAt !== null) donation.createdAt = createdAt;
  return donation;
}

function decodeWebSocketMessage(data) {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8');
  return String(data === undefined || data === null ? '' : data);
}

function openCentrifugoSession(options) {
  const config = options || {};
  const WebSocketImpl = config.WebSocketImpl || globalThis.WebSocket;
  const signal = config.signal;
  const setTimer = config.setTimeout || setTimeout;
  const clearTimer = config.clearTimeout || clearTimeout;
  const setIntervalTimer = config.setInterval || setInterval;
  const clearIntervalTimer = config.clearInterval || clearInterval;
  if (!WebSocketImpl) return Promise.reject(new ProviderError('WebSocket недоступен в Node.js.', { permanent: true }));
  if (signal && signal.aborted) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let socket;
    let phase = 'connecting';
    let channel = '';
    let requestId = 2;
    let handshakeTimer = null;
    let pingTimer = null;
    let settled = false;
    const handlers = [];

    const addSocketListener = (type, handler) => {
      if (socket && typeof socket.addEventListener === 'function') {
        socket.addEventListener(type, handler);
        handlers.push(() => socket.removeEventListener(type, handler));
      } else if (socket && typeof socket.on === 'function') {
        socket.on(type, handler);
        handlers.push(() => socket.off ? socket.off(type, handler) : socket.removeListener(type, handler));
      }
    };

    const removeListeners = () => {
      while (handlers.length) {
        try { handlers.pop()(); } catch (_) {}
      }
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimer(handshakeTimer);
      clearIntervalTimer(pingTimer);
      removeListeners();
      try { if (socket && socket.readyState !== 3) socket.close(); } catch (_) {}
      if (error) reject(error);
      else resolve();
    };

    const send = (command) => {
      if (settled) return;
      try { socket.send(JSON.stringify(command)); } catch (_) { finish(new ProviderError('Не удалось отправить команду в WebSocket.')); }
    };

    const onAbort = () => finish();
    const onOpen = () => send({ id: 1, params: { token: config.token, name: 'minichat-overlays' } });
    const onClose = () => finish(new ProviderError('WebSocket закрыт.'));
    const onError = () => finish(new ProviderError('Ошибка соединения WebSocket.'));

    const onMessage = async (event) => {
      let text;
      try {
        const data = event && typeof event === 'object' && 'data' in event ? event.data : event;
        text = decodeWebSocketMessage(data);
      } catch (_) {
        finish(new ProviderError('Сервис прислал некорректный WebSocket-кадр.'));
        return;
      }
      for (const line of text.split('\n')) {
        if (settled || !line.trim()) continue;
        let message;
        try { message = JSON.parse(line); } catch (_) {
          finish(new ProviderError('Сервис прислал некорректный WebSocket-кадр.'));
          return;
        }
        if (!message || typeof message !== 'object' || Array.isArray(message)) continue;
        if (message.error) {
          const code = Number(message.error.code) || 0;
          finish(new ProviderError(`Сервис отклонил WebSocket-команду (${code || 'ошибка'}).`, { permanent: code === 109 || code === 110 }));
          return;
        }
        if (phase === 'connecting' && message.id === 1) {
          const clientId = message.result && message.result.client;
          if (typeof clientId !== 'string' || !clientId) {
            finish(new ProviderError('Не удалось авторизовать WebSocket-соединение.', { permanent: true }));
            return;
          }
          phase = 'authorizing';
          try {
            const subscription = await config.subscribe(clientId, signal);
            if (settled || (signal && signal.aborted)) return;
            if (!subscription || typeof subscription.channel !== 'string' || !subscription.channel) {
              finish(new ProviderError('Сервис не выдал канал донатов.', { permanent: true }));
              return;
            }
            channel = subscription.channel;
            phase = 'subscribing';
            send({ id: 2, method: 1, params: subscription });
          } catch (error) {
            finish(error instanceof ProviderError ? error : new ProviderError('Не удалось подписаться на канал донатов.'));
          }
          continue;
        }
        if (phase === 'subscribing' && message.id === 2) {
          if (message.result === undefined) {
            finish(new ProviderError('Сервис не подтвердил подписку на донаты.', { permanent: true }));
            return;
          }
          phase = 'subscribed';
          clearTimer(handshakeTimer);
          pingTimer = setIntervalTimer(() => send({ id: ++requestId, method: 7 }), 25000);
          try { config.onConnected(); } catch (_) {}
          continue;
        }
        if (phase !== 'subscribed' || message.id !== undefined || !message.result) continue;
        const publication = message.result;
        if (publication.channel !== channel) continue;
        if (Number(publication.type) === 3) {
          finish(new ProviderError('Подписка на канал донатов завершена.'));
          return;
        }
        if (publication.type !== undefined && Number(publication.type) !== 0) continue;
        let data = publication.data;
        if (data && typeof data === 'object' && !Array.isArray(data) && Object.prototype.hasOwnProperty.call(data, 'data')) data = data.data;
        try { config.onPublication(data); } catch (_) {}
      }
    };

    try {
      socket = new WebSocketImpl(config.url);
    } catch (_) {
      reject(new ProviderError('Не удалось открыть WebSocket.'));
      return;
    }

    addSocketListener('open', onOpen);
    addSocketListener('message', onMessage);
    addSocketListener('close', onClose);
    addSocketListener('error', onError);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) {
        finish();
        return;
      }
    }
    handshakeTimer = setTimer(() => finish(new ProviderError('Время ожидания ответа сервиса истекло.')), 20000);
  });
}

function waitForRetry(ms, signal, timers) {
  const setTimer = timers.setTimeout || setTimeout;
  const clearTimer = timers.clearTimeout || clearTimeout;
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    let timer = null;
    const done = () => {
      if (timer !== null) clearTimer(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    timer = setTimer(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

class DonationProviderManager {
  constructor(options = {}) {
    this.fetch = options.fetch || globalThis.fetch;
    this.WebSocketImpl = options.WebSocketImpl || globalThis.WebSocket;
    this.onDonation = typeof options.onDonation === 'function' ? options.onDonation : function () {};
    this.now = options.now || Date.now;
    this.timers = {
      setTimeout: options.setTimeout || setTimeout,
      clearTimeout: options.clearTimeout || clearTimeout,
      setInterval: options.setInterval || setInterval,
      clearInterval: options.clearInterval || clearInterval,
    };
    this.requestTimeoutMs = Math.max(1000, Number(options.requestTimeoutMs) || REQUEST_TIMEOUT_MS);
    this.connections = new Map();
    this.pendingOAuth = null;
    this.statuses = {
      donationalerts: { provider: 'donationalerts', label: PROVIDER_LABELS.donationalerts, state: 'disconnected', connected: false, detail: '', updatedAt: this.now() },
      donatepay: { provider: 'donatepay', label: PROVIDER_LABELS.donatepay, state: 'disconnected', connected: false, detail: '', updatedAt: this.now() },
    };
  }

  _setStatus(provider, state, detail = '') {
    this.statuses[provider] = {
      provider,
      label: PROVIDER_LABELS[provider],
      state,
      connected: state === 'connected',
      detail: cleanText(detail, 180),
      updatedAt: this.now(),
    };
  }

  getStatus() {
    if (this.pendingOAuth && this.pendingOAuth.expiresAt <= this.now()) {
      this.pendingOAuth = null;
      if (this.statuses.donationalerts.state === 'connecting') this._setStatus('donationalerts', 'disconnected');
    }
    return {
      providers: {
        donationalerts: { ...this.statuses.donationalerts },
        donatepay: { ...this.statuses.donatepay },
      },
    };
  }

  beginDonationAlertsOAuth(clientIdValue, clientSecretValue, redirectUriValue) {
    const clientId = cleanText(clientIdValue, 256);
    const clientSecret = String(clientSecretValue || '').trim();
    const redirectUri = String(redirectUriValue || '').trim();
    if (!clientId || clientId.length > 256 || /[\u0000-\u001f\u007f]/.test(clientId)) {
      throw new ProviderError('Укажите корректный Client ID DonationAlerts.', { permanent: true });
    }
    if (!clientSecret || clientSecret.length > MAX_CREDENTIAL_LENGTH || /[\u0000-\u001f\u007f]/.test(clientSecret)) {
      throw new ProviderError('Укажите корректный Client Secret DonationAlerts.', { permanent: true });
    }
    if (!isLoopbackCallback(redirectUri)) {
      throw new ProviderError('Callback должен вести на локальный адрес Dock.', { permanent: true });
    }
    const state = crypto.randomBytes(24).toString('hex');
    this.pendingOAuth = {
      state,
      clientId,
      clientSecret,
      redirectUri,
      expiresAt: this.now() + 10 * 60 * 1000,
    };
    this._setStatus('donationalerts', 'connecting', 'Ожидает подтверждения в окне входа.');
    const authorizationUrl = new URL('/oauth/authorize', DONATION_ALERTS_API);
    authorizationUrl.searchParams.set('client_id', clientId);
    authorizationUrl.searchParams.set('redirect_uri', redirectUri);
    authorizationUrl.searchParams.set('response_type', 'code');
    authorizationUrl.searchParams.set('scope', DONATION_ALERTS_SCOPES);
    authorizationUrl.searchParams.set('state', state);

    const loginUrl = new URL('/auth/login', DONATION_ALERTS_API);
    loginUrl.searchParams.set('redirectTo', authorizationUrl.href);
    return { authorizationUrl: loginUrl.href, redirectUri };
  }

  async completeDonationAlertsOAuth(params = {}) {
    const state = String(params.state || '');
    const pending = this.pendingOAuth;
    if (!pending || !state || pending.expiresAt <= this.now() || state !== pending.state) {
      throw new ProviderError('Подтверждение DonationAlerts не прошло проверку. Запустите подключение заново.', { permanent: true });
    }
    this.pendingOAuth = null;
    if (params.error) {
      this._setStatus('donationalerts', 'error', 'Авторизация отменена в DonationAlerts.');
      throw new ProviderError('Авторизация отменена в DonationAlerts.', { permanent: true });
    }
    const code = String(params.code || '').trim();
    if (!code || code.length > 2048 || /[\u0000-\u001f\u007f]/.test(code)) {
      this._setStatus('donationalerts', 'error', 'DonationAlerts не вернул код авторизации.');
      throw new ProviderError('DonationAlerts не вернул код авторизации.', { permanent: true });
    }
    this._setStatus('donationalerts', 'connecting', 'Проверяем доступ DonationAlerts…');
    try {
      const tokenData = await this._requestJson('donationalerts', `${DONATION_ALERTS_API}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: pending.clientId,
          client_secret: pending.clientSecret,
          code,
          redirect_uri: pending.redirectUri,
        }),
      });
      const credentials = this._makeDonationAlertsCredentials(tokenData, pending);
      const context = await this._getDonationAlertsContext(credentials);
      this._activate('donationalerts', credentials, context);
      return this.getStatus().providers.donationalerts;
    } catch (error) {
      const safeError = error instanceof ProviderError ? error : new ProviderError('Не удалось подключиться к DonationAlerts.');
      this._setStatus('donationalerts', 'error', safeError.message);
      throw safeError;
    }
  }

  async connectDonatePay(accessTokenValue) {
    const accessToken = String(accessTokenValue || '').trim();
    if (!accessToken || accessToken.length > MAX_CREDENTIAL_LENGTH || /[\u0000-\u001f\u007f]/.test(accessToken)) {
      throw new ProviderError('Укажите корректный API-токен DonatePay.', { permanent: true });
    }
    this._setStatus('donatepay', 'connecting', 'Проверяем API-токен DonatePay…');
    try {
      const context = await this._getDonatePayContext(accessToken);
      this._activate('donatepay', { accessToken }, context);
      return this.getStatus().providers.donatepay;
    } catch (error) {
      this._setStatus('donatepay', 'error', error instanceof ProviderError ? error.message : 'Не удалось подключиться к DonatePay.');
      throw error instanceof ProviderError ? error : new ProviderError('Не удалось подключиться к DonatePay.');
    }
  }

  disconnect(provider) {
    if (!Object.prototype.hasOwnProperty.call(this.statuses, provider)) {
      throw new ProviderError('Неизвестный донатный сервис.', { permanent: true });
    }
    const session = this.connections.get(provider);
    if (session) {
      this.connections.delete(provider);
      session.controller.abort();
    }
    if (provider === 'donationalerts') this.pendingOAuth = null;
    this._setStatus(provider, 'disconnected');
    return this.getStatus().providers[provider];
  }

  close() {
    for (const provider of Object.keys(this.statuses)) {
      const session = this.connections.get(provider);
      if (session) session.controller.abort();
      this.connections.delete(provider);
      this._setStatus(provider, 'disconnected');
    }
    this.pendingOAuth = null;
  }

  _makeDonationAlertsCredentials(tokenData, pending) {
    const accessToken = String(tokenData && tokenData.access_token || '').trim();
    const refreshToken = String(tokenData && tokenData.refresh_token || '').trim();
    if (!accessToken || accessToken.length > MAX_CREDENTIAL_LENGTH || refreshToken.length > MAX_CREDENTIAL_LENGTH) {
      throw new ProviderError('DonationAlerts не выдал корректные токены.', { permanent: true });
    }
    const expiresIn = Number(tokenData.expires_in);
    return {
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      redirectUri: pending.redirectUri,
      accessToken,
      refreshToken,
      expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? this.now() + expiresIn * 1000 : 0,
    };
  }

  async _requestJson(provider, url, options = {}) {
    if (typeof this.fetch !== 'function') throw new ProviderError('Fetch API недоступен в Node.js.', { permanent: true });
    const label = PROVIDER_LABELS[provider];
    const signal = options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(this.requestTimeoutMs)])
      : AbortSignal.timeout(this.requestTimeoutMs);
    let response;
    try {
      response = await this.fetch(url, { ...options, redirect: 'error', signal });
    } catch (_) {
      if (options.signal && options.signal.aborted) throw new ProviderError('Подключение остановлено.');
      throw new ProviderError(`Не удалось связаться с ${label}.`);
    }
    if (!response || !response.ok) {
      const status = Number(response && response.status) || 0;
      try { if (response && response.body && response.body.cancel) await response.body.cancel(); } catch (_) {}
      const permanent = status === 401 || status === 403;
      throw new ProviderError(
        status ? `${label}: HTTP ${status}.` : `Не удалось связаться с ${label}.`,
        { permanent, status },
      );
    }
    try {
      return await response.json();
    } catch (_) {
      throw new ProviderError(`${label} вернул некорректный ответ.`);
    }
  }

  async _refreshDonationAlertsCredentials(credentials) {
    if (!credentials.refreshToken) {
      throw new ProviderError('Сеанс DonationAlerts истёк. Отключите и подключите сервис заново.', { permanent: true, status: 401 });
    }
    const tokenData = await this._requestJson('donationalerts', `${DONATION_ALERTS_API}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
        refresh_token: credentials.refreshToken,
        redirect_uri: credentials.redirectUri,
        scope: DONATION_ALERTS_SCOPES,
      }),
    });
    const updated = this._makeDonationAlertsCredentials(tokenData, credentials);
    credentials.accessToken = updated.accessToken;
    credentials.refreshToken = updated.refreshToken || credentials.refreshToken;
    credentials.expiresAt = updated.expiresAt;
  }

  async _getDonationAlertsContext(credentials, signal) {
    if (credentials.expiresAt && credentials.expiresAt <= this.now() + 30000) {
      await this._refreshDonationAlertsCredentials(credentials);
    }
    const requestProfile = async () => this._requestJson('donationalerts', `${DONATION_ALERTS_API}/api/v1/user/oauth`, {
      headers: { Authorization: `Bearer ${credentials.accessToken}` },
      signal,
    });
    let profile;
    try {
      profile = await requestProfile();
    } catch (error) {
      if (error instanceof ProviderError && error.status === 401 && credentials.refreshToken) {
        await this._refreshDonationAlertsCredentials(credentials);
        profile = await requestProfile();
      } else {
        throw error;
      }
    }
    const user = profile && profile.data;
    const userId = user && String(user.id || '').trim();
    const socketToken = user && String(user.socket_connection_token || '').trim();
    if (!userId || userId.length > 128 || !socketToken || socketToken.length > MAX_CREDENTIAL_LENGTH) {
      throw new ProviderError('DonationAlerts вернул некорректный профиль.');
    }
    return { userId, socketToken, channel: `$alerts:donation_${userId}` };
  }

  async _getDonationAlertsSubscriptionToken(credentials, context, clientId, signal) {
    const result = await this._requestJson('donationalerts', `${DONATION_ALERTS_API}/api/v1/centrifuge/subscribe`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ client: clientId, channels: [context.channel] }),
      signal,
    });
    const channels = Array.isArray(result && result.channels) ? result.channels : [];
    const match = channels.find((item) => item && item.channel === context.channel && typeof item.token === 'string' && item.token);
    if (!match) throw new ProviderError('DonationAlerts не разрешил подписку на канал донатов.', { permanent: true });
    return { channel: context.channel, token: match.token };
  }

  async _getDonatePayContext(accessToken, signal) {
    const profileUrl = new URL(`${DONATEPAY_API}/v1/user`);
    profileUrl.searchParams.set('access_token', accessToken);
    const profile = await this._requestJson('donatepay', profileUrl.href, { signal });
    if (profile && ['error', 'fail'].includes(String(profile.status || '').toLowerCase())) {
      throw new ProviderError('DonatePay отклонил API-токен.', { permanent: true, status: 401 });
    }
    if (profile && profile.status && String(profile.status).toLowerCase() !== 'success') {
      throw new ProviderError('DonatePay вернул некорректный профиль.');
    }
    const userId = profile && profile.data && String(profile.data.id || '').trim();
    if (!userId || userId.length > 128) throw new ProviderError('DonatePay вернул некорректный профиль.');
    const socketTokenResponse = await this._requestJson('donatepay', `${DONATEPAY_API}/v2/socket/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: accessToken }),
      signal,
    });
    const socketToken = String(socketTokenResponse && socketTokenResponse.token || '').trim();
    if (!socketToken || socketToken.length > MAX_CREDENTIAL_LENGTH) {
      throw new ProviderError('DonatePay не выдал токен WebSocket.', { permanent: true });
    }
    return { userId, socketToken, channel: `notifications#${userId}` };
  }

  _activate(provider, credentials, firstContext) {
    const previous = this.connections.get(provider);
    if (previous) previous.controller.abort();
    const session = { controller: new AbortController(), credentials, firstContext };
    this.connections.set(provider, session);
    this._setStatus(provider, 'connecting', `Подключаемся к ${PROVIDER_LABELS[provider]}…`);
    this._runConnection(provider, session).catch(() => {
      if (this.connections.get(provider) === session) this._setStatus(provider, 'error', `Не удалось подключиться к ${PROVIDER_LABELS[provider]}.`);
    });
  }

  async _runConnection(provider, session) {
    const signal = session.controller.signal;
    let delay = 1000;
    while (!signal.aborted && this.connections.get(provider) === session) {
      try {
        let context = session.firstContext;
        session.firstContext = null;
        if (!context) {
          context = provider === 'donatepay'
            ? await this._getDonatePayContext(session.credentials.accessToken, signal)
            : await this._getDonationAlertsContext(session.credentials, signal);
        }
        await openCentrifugoSession({
          url: provider === 'donatepay' ? DONATEPAY_SOCKET : DONATION_ALERTS_SOCKET,
          token: context.socketToken,
          WebSocketImpl: this.WebSocketImpl,
          signal,
          setTimeout: this.timers.setTimeout,
          clearTimeout: this.timers.clearTimeout,
          setInterval: this.timers.setInterval,
          clearInterval: this.timers.clearInterval,
          subscribe: (clientId, requestSignal) => provider === 'donatepay'
            ? Promise.resolve({ channel: context.channel })
            : this._getDonationAlertsSubscriptionToken(session.credentials, context, clientId, requestSignal),
          onConnected: () => {
            if (this.connections.get(provider) === session) this._setStatus(provider, 'connected', `${PROVIDER_LABELS[provider]} подключён.`);
          },
          onPublication: (payload) => {
            const donation = provider === 'donatepay' ? normalizeDonatePay(payload) : normalizeDonationAlerts(payload);
            if (donation) {
              try { this.onDonation(donation); } catch (_) {}
            }
          },
        });
        if (!signal.aborted) throw new ProviderError('Соединение с сервисом закрыто.');
      } catch (error) {
        if (signal.aborted || this.connections.get(provider) !== session) break;
        const providerError = error instanceof ProviderError ? error : new ProviderError(`Не удалось подключиться к ${PROVIDER_LABELS[provider]}.`);
        if (provider === 'donationalerts' && providerError.status === 401 && session.credentials.refreshToken) session.credentials.expiresAt = 1;
        if (providerError.permanent) {
          this._setStatus(provider, 'error', providerError.message);
          return;
        }
        this._setStatus(provider, 'reconnecting', `${PROVIDER_LABELS[provider]} временно недоступен. Повторяем подключение.`);
        await waitForRetry(delay, signal, this.timers);
        delay = Math.min(30000, delay * 2);
      }
    }
  }
}

function isLoopbackCallback(value) {
  try {
    const url = new URL(String(value || ''));
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return url.protocol === 'http:'
      && ['127.0.0.1', 'localhost', '::1'].includes(hostname)
      && url.pathname === '/api/donations/donationalerts/callback'
      && !url.username && !url.password && !url.search && !url.hash;
  } catch (_) {
    return false;
  }
}

module.exports = {
  DonationProviderManager,
  ProviderError,
  normalizeDonationAlerts,
  normalizeDonatePay,
  openCentrifugoSession,
  DONATION_ALERTS_SCOPES,
};
