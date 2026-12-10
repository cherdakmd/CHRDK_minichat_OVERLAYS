'use strict';

const crypto = require('node:crypto');

const VKLIVE_AUTH = 'https://auth.live.vkvideo.ru/app/oauth2/authorize';
const VKLIVE_API = 'https://api.live.vkvideo.ru';
const VKLIVE_TOKEN_URL = `${VKLIVE_API}/oauth/server/token`;
const VKLIVE_PUBSUB_URL = 'wss://pubsub-dev.live.vkvideo.ru/connection/websocket?format=json&cf_protocol_version=v2';
const VKLIVE_SCOPES = Object.freeze(['channel:points']);
const MAX_CREDENTIAL_LENGTH = 8192;
const REQUEST_TIMEOUT_MS = 10000;
const EVENT_KIND_BY_TYPE = Object.freeze({
  channel_stream_start: 'other',
  channel_stream_pause: 'other',
  channel_stream_resume: 'other',
  channel_stream_stop: 'other',
  channel_stream_settings_change: 'other',
  channel_stream_record_new: 'other',
  channel_follow_create: 'follow',
  follow_create: 'follow',
  follow: 'follow',
  channel_follow_delete: 'other',
  follow_delete: 'other',
  channel_subscription_create: 'subscription',
  channel_subscription_renew: 'subscription',
  channel_subscription_change: 'subscription',
  channel_subscription_delete: 'other',
  subscription_delete: 'other',
  subscription_create: 'subscription',
  subscription_renew: 'subscription',
  channel_subscription_gift_buy: 'giftSubscription',
  channel_subscription_gift_give: 'giftSubscription',
  subscription_gift_buy: 'giftSubscription',
  subscription_gift_give: 'giftSubscription',
  raid_start: 'raid',
  channel_raid_start: 'raid',
  channel_points_reward_demand_create: 'reward',
  channel_point_reward_demand_create: 'reward',
});

class VkLiveProviderError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'VkLiveProviderError';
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

function parseObject(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch (_) { return null; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function get(object, names) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) return undefined;
  const keys = Object.keys(object);
  for (const name of names) {
    const key = keys.find((candidate) => candidate.toLowerCase() === name.toLowerCase());
    if (key !== undefined && object[key] !== undefined && object[key] !== null) return object[key];
  }
  return undefined;
}

function pathValue(object, path) {
  let current = object;
  for (const part of path.split('.')) {
    current = get(current, [part]);
    if (current === undefined || current === null) return undefined;
  }
  return current;
}

function normalizeWireType(value) {
  return cleanText(value, 100).toLowerCase().replace(/[.\s-]+/g, '_');
}

function findTypedEvent(value) {
  const root = parseObject(value);
  if (!root) return null;
  const seen = new Set();
  const queue = [root];
  const nestedNames = ['event', 'payload', 'data', 'result', 'notification'];
  while (queue.length) {
    const current = queue.shift();
    if (!current || typeof current !== 'object' || Array.isArray(current) || seen.has(current)) continue;
    seen.add(current);
    const type = normalizeWireType(get(current, ['type', 'event_type', 'eventType', 'kind']));
    if (EVENT_KIND_BY_TYPE[type]) return { root, event: current, type };
    for (const name of nestedNames) {
      const nested = get(current, [name]);
      if (nested && typeof nested === 'object') queue.push(nested);
    }
  }
  return null;
}

function userName(value) {
  return cleanText(get(value, ['nick', 'nickname', 'name', 'username', 'user_name']), 100);
}

function messagePartsText(parts) {
  if (!Array.isArray(parts)) return cleanText(parts, 2000);
  return cleanText(parts.map((part) => {
    if (typeof part === 'string' || typeof part === 'number') return String(part);
    const content = pathValue(part, 'text.content') ?? pathValue(part, 'content') ?? get(part, ['text', 'value']);
    return cleanText(content, 1000);
  }).filter(Boolean).join(' '), 2000);
}

function eventTime(root, event, data) {
  const raw = get(event, ['time', 'created_at', 'createdAt', 'timestamp'])
    ?? get(root, ['time', 'created_at', 'createdAt', 'timestamp'])
    ?? get(data, ['time', 'created_at', 'createdAt', 'timestamp']);
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const number = Number(raw);
    return Number.isFinite(number) ? number : raw.trim().slice(0, 64);
  }
  return null;
}

/**
 * Convert VK Video Live PubSub/webhook-shaped event envelopes into MiniChat events.
 * Point-reward redemptions remain `reward`; this provider does not claim a cash donation.
 */
