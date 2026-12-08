/* Minichat OBS overlay engine — shared, dependency-free browser runtime. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MinichatOverlayEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_WS = 'ws://localhost:4848/Chat';
  const TYPE_ORDER = ['donation', 'subscription', 'giftSubscription', 'follow', 'raid', 'reward', 'other'];
  const TYPE_INFO = Object.freeze({
    donation: { label: 'Донат', title: 'Спасибо за поддержку', icon: '✦', sound: 'donation' },
    subscription: { label: 'Подписка', title: 'Новый подписчик', icon: '★', sound: 'live' },
    giftSubscription: { label: 'Подарочная подписка', title: 'Подарок для чата', icon: '🎁', sound: 'live' },
    follow: { label: 'Фоллоу', title: 'Новый фолловер', icon: '＋', sound: 'live' },
    raid: { label: 'Рейд', title: 'Рейд в эфире', icon: '↗', sound: 'live' },
    reward: { label: 'Награда', title: 'Награда получена', icon: '◇', sound: 'live' },
    other: { label: 'Live-событие', title: 'Событие в эфире', icon: '●', sound: 'live' },
  });

  const ALIASES = Object.freeze({
    donation: 'donation', donate: 'donation', donat: 'donation', tip: 'donation',
    superchat: 'donation', superchats: 'donation', cheer: 'donation', bits: 'donation',
    пожертвование: 'donation', донат: 'donation', донаты: 'donation',
    subscription: 'subscription', subscribe: 'subscription', subscribed: 'subscription',
    subscriber: 'subscription', newsub: 'subscription', sub: 'subscription',
    подписка: 'subscription', подписчик: 'subscription',
    giftsubscription: 'giftSubscription', giftedsubscription: 'giftSubscription',
    subscriptiongift: 'giftSubscription', subgift: 'giftSubscription', giftsub: 'giftSubscription',
    giftsubscribe: 'giftSubscription', подарочнаяподписка: 'giftSubscription',
    follow: 'follow', followed: 'follow', follower: 'follow', newfollower: 'follow',
    фоллоу: 'follow', фолловер: 'follow', подписался: 'follow',
    raid: 'raid', host: 'raid', incomingraid: 'raid', рейд: 'raid',
    reward: 'reward', redemption: 'reward', channelpoint: 'reward', channelpoints: 'reward',
    channelpointreward: 'reward', pointredemption: 'reward', награда: 'reward',
    other: 'other', unknown: 'other', liveevent: 'other', otherlive: 'other',
    другое: 'other', прочее: 'other',
  });

  function cleanKind(value) {
    return String(value == null ? '' : value)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s_.:/\\-]+/g, '')
      .replace(/[()\[\]{}]/g, '');
  }

  function normalizeKind(value) {
    const key = cleanKind(value);
    if (!key) return null;
    if (ALIASES[key]) return ALIASES[key];
    // Allow service enum labels such as "GiftSubscriptionEvent".
    if (key.includes('giftsub') || key.includes('subscriptiongift')) return 'giftSubscription';
    if (key.includes('subscription') || key.includes('subscribe')) return 'subscription';
    if (key.includes('donat') || key.includes('donation') || key.includes('superchat')) return 'donation';
    if (key.includes('follow') || key.includes('follower')) return 'follow';
    if (key.includes('raid') || key.includes('host')) return 'raid';
    if (key.includes('reward') || key.includes('redemption') || key.includes('channelpoint')) return 'reward';
    if (key === 'live' || key === 'message' || key === 'chatmessage' || key === 'chat') return null;
    return null;
  }

  function caseValue(object, names) {
    if (!object || typeof object !== 'object' || Array.isArray(object)) return undefined;
    const keys = Object.keys(object);
    for (const name of names) {
      const found = keys.find((key) => key.toLowerCase() === name.toLowerCase());
      if (found !== undefined && object[found] !== undefined && object[found] !== null) return object[found];
    }
    return undefined;
  }

  function childObjects(source) {
    const result = [];
    const seen = new Set();
    const queue = [{ value: source, depth: 0 }];
    const keys = ['Data', 'Payload', 'Live', 'LiveEvent', 'Event', 'Details', 'Metadata', 'Meta', 'Message', 'User', 'Sender', 'From', 'Actor', 'Reward'];
    while (queue.length) {
      const current = queue.shift();
      const value = current.value;
      if (!value || typeof value !== 'object' || Array.isArray(value) || seen.has(value)) continue;
      seen.add(value);
      result.push(value);
      if (current.depth >= 2) continue;
      for (const key of keys) {
        const nested = caseValue(value, [key]);
        if (nested && typeof nested === 'object') queue.push({ value: nested, depth: current.depth + 1 });
      }
    }
    return result;
  }

  function firstValue(objects, names) {
    for (const object of objects) {
      const value = caseValue(object, names);
      if (value !== undefined && value !== null && value !== '') return value;
    }
    return undefined;
  }

  function textValue(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
    if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(' ');
    if (typeof value === 'object') {
      const nested = caseValue(value, ['Text', 'Content', 'Name', 'DisplayName', 'Title', 'Value']);
      return nested === value ? '' : textValue(nested);
    }
    return '';
  }

  function plainText(value) {
    return textValue(value)
      .replace(/<\s*br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    let raw = value.trim().replace(/\s+/g, '').replace(/[^0-9,.-]/g, '');
    if (!raw || !/[0-9]/.test(raw)) return null;
    const comma = raw.lastIndexOf(',');
    const dot = raw.lastIndexOf('.');
    if (comma !== -1 && dot !== -1) {
      const decimal = comma > dot ? ',' : '.';
      raw = raw.replace(decimal === ',' ? /\./g : /,/g, '');
      if (decimal === ',') raw = raw.replace(',', '.');
    } else if (comma !== -1) {
      raw = raw.replace(',', '.');
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function toCurrency(value, fallback) {
    const raw = textValue(value).trim();
    if (!raw) return fallback || '₽';
    const key = raw.toUpperCase();
    const symbols = { RUB: '₽', RUR: '₽', USD: '$', EUR: '€', KZT: '₸', UAH: '₴', GBP: '£', TRY: '₺', BYN: 'Br' };
    return symbols[key] || raw;
  }

  function collectKinds(record, objects) {
    const topType = caseValue(record, ['Type', 'EventType', 'Kind', 'Action', 'type', 'eventType']);
    const direct = normalizeKind(topType);
    if (direct) return direct;

    const names = ['LiveType', 'LiveEventType', 'EventName', 'SubType', 'Subtype', 'Kind', 'Action', 'EventType', 'TypeName'];
    for (const object of objects) {
      for (const name of names) {
        const candidate = normalizeKind(caseValue(object, [name]));
        if (candidate) return candidate;
      }
    }
    // Minichat wraps the subtype differently across integrations. Inspect a
    // shallow `Event`/`Data` object once more before treating it as generic.
    for (const object of objects) {
      const candidate = normalizeKind(caseValue(object, ['Name', 'Type', 'Title']));
      if (candidate) return candidate;
    }

    const outer = cleanKind(topType);
    if (outer === 'live' || outer === 'liveevent' || outer === 'livemessage') return 'other';
    return null;
  }

  function normalizeEvent(record, options) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    const objects = childObjects(record);
    const kind = collectKinds(record, objects);
    if (!kind) return null;

    const name = plainText(firstValue(objects, [
      'UserName', 'Username', 'DisplayName', 'NickName', 'Nickname', 'SenderName', 'ActorName', 'Name', 'User', 'From',
    ])) || 'Гость';
    const message = plainText(firstValue(objects, [
      'Text', 'MessageText', 'Comment', 'Description', 'Body', 'Content', 'TextMessage', 'Message', 'MessageContent',
    ]));
    let amountValue = firstValue(objects, ['Amount', 'DonationAmount', 'Sum', 'TotalAmount', 'Value', 'Price']);
    if (amountValue && typeof amountValue === 'object') amountValue = caseValue(amountValue, ['Amount', 'Value', 'Sum']);
    const amount = parseNumber(amountValue);
    const currencyValue = firstValue(objects, ['CurrencySymbol', 'Currency', 'CurrencyCode', 'Symbol']);
    const currency = toCurrency(currencyValue, options && options.currency);
    const recipient = plainText(firstValue(objects, [
      'RecipientName', 'GiftedTo', 'TargetUserName', 'TargetName', 'ReceiverName', 'Recipient',
    ]));
    const countValue = firstValue(objects, ['GiftCount', 'ViewerCount', 'Viewers', 'Count', 'Quantity']);
    const count = parseNumber(countValue);
    const id = textValue(firstValue(objects, ['GUID', 'Id', 'ID', 'EventId', 'EventID', 'TransactionId']));
    const customLabel = plainText(firstValue(objects, ['EventTitle', 'RewardName', 'RewardTitle', 'Title']));
    const createdAt = firstValue(objects, ['Time', 'Timestamp', 'CreatedAt', 'Date']);

    return {
      id: id || '',
      kind,
      name,
      message,
      amount,
      currency,
      recipient,
      count,
      customLabel,
      createdAt: createdAt || null,
      sourceType: textValue(caseValue(record, ['Type', 'type'])) || 'Live',
    };
  }

  function parseFrame(raw) {
    let value = raw;
    if (typeof value === 'string') {
      try { value = JSON.parse(value); } catch (_) { return []; }
    }
    if (!value || typeof value !== 'object') return [];
    if (Array.isArray(value)) return value.flatMap(parseFrame);

    const type = caseValue(value, ['Type', 'type', 'EventType', 'eventType']);
    if (!type) {
      const batch = caseValue(value, ['Events', 'events', 'Messages', 'messages']);
      if (Array.isArray(batch)) return batch.flatMap(parseFrame);
      const wrapped = caseValue(value, ['Data', 'data', 'Payload', 'payload']);
      if (typeof wrapped === 'string' || Array.isArray(wrapped)) return parseFrame(wrapped);
      if (wrapped && typeof wrapped === 'object') return parseFrame(wrapped);
    }
    return [value];
  }

  function clampNumber(value, fallback, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, number));
  }

  function boolParam(params, key, fallback) {
    if (!params.has(key)) return fallback;
    return !['0', 'false', 'off', 'no'].includes(String(params.get(key)).toLowerCase());
  }

  function validColor(value) {
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(value || '').trim()) ? String(value).trim() : null;
  }

  function validSocketUrl(value) {
    try {
      const url = new URL(value || DEFAULT_WS);
      if (url.protocol !== 'ws:' && url.protocol !== 'wss:') return DEFAULT_WS;
      if (url.username || url.password) return DEFAULT_WS;
      return url.href;
    } catch (_) {
      return DEFAULT_WS;
    }
  }

  function validControlUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      if (url.username || url.password) return '';
      const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
      if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) return '';
      return url.origin;
    } catch (_) {
      return '';
    }
  }

  function camelParam(key) {
    return key.charAt(0).toUpperCase() + key.slice(1);
  }

  function readConfig(search, catalog) {
    const params = search instanceof URLSearchParams ? search : new URLSearchParams(String(search || '').replace(/^\?/, ''));
    const themes = Array.isArray(catalog) && catalog.length ? catalog : [];
    const requestedTheme = params.get('theme') || (themes[0] && themes[0].id) || 'Neon';
    const theme = themes.find((item) => item.id === requestedTheme) || themes[0] || { id: 'Neon', accentColor: '#FF3EF0' };
    const acceptedTypes = params.has('types')
      ? new Set(String(params.get('types')).split(',').map((item) => normalizeKind(item)).filter(Boolean))
      : new Set(TYPE_ORDER);
    const typeColors = {};
    const typeDurations = {};
    for (const kind of TYPE_ORDER) {
      const color = validColor(params.get(`color${camelParam(kind)}`));
      if (color) typeColors[kind] = color;
      const duration = params.get(`duration${camelParam(kind)}`);
      if (duration !== null && duration !== '') typeDurations[kind] = clampNumber(duration, 6, 2, 30) * 1000;
    }
    const minAmount = clampNumber(params.get('min'), 0, 0, 1000000000);
    const durationSeconds = clampNumber(params.get('duration'), 6, 2, 30);
    const scheme = ['classic', 'retro', 'bubble', 'crystal', 'spooky'].includes(params.get('soundScheme'))
      ? params.get('soundScheme') : 'classic';

    return {
      theme,
      themeId: theme.id,
      wsUrl: validSocketUrl(params.get('ws') || DEFAULT_WS),
      demo: boolParam(params, 'demo', false),
      preview: boolParam(params, 'preview', false),
      debug: boolParam(params, 'debug', false),
      minAmount,
      durationMs: durationSeconds * 1000,
      typeDurations,
      typeColors,
      enabledTypes: acceptedTypes,
      sound: boolParam(params, 'sound', true),
      soundVolume: clampNumber(params.get('volume'), 70, 0, 100),
      soundScheme: scheme,
      confetti: boolParam(params, 'confetti', true),
      currency: toCurrency(params.get('currency'), '₽'),
      maxQueue: Math.round(clampNumber(params.get('queue'), 20, 1, 50)),
      exitMs: Math.round(clampNumber(params.get('exit'), 380, 0, 2000)),
      status: boolParam(params, 'status', true),
      controlId: /^[A-Za-z0-9_-]{8,64}$/.test(params.get('controlId') || '') ? params.get('controlId') : '',
      controlUrl: validControlUrl(params.get('controlUrl')),
      ambient: boolParam(params, 'fx', false),
    };
  }

  function eventColor(event, config) {
    if (config && config.typeColors && config.typeColors[event.kind]) return config.typeColors[event.kind];
    const base = config && config.theme && config.theme.accentColor;
    const defaults = {
      donation: validColor(base) || '#FF3EF0',
      subscription: '#76E3BE',
      giftSubscription: '#FF7AB6',
      follow: '#79AEFF',
      raid: '#FF9D68',
      reward: '#C7A0FF',
      other: '#C8D4E3',
    };
    return defaults[event.kind] || defaults.other;
  }

  class AlertQueue {
    constructor(options) {
      const config = (options && options.config) || {};
      this.config = config;
      this.onShow = (options && options.onShow) || function () {};
      this.onHide = (options && options.onHide) || function () {};
      this.onEffect = (options && options.onEffect) || function () {};
      this.onChange = (options && options.onChange) || function () {};
      this.setTimer = (options && options.setTimeout) || setTimeout;
      this.clearTimer = (options && options.clearTimeout) || clearTimeout;
      this.pending = [];
      this.active = null;
      this.timer = null;
      this.exitTimer = null;
      this.seen = new Map();
      this.destroyed = false;
    }

    enqueue(raw) {
      if (this.destroyed) return false;
      const event = raw && raw.kind && TYPE_INFO[raw.kind] ? Object.assign({}, raw) : normalizeEvent(raw, this.config);
      if (!event) return false;
      if (!this.config.enabledTypes || !this.config.enabledTypes.has || this.config.enabledTypes.has(event.kind)) {
        // Empty/missing filter means "all"; a URL filter is always a Set.
      } else {
        return false;
      }
      if (event.kind === 'donation' && Number(event.amount || 0) < Number(this.config.minAmount || 0)) return false;

      const now = Date.now();
      for (const [id, time] of this.seen) if (now - time > 120000) this.seen.delete(id);
      if (event.id) {
        if (this.seen.has(event.id)) return false;
        this.seen.set(event.id, now);
      }

      event.color = event.color || eventColor(event, this.config);
      event.durationMs = this.config.typeDurations && this.config.typeDurations[event.kind]
        ? this.config.typeDurations[event.kind]
        : Number(this.config.durationMs) || 6000;
      event.info = TYPE_INFO[event.kind] || TYPE_INFO.other;

      const capacity = Math.max(1, Number(this.config.maxQueue) || 20);
      while (this.pending.length >= capacity) this.pending.shift();
      this.pending.push(event);
      this.onChange(this.pending.length, this.active);
      this._startNext();
      return true;
    }

    _startNext() {
      if (this.destroyed || this.active || !this.pending.length) return;
      const event = this.pending.shift();
      this.active = event;
      this.onShow(event);
      this.onEffect(event);
      this.onChange(this.pending.length, this.active);
      this.timer = this.setTimer(() => this.dismiss(), event.durationMs);
    }

    dismiss() {
      if (!this.active || this.destroyed) return;
      if (this.timer !== null) this.clearTimer(this.timer);
      this.timer = null;
      const event = this.active;
      this.onHide(event);
      const exitMs = Math.max(0, Number(this.config.exitMs) || 0);
      this.exitTimer = this.setTimer(() => {
        this.exitTimer = null;
        this.active = null;
        this.onChange(this.pending.length, null);
        this._startNext();
      }, exitMs);
    }

    clear() {
      this.pending = [];
      this.onChange(0, this.active);
    }

    destroy() {
      this.destroyed = true;
      if (this.timer !== null) this.clearTimer(this.timer);
      if (this.exitTimer !== null) this.clearTimer(this.exitTimer);
      this.timer = this.exitTimer = null;
      this.pending = [];
      if (this.active) this.onHide(this.active);
      this.active = null;
    }
  }

  class ReconnectingSocket {
    constructor(options) {
      const opts = options || {};
      this.url = validSocketUrl(opts.url || DEFAULT_WS);
      this.onData = opts.onData || function () {};
      this.onState = opts.onState || function () {};
      this.WebSocketImpl = opts.WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : null);
      this.minDelay = Number(opts.minDelay) || 1000;
      this.maxDelay = Number(opts.maxDelay) || 30000;
      this.stableFor = Number(opts.stableFor) || 10000;
      this.openedAt = 0;
      this.random = opts.random || Math.random;
      this.setTimer = opts.setTimeout || setTimeout;
      this.clearTimer = opts.clearTimeout || clearTimeout;
      this.socket = null;
      this.retryTimer = null;
      this.attempt = 0;
      this.started = false;
    }

    start() {
      if (this.started) return;
      this.started = true;
      this._connect();
    }

    _connect() {
      if (!this.started) return;
      if (!this.WebSocketImpl) {
        this.onState('unsupported', 'WebSocket недоступен в этом браузере');
        return;
      }
      this.onState(this.attempt ? 'reconnecting' : 'connecting', this.url);
      let socket;
      try {
        socket = new this.WebSocketImpl(this.url);
      } catch (error) {
        this._retry(error && error.message ? error.message : 'Не удалось открыть WebSocket');
        return;
      }
      this.socket = socket;
      socket.onopen = () => {
        if (!this.started || this.socket !== socket) return;
        this.openedAt = Date.now();
        this.onState('connected', this.url);
      };
      socket.onmessage = (event) => {
        if (!this.started || this.socket !== socket) return;
        const data = event && event.data !== undefined ? event.data : event;
        if (typeof Blob !== 'undefined' && data instanceof Blob) {
          data.text().then((text) => this._deliver(text)).catch(() => {});
        } else if (data instanceof ArrayBuffer && typeof TextDecoder !== 'undefined') {
          this._deliver(new TextDecoder().decode(data));
        } else {
          this._deliver(data);
        }
      };
      socket.onerror = () => {
        if (this.started && this.socket === socket) this.onState('error', 'Ошибка соединения с Minichat');
      };
      socket.onclose = () => {
        if (!this.started || this.socket !== socket) return;
        if (this.openedAt && Date.now() - this.openedAt >= this.stableFor) this.attempt = 0;
        this.openedAt = 0;
        this.socket = null;
        this._retry('Соединение закрыто');
      };
    }

    _deliver(raw) {
      for (const item of parseFrame(raw)) this.onData(item);
    }

    _retry(message) {
      if (!this.started || this.retryTimer !== null) return;
      const base = Math.min(this.maxDelay, this.minDelay * Math.pow(2, this.attempt));
      const jitter = 0.9 + Math.max(0, Math.min(1, this.random())) * 0.2;
      const delay = Math.round(base * jitter);
      this.attempt += 1;
      this.onState('reconnecting', message, delay);
      this.retryTimer = this.setTimer(() => {
        this.retryTimer = null;
        this._connect();
      }, delay);
    }

    reconnect() {
      if (!this.started) {
        this.start();
        return;
      }
      if (this.retryTimer !== null) this.clearTimer(this.retryTimer);
      this.retryTimer = null;
      this.attempt = 0;
      const socket = this.socket;
      this.socket = null;
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        try { socket.close(1000, 'manual reconnect'); } catch (_) {}
      }
      this._connect();
    }

    stop() {
      this.started = false;
      if (this.retryTimer !== null) this.clearTimer(this.retryTimer);
      this.retryTimer = null;
      const socket = this.socket;
      this.socket = null;
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        try { socket.close(1000, 'overlay stopped'); } catch (_) {}
      }
      this.onState('stopped', '');
    }
  }

  function makeDemoEvent(kind, minimum) {
    const amount = Math.max(350, Math.ceil(Number(minimum || 0) / 50) * 50 + 50);
    const samples = {
      donation: { Type: 'Live', EventType: 'Donation', UserName: 'Александра', Amount: amount, Currency: 'RUB', Message: 'На новый микрофон и отличные идеи!' },
      subscription: { Type: 'Live', EventType: 'Subscription', UserName: 'Сергей', Message: 'Подписался на канал' },
      giftSubscription: { Type: 'Live', EventType: 'GiftSubscription', UserName: 'Мария', GiftCount: 3, Message: 'Подарила подписки чату' },
      follow: { Type: 'Live', EventType: 'Follow', UserName: 'Даниил', Message: 'Теперь с нами' },
      raid: { Type: 'Live', EventType: 'Raid', UserName: 'Команда Pixel', ViewerCount: 42, Message: 'Прилетели с рейдом!' },
      reward: { Type: 'Live', EventType: 'Reward', UserName: 'Ирина', RewardName: 'Выбор следующей игры', Message: 'Награда активирована' },
      other: { Type: 'Live', EventType: 'LiveEvent', UserName: 'Гость', Message: 'Событие Minichat' },
    };
    return samples[kind] || samples.donation;
  }

  return Object.freeze({
    DEFAULT_WS,
    TYPE_ORDER,
    TYPE_INFO,
    normalizeKind,
    normalizeEvent,
    parseFrame,
    readConfig,
    validSocketUrl,
    validControlUrl,
    validColor,
    eventColor,
    AlertQueue,
    ReconnectingSocket,
    makeDemoEvent,
  });
});
