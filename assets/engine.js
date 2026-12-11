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
  const ALERT_ANIMATIONS = Object.freeze([
    { id: 'flash', label: 'Вспышка', description: 'Короткий световой импульс', variants: [{ id: 'soft', label: 'Мягкая' }, { id: 'double', label: 'Двойная' }, { id: 'burst', label: 'Яркий взрыв' }] },
    { id: 'cloud', label: 'Облако', description: 'Мягкое появление в дымке', variants: [{ id: 'mist', label: 'Лёгкий туман' }, { id: 'puff', label: 'Пушистое облако' }, { id: 'drift', label: 'Дрейф' }] },
    { id: 'lightning', label: 'Молния', description: 'Резкий электрический разряд', variants: [{ id: 'bolt', label: 'Разряд' }, { id: 'strobe', label: 'Стробоскоп' }, { id: 'storm', label: 'Гроза' }] },
    { id: 'slide', label: 'Выезд', description: 'Карточка въезжает в кадр', variants: [{ id: 'from-left', label: 'Слева' }, { id: 'from-right', label: 'Справа' }, { id: 'from-bottom', label: 'Снизу' }] },
    { id: 'drop', label: 'Падение', description: 'Карточка падает сверху', variants: [{ id: 'light', label: 'Лёгкое' }, { id: 'heavy', label: 'Тяжёлое' }, { id: 'bounce', label: 'С отскоком' }] },
    { id: 'rise', label: 'Взлёт', description: 'Карточка поднимается в кадр', variants: [{ id: 'gentle', label: 'Плавный' }, { id: 'float', label: 'Парение' }, { id: 'spring', label: 'Пружина' }] },
    { id: 'pop', label: 'Поп', description: 'Быстрое увеличение с акцентом', variants: [{ id: 'bubble', label: 'Пузырь' }, { id: 'snap', label: 'Щелчок' }, { id: 'elastic', label: 'Упругий' }] },
    { id: 'zoom', label: 'Масштаб', description: 'Появление из глубины фокуса', variants: [{ id: 'focus', label: 'Фокус' }, { id: 'lens', label: 'Линза' }, { id: 'burst', label: 'Взрыв масштаба' }] },
    { id: 'glitch', label: 'Глитч', description: 'Цифровой сдвиг и помехи', variants: [{ id: 'rgb', label: 'RGB-сдвиг' }, { id: 'scan', label: 'Сканирование' }, { id: 'pixel', label: 'Пиксельный сбой' }] },
    { id: 'spin', label: 'Вращение', description: 'Поворот карточки при входе', variants: [{ id: 'clockwise', label: 'По часовой' }, { id: 'counterclockwise', label: 'Против часовой' }, { id: 'spiral', label: 'Спираль' }] },
    { id: 'flip', label: 'Переворот', description: 'Объёмный разворот карточки', variants: [{ id: 'horizontal', label: 'Горизонтальный' }, { id: 'vertical', label: 'Вертикальный' }, { id: 'card', label: 'Игральная карта' }] },
    { id: 'ripple', label: 'Волна', description: 'Кольцевая волна расходится от центра', variants: [{ id: 'water', label: 'Вода' }, { id: 'ring', label: 'Кольцо' }, { id: 'shockwave', label: 'Ударная волна' }] },
    { id: 'dissolve', label: 'Растворение', description: 'Постепенно проявляется из частиц', variants: [{ id: 'mist', label: 'Дымка' }, { id: 'spark', label: 'Искры' }, { id: 'fade', label: 'Плавное' }] },
    { id: 'bounce', label: 'Отскок', description: 'Пружинящее движение с одним или несколькими ударами', variants: [{ id: 'single', label: 'Один отскок' }, { id: 'double', label: 'Двойной отскок' }, { id: 'elastic', label: 'Эластичный' }] },
    { id: 'spotlight', label: 'Прожектор', description: 'Свет открывает карточку', variants: [{ id: 'center', label: 'Из центра' }, { id: 'sweep', label: 'Световой проход' }, { id: 'stage', label: 'Сцена' }] },
  ].map((style) => Object.freeze({ ...style, variants: Object.freeze(style.variants.map((variant) => Object.freeze(variant))) })));
  const ALERT_ANIMATIONS_BY_ID = Object.freeze(Object.fromEntries(ALERT_ANIMATIONS.map((style) => [style.id, style])));
  const DEFAULT_ALERT_ANIMATIONS = Object.freeze({
    donation: Object.freeze({ style: 'flash', variant: 'double' }),
    subscription: Object.freeze({ style: 'cloud', variant: 'puff' }),
    giftSubscription: Object.freeze({ style: 'lightning', variant: 'bolt' }),
    follow: Object.freeze({ style: 'slide', variant: 'from-left' }),
    raid: Object.freeze({ style: 'drop', variant: 'bounce' }),
    reward: Object.freeze({ style: 'ripple', variant: 'shockwave' }),
    other: Object.freeze({ style: 'glitch', variant: 'scan' }),
  });
  const ALERT_LAYOUTS = Object.freeze([
    Object.freeze({ id: 'classic', label: 'Классика', description: 'Сохраняет оформление выбранной темы' }),
    Object.freeze({ id: 'compact', label: 'Компакт', description: 'Плотная карточка, имя на первом плане' }),
    Object.freeze({ id: 'banner', label: 'Баннер', description: 'Широкая горизонтальная композиция' }),
    Object.freeze({ id: 'centered', label: 'Центр', description: 'Симметричная карточка с центральным акцентом' }),
    Object.freeze({ id: 'bubble', label: 'Облако', description: 'Мягкие углы и лёгкий характер' }),
    Object.freeze({ id: 'minimal', label: 'Минимал', description: 'Тонкий акцент без плотной подложки' }),
    Object.freeze({ id: 'poster', label: 'Постер', description: 'Крупная вертикальная композиция' }),
    Object.freeze({ id: 'split', label: 'Разделение', description: 'Акцентная кромка и отдельная сумма' }),
    Object.freeze({ id: 'glass', label: 'Стекло', description: 'Полупрозрачная стеклянная панель' }),
    Object.freeze({ id: 'ticket', label: 'Билет', description: 'Пунктирная рамка и билетный силуэт' }),
    Object.freeze({ id: 'terminal', label: 'Терминал', description: 'Резкая геометрия и моноширинный акцент' }),
    Object.freeze({ id: 'stacked', label: 'Сумма снизу', description: 'Вертикальная раскладка с блоком суммы' }),
  ]);
  const ALERT_LAYOUT_IDS = Object.freeze(ALERT_LAYOUTS.map((layout) => layout.id));
  const ALERT_SURFACES = Object.freeze([
    Object.freeze({ id: 'theme', label: 'Тема' }),
    Object.freeze({ id: 'glass', label: 'Стекло' }),
    Object.freeze({ id: 'solid', label: 'Плотная' }),
    Object.freeze({ id: 'outline', label: 'Контур' }),
  ]);
  const ALERT_SURFACE_IDS = Object.freeze(ALERT_SURFACES.map((surface) => surface.id));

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
    const customLabel = plainText(firstValue(objects, ['CustomLabel', 'EventTitle', 'RewardName', 'RewardTitle', 'Title']));
    const createdAt = firstValue(objects, ['Time', 'Timestamp', 'CreatedAt', 'Date']);

    const event = {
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
      sourceType: textValue(caseValue(record, ['SourceType', 'Type', 'type'])) || 'Live',
    };
    const provider = textValue(caseValue(record, ['provider'])).toLowerCase();
    if (['donationalerts', 'donatepay', 'twitch'].includes(provider)) event.provider = provider;
    return event;
  }

  function normalizeRoutedEvent(record, source, options) {
    const settings = options || {};
    const event = normalizeEvent(record, settings);
    if (!event) return null;
    if (source === 'minichat' && settings.ignoreMinichatDonations && event.kind === 'donation') return null;
    return event;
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
    if (value === null || value === undefined || value === '') return fallback;
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(min, Math.min(max, number));
  }

  function boolParam(params, key, fallback) {
    if (!params.has(key)) return fallback;
    return !['0', 'false', 'off', 'no'].includes(String(params.get(key)).toLowerCase());
  }

  function enumParam(params, key, values, fallback) {
    const value = params.get(key);
    return values.includes(value) ? value : fallback;
  }

  function safeTitle(value, fallback) {
    return String(value || fallback)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || fallback;
  }

  function validColor(value) {
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(value || '').trim()) ? String(value).trim() : null;
  }

  function resolveAlertAnimation(styleId, variantId, kind) {
    const fallback = Object.prototype.hasOwnProperty.call(DEFAULT_ALERT_ANIMATIONS, kind)
      ? DEFAULT_ALERT_ANIMATIONS[kind]
      : DEFAULT_ALERT_ANIMATIONS.other;
    const style = Object.prototype.hasOwnProperty.call(ALERT_ANIMATIONS_BY_ID, styleId)
      ? ALERT_ANIMATIONS_BY_ID[styleId]
      : ALERT_ANIMATIONS_BY_ID[fallback.style];
    const variant = style.variants.find((item) => item.id === variantId) || style.variants.find((item) => item.id === fallback.variant) || style.variants[0];
    return { style: style.id, variant: variant.id };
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
    const typeAnimations = {};
    const typeAnimationVariants = {};
    for (const kind of TYPE_ORDER) {
      const suffix = camelParam(kind);
      const color = validColor(params.get(`color${suffix}`));
      if (color) typeColors[kind] = color;
      const duration = params.get(`duration${suffix}`);
      if (duration !== null && duration !== '') typeDurations[kind] = clampNumber(duration, 6, 2, 30) * 1000;
      const animation = resolveAlertAnimation(params.get(`animation${suffix}`), params.get(`animationVariant${suffix}`), kind);
      typeAnimations[kind] = animation.style;
      typeAnimationVariants[kind] = animation.variant;
    }
    const minAmount = clampNumber(params.get('min'), 0, 0, 1000000000);
    const durationSeconds = clampNumber(params.get('duration'), 6, 2, 30);
    const scheme = ['classic', 'retro', 'bubble', 'crystal', 'spooky'].includes(params.get('soundScheme'))
      ? params.get('soundScheme') : 'classic';
    const widgetType = ['alerts', 'fundraiser', 'top-donors', 'recent-donations'].includes(params.get('type')) ? params.get('type') : 'alerts';

    return {
      theme,
      themeId: theme.id,
      wsUrl: validSocketUrl(params.get('ws') || DEFAULT_WS),
      demo: widgetType === 'top-donors' ? false : boolParam(params, 'demo', false),
      preview: boolParam(params, 'preview', false),
      debug: boolParam(params, 'debug', false),
      minAmount,
      durationMs: durationSeconds * 1000,
      typeDurations,
      typeColors,
      typeAnimations,
      typeAnimationVariants,
      enabledTypes: acceptedTypes,
      sound: boolParam(params, 'sound', true),
      soundVolume: clampNumber(params.get('volume'), 70, 0, 100),
      soundScheme: scheme,
      alertScale: clampNumber(params.get('alertScale'), 100, 50, 150) / 100,
      alertPosition: ['top', 'center', 'bottom'].includes(params.get('alertPosition')) ? params.get('alertPosition') : 'bottom',
      alertAlign: ['left', 'center', 'right'].includes(params.get('alertAlign')) ? params.get('alertAlign') : 'center',
      alertLayout: enumParam(params, 'alertLayout', ALERT_LAYOUT_IDS, 'classic'),
      alertWidth: clampNumber(params.get('alertWidth'), 640, 380, 960),
      alertShowMessage: boolParam(params, 'showAlertMessage', true),
      alertShowAmount: boolParam(params, 'showAlertAmount', true),
      alertShowBadge: boolParam(params, 'showAlertBadge', true),
      alertShowFooter: boolParam(params, 'showAlertFooter', true),
      alertShowBrand: boolParam(params, 'showAlertBrand', true),
      alertShowEyebrow: boolParam(params, 'showAlertEyebrow', true),
      alertRadius: params.has('alertRadius') ? Math.round(clampNumber(params.get('alertRadius'), 14, 0, 40)) : null,
      alertPadding: params.has('alertPadding') ? Math.round(clampNumber(params.get('alertPadding'), 22, 10, 48)) : null,
      alertSurface: enumParam(params, 'alertSurface', ALERT_SURFACE_IDS, 'theme'),
      widgetType,
      eventSourceMode: widgetType === 'top-donors'
        ? 'providers'
        : enumParam(params, 'sourceMode', ['both', 'providers', 'minichat'], 'both'),
      topDonorsPeriod: enumParam(params, 'topPeriod', ['day', 'week', 'month', 'all'], 'week'),
      topDonorsLimit: [3, 5, 10].includes(Number(params.get('topLimit'))) ? Number(params.get('topLimit')) : 3,
      topDonorsCurrency: toCurrency(params.get('topCurrency'), '₽').slice(0, 8) || '₽',
      topDonorsTitle: safeTitle(params.get('topTitle'), 'Топ донатеров'),
      topDonorsMetric: enumParam(params, 'topMetric', ['amount', 'count'], 'amount'),
      topDonorsLayout: enumParam(params, 'topLayout', ['compact', 'cards', 'minimal'], 'compact'),
      topDonorsShowRank: boolParam(params, 'topRank', true),
      topDonorsShowCount: boolParam(params, 'topCount', true),
      recentDonationsLimit: [3, 5, 10].includes(Number(params.get('recentLimit'))) ? Number(params.get('recentLimit')) : 5,
      recentDonationsTitle: safeTitle(params.get('recentTitle'), 'Последние донаты'),
      recentDonationsLayout: enumParam(params, 'recentLayout', ['compact', 'cards', 'minimal'], 'compact'),
      fundraiserTitle: String(params.get('goalTitle') || 'Цель стрима').trim().slice(0, 80) || 'Цель стрима',
      fundraiserTarget: clampNumber(params.get('goalTarget'), 10000, 1, 1000000000),
      fundraiserCurrent: clampNumber(params.get('goalCurrent'), 0, 0, 1000000000),
      fundraiserCurrency: toCurrency(params.get('goalCurrency'), toCurrency(params.get('currency'), '₽')).slice(0, 8) || '₽',
      fundraiserCurrencyInput: String(params.get('goalCurrency') || params.get('currency') || '₽').trim().slice(0, 8) || '₽',
      fundraiserCurrencyDisplay: enumParam(params, 'goalCurrencyDisplay', ['symbol', 'code'], 'symbol'),
      fundraiserAuto: boolParam(params, 'goalAuto', true),
      fundraiserDesign: enumParam(params, 'goalDesign', ['theme', 'custom'], 'theme'),
      fundraiserLayout: enumParam(params, 'goalLayout', ['horizontal', 'vertical'], 'horizontal'),
      fundraiserWidth: clampNumber(params.get('goalWidth'), 740, 240, 1000),
      fundraiserTitlePosition: enumParam(params, 'goalTitlePosition', ['top', 'bottom', 'hidden'], 'top'),
      fundraiserTitleAlign: enumParam(params, 'goalTitleAlign', ['left', 'center', 'right'], 'center'),
      fundraiserProgressPosition: enumParam(params, 'goalProgressPosition', ['inside', 'below'], 'below'),
      fundraiserValueFormat: enumParam(params, 'goalValueFormat', ['amount-target', 'amount', 'percent', 'amount-target-percent'], 'amount-target'),
      fundraiserCountdownMode: enumParam(params, 'goalCountdownMode', ['hidden', 'deadline'], 'hidden'),
      fundraiserDeadline: clampNumber(params.get('goalDeadline'), 0, 0, 4102444800000),
      fundraiserCardBorder: boolParam(params, 'goalCardBorder', true),
      fundraiserCardBorderWidth: clampNumber(params.get('goalCardBorderWidth'), 1, 0, 10),
      fundraiserCardBorderColor: validColor(params.get('goalCardBorderColor')) || validColor(theme.accentColor) || '#FF3EF0',
      fundraiserCardRadius: clampNumber(params.get('goalCardRadius'), 14, 0, 64),
      fundraiserPanel: boolParam(params, 'goalPanel', true),
      fundraiserPanelColor: validColor(params.get('goalPanelColor')) || validColor(theme.backgroundColor) || '#151820',
      fundraiserPanelOpacity: clampNumber(params.get('goalPanelOpacity'), 90, 0, 100),
      fundraiserIndicatorHeight: clampNumber(params.get('goalIndicatorHeight'), 14, 4, 48),
      fundraiserIndicatorRadius: clampNumber(params.get('goalIndicatorRadius'), 14, 0, 48),
      fundraiserIndicatorBorder: boolParam(params, 'goalIndicatorBorder', true),
      fundraiserIndicatorBorderWidth: clampNumber(params.get('goalIndicatorBorderWidth'), 1, 0, 10),
      fundraiserIndicatorBorderColor: validColor(params.get('goalIndicatorBorderColor')) || validColor(theme.accentColor) || '#FF3EF0',
      fundraiserTrackColor: validColor(params.get('goalTrackColor')) || '#151820',
      fundraiserTrackOpacity: clampNumber(params.get('goalTrackOpacity'), 100, 0, 100),
      fundraiserGradient: boolParam(params, 'goalGradient', true),
      fundraiserFillColor: validColor(params.get('goalFillColor')) || validColor(theme.accentColor) || '#FF3EF0',
      fundraiserFillEndColor: validColor(params.get('goalFillEndColor')) || '#FFFFFF',
      fundraiserGradientAngle: clampNumber(params.get('goalGradientAngle'), 90, 0, 360),
      fundraiserTitleFont: enumParam(params, 'goalTitleFont', ['theme', 'system', 'arial', 'georgia', 'mono', 'trebuchet'], 'theme'),
      fundraiserTitleSize: clampNumber(params.get('goalTitleSize'), 34, 10, 72),
      fundraiserTitleWeight: clampNumber(params.get('goalTitleWeight'), 800, 300, 900),
      fundraiserTitleColor: validColor(params.get('goalTitleColor')) || validColor(theme.textColor) || '#FFFFFF',
      fundraiserValueFont: enumParam(params, 'goalValueFont', ['theme', 'system', 'arial', 'georgia', 'mono', 'trebuchet'], 'theme'),
      fundraiserValueSize: clampNumber(params.get('goalValueSize'), 22, 8, 60),
      fundraiserValueWeight: clampNumber(params.get('goalValueWeight'), 800, 300, 900),
      fundraiserValueColor: validColor(params.get('goalValueColor')) || validColor(theme.textColor) || '#FFFFFF',
      fundraiserShowNote: boolParam(params, 'goalShowNote', true),
      confetti: boolParam(params, 'confetti', true),
      currency: toCurrency(params.get('currency'), '₽'),
      maxQueue: Math.round(clampNumber(params.get('queue'), 20, 1, 50)),
      exitMs: Math.round(clampNumber(params.get('exit'), 380, 0, 2000)),
      status: boolParam(params, 'status', true),
      ignoreMinichatDonations: boolParam(params, 'ignoreMinichatDonations', false),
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
      const animation = resolveAlertAnimation(
        this.config.typeAnimations && this.config.typeAnimations[event.kind],
        this.config.typeAnimationVariants && this.config.typeAnimationVariants[event.kind],
        event.kind,
      );
      event.animation = animation.style;
      event.animationVariant = animation.variant;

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
      if (!this.active || this.destroyed || this.exitTimer !== null) return;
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
      if (this.active) {
        this.dismiss();
        this.onChange(0, this.active);
        return;
      }
      this.onChange(0, null);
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

  class FundraiserProgress {
    constructor(options) {
      const opts = options || {};
      this.seed = clampNumber(opts.current, 0, 0, 1000000000);
      this.current = this.seed;
      this.currency = toCurrency(opts.currency, '₽');
      this.auto = opts.auto !== false;
      this.lastDonor = '';
      this.seenDonationIds = new Map();
    }

    restore(snapshot, now = Date.now()) {
      if (!snapshot || Number(snapshot.seed) !== this.seed || !Number.isFinite(Number(snapshot.current))) return false;
      if (snapshot.currency !== undefined && toCurrency(snapshot.currency, this.currency) !== this.currency) return false;
      this.current = clampNumber(snapshot.current, this.seed, 0, 1000000000);
      this.lastDonor = String(snapshot.lastDonor || '').slice(0, 80);
      this.seenDonationIds.clear();
      if (Array.isArray(snapshot.recentIds)) {
        snapshot.recentIds.slice(-500).forEach((entry) => {
          if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Number.isFinite(Number(entry[1]))) return;
          if (now - Number(entry[1]) > 86400000) return;
          this.seenDonationIds.set(entry[0].slice(0, 256), Number(entry[1]));
        });
      }
      return true;
    }

    snapshot() {
      return {
        seed: this.seed,
        currency: this.currency,
        current: this.current,
        lastDonor: this.lastDonor,
        recentIds: Array.from(this.seenDonationIds.entries()).slice(-500),
      };
    }

    setCurrent(value, donor) {
      if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return false;
      this.current = clampNumber(value, this.current, 0, 1000000000);
      this.lastDonor = String(donor || '').slice(0, 80);
      return true;
    }

    adjust(amount, donor) {
      if (amount === null || amount === undefined || amount === '' || !Number.isFinite(Number(amount))) return false;
      return this.setCurrent(this.current + Number(amount), donor);
    }

    countDonation(event, now = Date.now()) {
      if (!this.auto || !event || event.kind !== 'donation' || !Number.isFinite(Number(event.amount)) || Number(event.amount) <= 0) return false;
      if (toCurrency(event.currency, this.currency) !== this.currency) return false;
      for (const [id, time] of this.seenDonationIds) if (now - time > 86400000) this.seenDonationIds.delete(id);
      const id = String(event.id || '').trim().slice(0, 256);
      if (id) {
        if (this.seenDonationIds.has(id)) return false;
        this.seenDonationIds.set(id, now);
        while (this.seenDonationIds.size > 500) this.seenDonationIds.delete(this.seenDonationIds.keys().next().value);
      }
      return this.adjust(Number(event.amount), event.name);
    }
  }

  class DonorLeaderboard {
    constructor(options) {
      const opts = options || {};
      this.maxEvents = Math.max(100, Math.min(10000, Math.round(Number(opts.maxEvents) || 5000)));
      this.events = [];
      this.seenDonationIds = new Map();
    }

    clear() {
      this.events = [];
      this.seenDonationIds.clear();
    }

    restore(snapshot, now = Date.now()) {
      this.clear();
      if (!snapshot || Number(snapshot.version) !== 1 || !Array.isArray(snapshot.events)) return false;
      snapshot.events.slice(-this.maxEvents).forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        const provider = String(entry.provider || '').toLowerCase();
        const id = String(entry.id || '').trim().slice(0, 256);
        const amount = Number(entry.amount);
        const timestamp = Number(entry.timestamp);
        const currency = toCurrency(entry.currency, '');
        const name = String(entry.name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!['donationalerts', 'donatepay'].includes(provider) || !id || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000
          || !Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now + 5 * 60 * 1000 || !currency || !name) return;
        const key = `${provider}:${id}`;
        if (this.seenDonationIds.has(key)) return;
        const event = { provider, id, name, amount, currency, timestamp };
        this.events.push(event);
        this.seenDonationIds.set(key, timestamp);
      });
      while (this.events.length > this.maxEvents) {
        const removed = this.events.shift();
        this.seenDonationIds.delete(`${removed.provider}:${removed.id}`);
      }
      return true;
    }

    snapshot() {
      return { version: 1, events: this.events.slice(-this.maxEvents).map((event) => ({ ...event })) };
    }

    recordDonation(event, now = Date.now()) {
      if (!event || event.kind !== 'donation' || !['donationalerts', 'donatepay'].includes(String(event.provider || '').toLowerCase())) return false;
      const provider = String(event.provider).toLowerCase();
      const id = String(event.id || '').trim().slice(0, 256);
      const amount = Number(event.amount);
      const currency = toCurrency(event.currency, '');
      const name = String(event.name || 'Аноним').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Аноним';
      if (!id || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000 || !currency) return false;
      const key = `${provider}:${id}`;
      if (this.seenDonationIds.has(key)) return false;
      let timestamp = Number(event.createdAt);
      if (!Number.isFinite(timestamp)) timestamp = Date.parse(String(event.createdAt || ''));
      if (Number.isFinite(timestamp) && timestamp > 0 && timestamp < 1000000000000) timestamp *= 1000;
      if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now + 5 * 60 * 1000) timestamp = now;
      const record = { provider, id, name, amount, currency, timestamp };
      this.events.push(record);
      this.seenDonationIds.set(key, timestamp);
      while (this.events.length > this.maxEvents) {
        const removed = this.events.shift();
        this.seenDonationIds.delete(`${removed.provider}:${removed.id}`);
      }
      return true;
    }

    ranking(options) {
      const opts = options || {};
      const periodMs = { day: 24 * 60 * 60 * 1000, week: 7 * 24 * 60 * 60 * 1000, month: 30 * 24 * 60 * 60 * 1000 }[opts.period] || Infinity;
      const currency = opts.currency ? toCurrency(opts.currency, '') : '';
      const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
      const limit = Math.max(1, Math.min(10, Math.round(Number(opts.limit) || 3)));
      const metric = opts.metric === 'count' ? 'count' : 'amount';
      const totals = new Map();
      this.events.forEach((event) => {
        if (currency && event.currency !== currency) return;
        if (Number.isFinite(periodMs) && now - event.timestamp > periodMs) return;
        const normalizedName = event.name.normalize('NFKC').toLocaleLowerCase('ru-RU');
        const key = `${event.currency}\u0000${normalizedName}`;
        const current = totals.get(key) || { name: event.name, currency: event.currency, total: 0, donations: 0, latestAt: 0 };
        current.total += event.amount;
        current.donations += 1;
        if (event.timestamp >= current.latestAt) current.name = event.name;
        current.latestAt = Math.max(current.latestAt, event.timestamp);
        totals.set(key, current);
      });
      return Array.from(totals.values())
        .sort((left, right) => (metric === 'count' ? right.donations - left.donations || right.total - left.total : right.total - left.total || right.donations - left.donations)
          || right.latestAt - left.latestAt || left.name.localeCompare(right.name, 'ru'))
        .slice(0, limit);
    }
  }

  class RecentDonations {
    constructor(options) {
      const opts = options || {};
      this.maxEvents = Math.max(1, Math.min(500, Math.round(Number(opts.maxEvents) || 100)));
      this.events = [];
      this.seenDonationIds = new Set();
    }

    clear() {
      this.events = [];
      this.seenDonationIds.clear();
    }

    restore(snapshot, now = Date.now()) {
      this.clear();
      if (!snapshot || Number(snapshot.version) !== 1 || !Array.isArray(snapshot.events)) return false;
      snapshot.events.slice(0, this.maxEvents).forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        const id = String(entry.id || '').trim().slice(0, 256);
        const amount = Number(entry.amount);
        const timestamp = Number(entry.timestamp);
        const currency = toCurrency(entry.currency, '');
        const name = plainText(entry.name).slice(0, 80);
        if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000
          || !Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now + 5 * 60 * 1000 || !currency || !name
          || (id && this.seenDonationIds.has(id))) return;
        this.events.push({ id, name, amount, currency, timestamp });
        if (id) this.seenDonationIds.add(id);
      });
      this.events.sort((left, right) => right.timestamp - left.timestamp);
      return true;
    }

    snapshot() {
      return { version: 1, events: this.events.slice(0, this.maxEvents).map((event) => ({ ...event })) };
    }

    recordDonation(event, now = Date.now()) {
      if (!event || event.kind !== 'donation') return false;
      const id = String(event.id || '').trim().slice(0, 256);
      const amount = Number(event.amount);
      const currency = toCurrency(event.currency, '');
      const name = plainText(event.name || 'Аноним').slice(0, 80) || 'Аноним';
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000 || !currency || (id && this.seenDonationIds.has(id))) return false;
      let timestamp = Number(event.createdAt);
      if (!Number.isFinite(timestamp)) timestamp = Date.parse(String(event.createdAt || ''));
      if (Number.isFinite(timestamp) && timestamp > 0 && timestamp < 1000000000000) timestamp *= 1000;
      if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now + 5 * 60 * 1000) timestamp = now;
      const donation = { id, name, amount, currency, timestamp };
      const insertAt = this.events.findIndex((entry) => entry.timestamp <= timestamp);
      if (insertAt === -1) this.events.push(donation);
      else this.events.splice(insertAt, 0, donation);
      if (id) this.seenDonationIds.add(id);
      while (this.events.length > this.maxEvents) {
        const removed = this.events.pop();
        if (removed.id) this.seenDonationIds.delete(removed.id);
      }
      return true;
    }

    latest(limit) {
      const count = Math.max(1, Math.min(10, Math.round(Number(limit) || 5)));
      return this.events.slice(0, count);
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
    ALERT_ANIMATIONS,
    DEFAULT_ALERT_ANIMATIONS,
    ALERT_LAYOUTS,
    ALERT_SURFACES,
    resolveAlertAnimation,
    normalizeKind,
    normalizeEvent,
    normalizeRoutedEvent,
    parseFrame,
    readConfig,
    validSocketUrl,
    validControlUrl,
    validColor,
    eventColor,
    AlertQueue,
    FundraiserProgress,
    DonorLeaderboard,
    RecentDonations,
    ReconnectingSocket,
    makeDemoEvent,
  });
});