function normalizeVkLiveEvent(value) {
  const match = findTypedEvent(value);
  if (!match) return null;
  const { root, event, type } = match;
  const kind = EVENT_KIND_BY_TYPE[type];
  const data = parseObject(get(event, ['data', 'payload'])) || event;
  const eventObjects = [event, data, root];
  let name = '';
  let message = '';
  let recipient = '';
  let customLabel = '';
  let count = null;

  if (type.startsWith('channel_stream_')) {
    const streamKey = type === 'channel_stream_record_new' ? 'stream_record' : 'stream';
    const stream = parseObject(get(data, [streamKey])) || data;
    const streamLabels = {
      channel_stream_start: 'Эфир начался',
      channel_stream_pause: 'Эфир приостановлен',
      channel_stream_resume: 'Эфир продолжился',
      channel_stream_stop: 'Эфир завершён',
      channel_stream_settings_change: 'Настройки эфира изменены',
      channel_stream_record_new: 'Создана запись эфира',
    };
    customLabel = streamLabels[type] || 'Событие эфира';
    name = userName(get(stream, ['owner', 'channel']) || get(event, ['user'])) || 'VK Video Live';
    message = cleanText(get(stream, ['title']), 2000);
  } else if (kind === 'follow' || type === 'channel_follow_delete' || type === 'follow_delete') {
    const follow = parseObject(get(data, ['follow'])) || data;
    name = userName(get(follow, ['follower']) || get(data, ['user', 'follower']));
    if (type === 'channel_follow_delete' || type === 'follow_delete') customLabel = 'Отписка от канала';
  } else if (kind === 'subscription' || type === 'channel_subscription_delete' || type === 'subscription_delete') {
    const subscription = parseObject(get(data, ['subscription'])) || data;
    name = userName(get(subscription, ['subscriber', 'donator', 'user']) || get(data, ['user']));
    const level = parseObject(get(subscription, ['level']));
    customLabel = cleanText(level && get(level, ['name', 'title']), 160);
    if (type === 'channel_subscription_delete' || type === 'subscription_delete') customLabel = 'Отмена подписки';
    message = messagePartsText(get(subscription, ['message_parts', 'message']));
  } else if (kind === 'giftSubscription') {
    const subscription = parseObject(get(data, ['subscription'])) || data;
    const isAnonymous = Boolean(get(subscription, ['is_anonymous', 'anonymous']));
    const donator = get(subscription, ['donator', 'gifter', 'user']);
    const subscriber = get(subscription, ['subscriber', 'recipient']);
    name = isAnonymous ? 'Аноним' : userName(donator) || userName(subscriber);
    recipient = userName(subscriber);
    const rawCount = Number(get(subscription, ['count', 'total', 'quantity']));
    if (Number.isFinite(rawCount) && rawCount > 0) count = Math.min(100000, Math.round(rawCount));
    else if (type === 'channel_subscription_gift_give' || type === 'subscription_gift_give') count = 1;
    const level = parseObject(get(subscription, ['level']));
    customLabel = cleanText(level && get(level, ['name', 'title']), 160);
  } else if (kind === 'raid') {
    const raid = parseObject(get(data, ['raid'])) || data;
    const source = parseObject(get(raid, ['source'])) || raid;
    name = userName(get(source, ['owner', 'channel']) || get(raid, ['owner', 'channel']));
    const rawCount = Number(get(raid, ['raiders_count', 'viewers', 'count']));
    if (Number.isFinite(rawCount) && rawCount > 0) count = Math.min(100000, Math.round(rawCount));
  } else if (kind === 'reward') {
    const demand = parseObject(get(data, ['demand'])) || data;
    name = userName(get(demand, ['user', 'redeemer']) || get(data, ['user']));
    message = messagePartsText(get(demand, ['message_parts', 'message']));
    const reward = parseObject(get(demand, ['reward']));
    customLabel = cleanText(reward && get(reward, ['name', 'title', 'label']), 160);
  }

  if (!name) name = 'Аноним';
  const createdAt = eventTime(root, event, data);
  let rawId;
  for (const object of eventObjects) {
    rawId = get(object, ['id', 'event_id', 'eventId', 'message_id']);
    if (rawId !== undefined && rawId !== null && String(rawId).trim()) break;
  }
  if (rawId === undefined || rawId === null || !String(rawId).trim()) {
    const stableData = [type, createdAt, name, recipient, message, customLabel, count].join('\u0000');
    rawId = `event-${crypto.createHash('sha256').update(stableData).digest('hex').slice(0, 32)}`;
  }
  const id = String(rawId).slice(0, 160);
  const normalized = {
    provider: 'vklive',
    id: id.startsWith('vklive:') ? id : `vklive:${id}`,
    kind,
    name,
    message,
    recipient,
    customLabel,
    sourceType: 'VK Video Live',
  };
  if (count !== null) normalized.count = count;
  if (createdAt !== null) normalized.createdAt = createdAt;
  return normalized;
}

function normalizeVkLiveEvents(value) {
  if (Array.isArray(value)) return value.flatMap(normalizeVkLiveEvents);
  const root = parseObject(value);
  if (!root) return [];
  const batch = get(root, ['events', 'messages', 'notifications']);
  if (Array.isArray(batch)) return batch.flatMap(normalizeVkLiveEvents);
  const event = normalizeVkLiveEvent(root);
  if (event) return [event];
  for (const key of ['event', 'payload', 'data', 'result', 'notification']) {
    const nested = get(root, [key]);
    if (nested && typeof nested === 'object') {
      const nestedEvents = normalizeVkLiveEvents(nested);
      if (nestedEvents.length) return nestedEvents;
    }
  }
  return [];
}

function decodeWebSocketMessage(value) {
  if (typeof value === 'string') return value;
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (value instanceof ArrayBuffer) return Buffer.from(value).toString('utf8');
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  return String(value === undefined || value === null ? '' : value);
}

function isVkLiveCallback(value) {
  try {
    const url = new URL(String(value || ''));
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const port = Number(url.port);
    return url.protocol === 'http:'
      && ['127.0.0.1', 'localhost', '::1'].includes(hostname)
      && Boolean(url.port) && Number.isInteger(port) && port >= 1 && port <= 65535
      && url.pathname === '/api/providers/vklive/callback'
      && !url.username && !url.password && !url.search && !url.hash;
  } catch (_) {
    return false;
  }
}

function verifyVkLiveWebhookSignature(eventText, signatureValue, signatureKeyValue) {
  const event = typeof eventText === 'string' ? eventText : '';
  const signature = String(signatureValue || '').trim().toLowerCase();
  const signatureKey = String(signatureKeyValue || '');
  if (!event || !signatureKey || signatureKey.length > MAX_CREDENTIAL_LENGTH || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = crypto.createHash('sha256').update(event + signatureKey).digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function makeSocketError(message, options = {}) {
  return new VkLiveProviderError(message, options);
}

function openVkLivePubSubSession(options = {}) {
  const WebSocketImpl = options.WebSocketImpl || globalThis.WebSocket;
  const signal = options.signal;
  const setTimer = options.setTimeout || setTimeout;
  const clearTimer = options.clearTimeout || clearTimeout;
  if (!WebSocketImpl) return Promise.reject(new VkLiveProviderError('WebSocket недоступен в Node.js.', { permanent: true }));
  if (signal && signal.aborted) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let socket;
    let settled = false;
    let authenticated = false;
    let subscribed = false;
    let nextId = 2;
    let handshakeTimer = null;
    let idleTimer = null;
    let pongRequired = false;
    const handlers = [];
    const pending = new Map();

    const addListener = (type, handler) => {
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
      clearTimer(idleTimer);
      for (const item of pending.values()) {
        clearTimer(item.timer);
        item.reject(makeSocketError('Подписка на VK Video Live была прервана.'));
      }
      pending.clear();
      removeListeners();
      try { if (socket && socket.readyState !== 3) socket.close(); } catch (_) {}
      if (error) reject(error);
      else resolve();
    };

    const send = (payload) => {
      if (settled) return false;
      try {
        socket.send(JSON.stringify(payload));
        return true;
      } catch (_) {
        finish(makeSocketError('Не удалось отправить команду в VK Video Live PubSub.'));
        return false;
      }
    };

    const armIdleTimer = () => {
      clearTimer(idleTimer);
      if (!subscribed) return;
      idleTimer = setTimer(() => finish(makeSocketError('VK Video Live PubSub не прислал ответ вовремя.')), 75000);
    };

    const onAbort = () => finish();
    const onClose = () => finish(makeSocketError('Соединение VK Video Live PubSub закрыто.'));
    const onError = () => finish(makeSocketError('Ошибка соединения VK Video Live PubSub.'));

    const subscribe = (entry) => new Promise((resolveSubscribe, rejectSubscribe) => {
      const id = nextId++;
      const timer = setTimer(() => {
        pending.delete(id);
        rejectSubscribe(makeSocketError('VK Video Live не подтвердил подписку на канал.'));
      }, 5000);
      pending.set(id, { resolve: resolveSubscribe, reject: rejectSubscribe, timer });
      const params = { channel: entry.channel };
      if (entry.token) params.token = entry.token;
      if (!send({ id, subscribe: params })) {
        clearTimer(timer);
        pending.delete(id);
        rejectSubscribe(makeSocketError('Не удалось подписаться на канал VK Video Live.'));
      }
    });

    const subscribeToChannels = async () => {
      let successCount = 0;
      for (const entry of options.subscriptions || []) {
        if (settled || (signal && signal.aborted)) return;
        try {
          await subscribe(entry);
          successCount += 1;
        } catch (_) {
          // Some channel topics are private or unavailable to a given account;
          // keep the public topic subscriptions that did succeed.
        }
      }
      if (settled || (signal && signal.aborted)) return;
      if (!successCount) {
        finish(makeSocketError('VK не разрешил подписаться ни на один канал событий.', { permanent: true }));
        return;
      }
      subscribed = true;
      clearTimer(handshakeTimer);
      armIdleTimer();
      try { options.onConnected(successCount); } catch (_) {}
    };

    const handleMessage = (message) => {
      if (settled || !message || typeof message !== 'object' || Array.isArray(message)) return;
      armIdleTimer();

      if (message.push && message.push.ping) {
        if (pongRequired) send({});
        return;
      }
      if (Object.keys(message).length === 0 || (message.push && Object.keys(message.push).length === 0)) {
        if (pongRequired) send({});
        return;
      }

      if (message.id === 1) {
        if (message.error) {
          const code = Number(message.error.code) || 0;
          finish(makeSocketError('VK Video Live отклонил авторизацию PubSub.', { permanent: code === 101 || code === 103 }));
          return;
        }
        const result = message.connect || message.result || {};
        if (typeof result.client !== 'string' || !result.client) {
          finish(makeSocketError('VK Video Live не подтвердил авторизацию PubSub.', { permanent: true }));
          return;
        }
        if (authenticated) return;
        authenticated = true;
        pongRequired = result.pong === true;
        subscribeToChannels().catch(() => finish(makeSocketError('Не удалось подписаться на каналы VK Video Live.')));
        return;
      }

      if (Number.isInteger(message.id) && pending.has(message.id)) {
        const item = pending.get(message.id);
        pending.delete(message.id);
        clearTimer(item.timer);
        if (message.error) item.reject(makeSocketError('VK Video Live отклонил подписку на канал.'));
        else if (message.subscribe === undefined && message.result === undefined) item.reject(makeSocketError('VK Video Live не подтвердил подписку на канал.'));
        else item.resolve(message.subscribe || message.result || {});
        return;
      }

      const push = message.push && typeof message.push === 'object' ? message.push : null;
      const publication = push && push.pub && typeof push.pub === 'object'
        ? push.pub
        : (message.result && typeof message.result === 'object' ? message.result : null);
      if (!publication) return;
      const data = get(publication, ['data', 'payload']);
      if (data === undefined) return;
      const events = normalizeVkLiveEvents(data);
      for (const event of events) {
        try { options.onEvent(event); } catch (_) {}
      }
    };

    const onMessage = (event) => {
      if (settled) return;
      let text;
      try {
        const raw = event && typeof event === 'object' && 'data' in event ? event.data : event;
        text = decodeWebSocketMessage(raw);
      } catch (_) {
        finish(makeSocketError('VK Video Live прислал некорректный WebSocket-кадр.'));
        return;
      }
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        let message;
        try { message = JSON.parse(line); } catch (_) {
          finish(makeSocketError('VK Video Live прислал некорректный WebSocket-кадр.'));
          return;
        }
        if (Array.isArray(message)) message.forEach(handleMessage);
        else handleMessage(message);
      }
    };

    try { socket = new WebSocketImpl(options.url || VKLIVE_PUBSUB_URL); }
    catch (_) {
      reject(makeSocketError('Не удалось открыть WebSocket VK Video Live.'));
      return;
    }
    addListener('open', () => {
      send({ id: 1, connect: { token: options.token, name: 'minichat-overlays', version: '0.3.0' } });
    });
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
    handshakeTimer = setTimer(() => finish(makeSocketError('Время ожидания ответа VK Video Live PubSub истекло.')), 30000);
  });
}

function waitForRetry(ms, signal, timers = {}) {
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

class VkLiveProviderManager {
  constructor(options = {}) {
    this.fetch = options.fetch || globalThis.fetch;
    this.WebSocketImpl = options.WebSocketImpl || globalThis.WebSocket;
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : function () {};
    this.now = options.now || Date.now;
    this.requestTimeoutMs = Math.max(1000, Number(options.requestTimeoutMs) || REQUEST_TIMEOUT_MS);
    this.timers = {
      setTimeout: options.setTimeout || setTimeout,
      clearTimeout: options.clearTimeout || clearTimeout,
    };
    this.pendingOAuth = null;
    this.session = null;
    this.webhookSignatureKey = '';
    this.linkedOwnerIds = new Set();
    this.status = { provider: 'vklive', label: 'VK Video Live', state: 'disconnected', connected: false, detail: '', updatedAt: this.now() };
  }

  _setStatus(state, detail = '') {
    this.status = {
      provider: 'vklive',
      label: 'VK Video Live',
      state,
      connected: state === 'connected',
      detail: cleanText(detail, 180),
      updatedAt: this.now(),
    };
  }

  getStatus() {
    if (this.pendingOAuth && this.pendingOAuth.expiresAt <= this.now()) {
      this.pendingOAuth = null;
      if (this.status.state === 'connecting') this._setStatus('disconnected');
    }
    return { ...this.status, webhookConfigured: Boolean(this.webhookSignatureKey) };
  }

  setWebhookSignatureKey(value) {
    const signatureKey = String(value || '').trim();
    if (signatureKey.length > MAX_CREDENTIAL_LENGTH || /[\u0000-\u001f\u007f]/.test(signatureKey)) {
      throw new VkLiveProviderError('Укажите корректный ключ подписи WebHook VK Video Live.', { permanent: true });
    }
    this.webhookSignatureKey = signatureKey;
    return this.getStatus();
  }

  handleWebhook(eventText, signature, onEvent) {
    const responseId = (value) => cleanText(value, 160);
    if (typeof eventText !== 'string' || !eventText) return { id: '', status: 'unprocessable' };
    let event;
    try { event = JSON.parse(eventText); } catch (_) { return { id: '', status: 'unprocessable' }; }
    if (!event || typeof event !== 'object' || Array.isArray(event)) return { id: '', status: 'unprocessable' };
    const id = responseId(get(event, ['id']));
    const type = cleanText(get(event, ['type']), 100);
    const data = parseObject(get(event, ['data']));
    if (!id || !type || !data) return { id, status: 'unprocessable' };
    if (!this.webhookSignatureKey) return { id, status: 'unprocessable' };
    if (!verifyVkLiveWebhookSignature(eventText, signature, this.webhookSignatureKey)) {
      return { id, status: 'invalid_signature' };
    }
    const eventUserId = cleanText(get(event, ['user_id']), 128);
    if (!this.linkedOwnerIds.size || !eventUserId || !this.linkedOwnerIds.has(eventUserId)) {
      return { id, status: 'not_linked' };
    }

    const normalizedEvents = normalizeVkLiveEvents(event);
    if (!normalizedEvents.length) return { id, status: 'ok' };
    const publish = typeof onEvent === 'function' ? onEvent : this.onEvent;
    let accepted = false;
    try {
      for (const normalized of normalizedEvents) {
        if (publish(normalized)) accepted = true;
      }
    } catch (_) {
      return { id, status: 'unprocessable' };
    }
    return { id, status: accepted ? 'ok' : 'already_processed' };
  }

  beginOAuth(clientIdValue, clientSecretValue, redirectUriValue) {
    const clientId = cleanText(clientIdValue, 256);
    const clientSecret = String(clientSecretValue || '').trim();
    const redirectUri = String(redirectUriValue || '').trim();
    if (!clientId || clientId.length > 256 || /[\u0000-\u001f\u007f]/.test(clientId)) {
      throw new VkLiveProviderError('Укажите корректный Client ID приложения VK Video Live.', { permanent: true });
    }
    if (!clientSecret || clientSecret.length > MAX_CREDENTIAL_LENGTH || /[\u0000-\u001f\u007f]/.test(clientSecret)) {
      throw new VkLiveProviderError('Укажите корректный Client Secret приложения VK Video Live.', { permanent: true });
    }
    if (!isVkLiveCallback(redirectUri)) {
      throw new VkLiveProviderError('Callback должен вести на локальный адрес OBS Dock.', { permanent: true });
    }

    const state = crypto.randomBytes(24).toString('hex');
    this.pendingOAuth = {
      clientId,
      clientSecret,
      redirectUri,
      state,
      expiresAt: this.now() + 10 * 60 * 1000,
    };
    this._setStatus('connecting', 'Ожидает подтверждения VK OAuth в браузере.');
    const authorizationUrl = new URL(VKLIVE_AUTH);
    authorizationUrl.searchParams.set('client_id', clientId);
    authorizationUrl.searchParams.set('redirect_uri', redirectUri);
    authorizationUrl.searchParams.set('response_type', 'code');
    authorizationUrl.searchParams.set('scope', VKLIVE_SCOPES.join(','));
    authorizationUrl.searchParams.set('state', state);
    return { authorizationUrl: authorizationUrl.href, redirectUri };
  }

  async completeOAuth(params = {}) {
    const pending = this.pendingOAuth;
    const state = String(params.state || '');
    if (!pending || !state || pending.expiresAt <= this.now() || state !== pending.state) {
      throw new VkLiveProviderError('Подтверждение VK Video Live не прошло проверку. Запустите подключение заново.', { permanent: true });
    }
    this.pendingOAuth = null;
    if (params.error) {
      this._setStatus('error', 'Авторизация отменена в VK Video Live.');
      throw new VkLiveProviderError('Авторизация отменена в VK Video Live.', { permanent: true });
    }
    const code = String(params.code || '').trim();
    if (!code || code.length > 2048 || /[\u0000-\u001f\u007f]/.test(code)) {
      this._setStatus('error', 'VK Video Live не вернул код авторизации.');
      throw new VkLiveProviderError('VK Video Live не вернул код авторизации.', { permanent: true });
    }

    this._setStatus('connecting', 'Проверяем доступ к VK Video Live…');
    try {
      const credentials = await this._exchangeCode(code, pending);
      const currentUser = await this._requestApi(credentials, `${VKLIVE_API}/v1/current_user`);
      const currentData = parseObject(get(currentUser, ['data'])) || currentUser;
      const currentChannel = parseObject(get(currentData, ['channel'])) || {};
      const currentAccount = parseObject(get(currentData, ['user'])) || {};
      const channels = get(currentData, ['channels']);
      const channelUrl = cleanText(get(currentChannel, ['url']) || (Array.isArray(channels) && channels[0] && get(channels[0], ['url'])), 256);
      if (!channelUrl) {
        throw new VkLiveProviderError('У авторизованного VK-аккаунта не найден канал VK Video Live.', { permanent: true });
      }
      const channelQuery = new URL(`${VKLIVE_API}/v1/channel`);
      channelQuery.searchParams.set('channel_url', channelUrl);
      const channelResult = await this._requestApi(credentials, channelQuery.href);
      const channelData = parseObject(get(channelResult, ['data'])) || channelResult;
      const channel = parseObject(get(channelData, ['channel']));
      const webSocketChannels = channel && parseObject(get(channel, ['web_socket_channels', 'webSocketChannels']));
      if (!channel || !webSocketChannels) {
        throw new VkLiveProviderError('VK Video Live не вернул список каналов PubSub.', { permanent: true });
      }
      const hasSupportedChannel = ['info', 'channel_points', 'private_info', 'private_channel_points']
        .some((key) => cleanText(get(webSocketChannels, [key]), 512));
      if (!hasSupportedChannel) {
        throw new VkLiveProviderError('Для канала не найдены каналы подписок, Live-событий или баллов VK.', { permanent: true });
      }
      const linkedOwnerId = cleanText(get(currentAccount, ['id']), 128);
      const linkedOwnerIds = linkedOwnerId ? [linkedOwnerId] : [];
      if (!linkedOwnerIds.length) {
        throw new VkLiveProviderError('VK Video Live не вернул ID владельца для проверки WebHook.', { permanent: true });
      }
      this.linkedOwnerIds = new Set(linkedOwnerIds);
      this._activate(credentials, { channelUrl, webSocketChannels });
      return this.getStatus();
    } catch (error) {
      const safeError = error instanceof VkLiveProviderError ? error : new VkLiveProviderError('Не удалось подключить VK Video Live.');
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
    this.webhookSignatureKey = '';
    this.linkedOwnerIds.clear();
    this._setStatus('disconnected');
    return this.getStatus();
  }

  close() { this.disconnect(); }

  async _exchangeCode(code, pending) {
    const basic = Buffer.from(`${pending.clientId}:${pending.clientSecret}`).toString('base64');
    const tokenData = await this._requestJson(VKLIVE_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: pending.redirectUri }),
    });
    return this._credentialsFromToken(tokenData, pending);
  }

  _credentialsFromToken(tokenData, pending) {
    const accessToken = String(tokenData && tokenData.access_token || '').trim();
    const refreshToken = String(tokenData && tokenData.refresh_token || '').trim();
    const expiresIn = Number(tokenData && tokenData.expires_in);
    if (!accessToken || accessToken.length > MAX_CREDENTIAL_LENGTH
      || !refreshToken || refreshToken.length > MAX_CREDENTIAL_LENGTH
      || !Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new VkLiveProviderError('VK Video Live не вернул корректные OAuth-токены.', { permanent: true });
    }
    return {
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      redirectUri: pending.redirectUri,
      accessToken,
      refreshToken,
      expiresAt: this.now() + expiresIn * 1000,
    };
  }

  async _requestJson(url, options = {}) {
    if (typeof this.fetch !== 'function') throw new VkLiveProviderError('Fetch API недоступен в Node.js.', { permanent: true });
    const signal = options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(this.requestTimeoutMs)])
      : AbortSignal.timeout(this.requestTimeoutMs);
    let response;
    try { response = await this.fetch(url, { ...options, redirect: 'error', signal }); }
    catch (_) {
      if (options.signal && options.signal.aborted) throw new VkLiveProviderError('Подключение VK Video Live остановлено.');
      throw new VkLiveProviderError('Не удалось связаться с VK Video Live.');
    }
    if (!response || !response.ok) {
      const status = Number(response && response.status) || 0;
      try { if (response && response.body && response.body.cancel) await response.body.cancel(); } catch (_) {}
      throw new VkLiveProviderError(status ? `VK Video Live: HTTP ${status}.` : 'Не удалось связаться с VK Video Live.', {
        permanent: status === 400 || status === 401 || status === 403,
        status,
      });
    }
    try { return await response.json(); }
    catch (_) { throw new VkLiveProviderError('VK Video Live вернул некорректный ответ.'); }
  }

  async _requestApi(credentials, url, options = {}, signal) {
    await this._ensureFreshToken(credentials, signal);
    const request = () => this._requestJson(url, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${credentials.accessToken}` },
      signal,
    });
    try { return await request(); }
    catch (error) {
      if (!(error instanceof VkLiveProviderError) || error.status !== 401) throw error;
      await this._refreshCredentials(credentials, signal);
      return request();
    }
  }

  async _refreshCredentials(credentials, signal) {
    if (!credentials.refreshToken) {
      throw new VkLiveProviderError('Сеанс VK Video Live истёк. Подключите сервис заново.', { permanent: true, status: 401 });
    }
    const basic = Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString('base64');
    const tokenData = await this._requestJson(VKLIVE_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: credentials.refreshToken,
        redirect_uri: credentials.redirectUri,
      }),
      signal,
    });
    const accessToken = String(tokenData && tokenData.access_token || '').trim();
    const refreshToken = String(tokenData && tokenData.refresh_token || '').trim();
    const expiresIn = Number(tokenData && tokenData.expires_in);
    if (!accessToken || !refreshToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new VkLiveProviderError('Не удалось обновить OAuth-токен VK Video Live.', { permanent: true });
    }
    credentials.accessToken = accessToken;
    credentials.refreshToken = refreshToken;
    credentials.expiresAt = this.now() + expiresIn * 1000;
  }

  async _ensureFreshToken(credentials, signal) {
    if (credentials.expiresAt <= this.now() + 30000) await this._refreshCredentials(credentials, signal);
  }

  async _getPubSubToken(credentials, signal) {
    const result = await this._requestApi(credentials, `${VKLIVE_API}/v1/websocket/token`, {}, signal);
    const data = parseObject(get(result, ['data'])) || result;
    const token = String(get(data, ['token']) || '').trim();
    if (!token || token.length > MAX_CREDENTIAL_LENGTH) {
      throw new VkLiveProviderError('VK Video Live не выдал токен PubSub.', { permanent: true });
    }
    return token;
  }

  async _getSubscriptionTokens(credentials, channels, signal) {
    if (!channels.length) return new Map();
    const url = new URL(`${VKLIVE_API}/v1/websocket/subscription_token`);
    url.searchParams.set('channels', channels.join(','));
    let result;
    try { result = await this._requestApi(credentials, url.href, {}, signal); }
    catch (error) {
      if (error instanceof VkLiveProviderError && error.status === 401) throw error;
      // Private topics are optional; continue with public topics if no token is available.
      return new Map();
    }
    const data = parseObject(get(result, ['data'])) || result;
    const entries = get(data, ['channel_tokens', 'channelTokens']);
    const tokens = new Map();
    if (Array.isArray(entries)) {
      entries.forEach((entry) => {
        const channel = cleanText(get(entry, ['channel']), 512);
        const token = String(get(entry, ['token']) || '').trim();
        if (channel && token && token.length <= MAX_CREDENTIAL_LENGTH) tokens.set(channel, token);
      });
    }
    return tokens;
  }

  async _prepareSubscriptions(credentials, webSocketChannels, signal) {
    const entries = [];
    for (const key of ['info', 'channel_points', 'private_info', 'private_channel_points']) {
      const channel = cleanText(get(webSocketChannels, [key]), 512);
      if (channel && !entries.some((entry) => entry.channel === channel)) entries.push({ key, channel });
    }
    if (!entries.length) throw new VkLiveProviderError('Не найдены доступные каналы событий VK Video Live.', { permanent: true });

    const privateEntries = entries.filter((entry) => entry.key.startsWith('private_'));
    const tokens = await this._getSubscriptionTokens(credentials, privateEntries.map((entry) => entry.channel), signal);
    const subscriptions = [];
    for (const entry of entries) {
      if (entry.key.startsWith('private_')) {
        const token = tokens.get(entry.channel);
        if (!token) continue;
        subscriptions.push({ channel: entry.channel, token });
      } else {
        subscriptions.push({ channel: entry.channel });
      }
    }
    if (!subscriptions.length) {
      throw new VkLiveProviderError('VK Video Live не выдал доступ к публичным или приватным каналам событий.', { permanent: true });
    }
    return subscriptions;
  }

  _activate(credentials, channel) {
    if (this.session) this.session.controller.abort();
    const session = { controller: new AbortController(), credentials, channel };
    this.session = session;
    this._setStatus('connecting', 'Открываем VK Video Live PubSub…');
    this._runConnection(session).catch(() => {
      if (this.session === session) this._setStatus('error', 'Не удалось подключить VK Video Live PubSub.');
    });
  }

  async _runConnection(session) {
    const signal = session.controller.signal;
    let delay = 1000;
    while (!signal.aborted && this.session === session) {
      let stable = false;
      try {
        await this._ensureFreshToken(session.credentials, signal);
        const subscriptions = await this._prepareSubscriptions(session.credentials, session.channel.webSocketChannels, signal);
        const token = await this._getPubSubToken(session.credentials, signal);
        await openVkLivePubSubSession({
          url: VKLIVE_PUBSUB_URL,
          token,
          subscriptions,
          WebSocketImpl: this.WebSocketImpl,
          signal,
          setTimeout: this.timers.setTimeout,
          clearTimeout: this.timers.clearTimeout,
          onConnected: (count) => {
            stable = true;
            delay = 1000;
            if (this.session === session) this._setStatus('connected', `VK Video Live подключён: ${count} канал(а) событий.`);
          },
          onEvent: (event) => { try { this.onEvent(event); } catch (_) {} },
        });
        if (!signal.aborted) throw new VkLiveProviderError('Соединение VK Video Live PubSub закрыто.');
      } catch (error) {
        if (signal.aborted || this.session !== session) break;
        const providerError = error instanceof VkLiveProviderError ? error : new VkLiveProviderError('Не удалось подключиться к VK Video Live.');
        if (providerError.status === 401) session.credentials.expiresAt = 0;
        if (providerError.permanent) {
          this._setStatus('error', providerError.message);
          return;
        }
        this._setStatus('reconnecting', stable ? 'Переподключаем VK Video Live…' : 'VK Video Live временно недоступен. Повторяем подключение.');
        await waitForRetry(delay, signal, this.timers);
        delay = Math.min(30000, delay * 2);
      }
    }
  }
}

module.exports = {
  EVENT_KIND_BY_TYPE,
  VKLIVE_API,
  VKLIVE_AUTH,
  VKLIVE_PUBSUB_URL,
  VKLIVE_SCOPES,
  VkLiveProviderError,
  VkLiveProviderManager,
  isVkLiveCallback,
  normalizeVkLiveEvent,
  normalizeVkLiveEvents,
  openVkLivePubSubSession,
  verifyVkLiveWebhookSignature,
};
