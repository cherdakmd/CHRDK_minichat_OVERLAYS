'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { ObsWebSocketClient } = require('./obs-websocket-client.js');
const { DonationProviderManager } = require('./donation-providers.js');
const { TwitchProviderManager } = require('./twitch-provider.js');
const { VkLiveProviderManager } = require('./vklive-provider.js');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_PORT = 8765;
const EVENT_KINDS = new Set(['donation', 'subscription', 'giftSubscription', 'follow', 'raid', 'reward', 'other']);
const MAX_RECENT_PROVIDER_EVENTS = 30;
const CONTROL_STATES = new Set(['demo', 'connecting', 'connected', 'provider-only', 'reconnecting', 'error', 'unsupported', 'stopped']);
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isControlId(value) {
  return /^[A-Za-z0-9_-]{8,64}$/.test(String(value || ''));
}

function isLoopbackHostHeader(hostHeader) {
  if (!hostHeader) return false;
  try {
    const hostname = new URL(`http://${hostHeader}`).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch (_) {
    return false;
  }
}

function sameOriginRequest(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' && parsed.host === req.headers.host;
  } catch (_) {
    return false;
  }
}

function isWebOrigin(value) {
  try {
    const serialized = String(value || '');
    const origin = new URL(serialized);
    return (origin.protocol === 'http:' || origin.protocol === 'https:')
      && origin.origin === serialized
      && !origin.username && !origin.password;
  } catch (_) {
    return false;
  }
}

function isOverlayUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return (url.protocol === 'http:' || url.protocol === 'https:')
      && !url.username && !url.password
      && Boolean(url.hostname)
      && url.pathname.endsWith('/overlay.html');
  } catch (_) {
    return false;
  }
}

function overlayOrigin(value) {
  try {
    const url = new URL(String(value || ''));
    if (!isOverlayUrl(url.href)) return '';
    return url.origin;
  } catch (_) {
    return '';
  }
}

function sendHtml(res, status, markup) {
  const data = Buffer.from(String(markup));
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  });
  res.end(data);
}

function safeDonationText(value, maxLength) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function normalizeProviderDonation(value) {
  if (!value || typeof value !== 'object' || !['donationalerts', 'donatepay'].includes(value.provider)) return null;
  const id = safeDonationText(value.id, 160);
  const amount = Number(value.amount);
  const currency = safeDonationText(value.currency, 8);
  if (!id || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000 || !currency) return null;
  const donation = {
    provider: value.provider,
    id: `${value.provider}:${id}`.slice(0, 180),
    kind: 'donation',
    name: safeDonationText(value.name, 100) || 'Аноним',
    amount,
    currency,
    message: safeDonationText(value.message, 2000),
  };
  if (Number.isFinite(value.createdAt)) donation.createdAt = value.createdAt;
  else if (typeof value.createdAt === 'string' && value.createdAt.trim()) donation.createdAt = value.createdAt.trim().slice(0, 64);
  return donation;
}

function normalizeProviderEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const provider = safeDonationText(value.provider, 32).toLowerCase();
  if (provider === 'donationalerts' || provider === 'donatepay') return normalizeProviderDonation(value);
  if (!['twitch', 'vklive'].includes(provider)) return null;
  const kind = safeDonationText(value.kind, 32);
  if (!EVENT_KINDS.has(kind) || kind === 'donation') return null;
  const rawId = safeDonationText(value.id, 160);
  if (!rawId) return null;
  const id = rawId.startsWith(`${provider}:`) ? rawId : `${provider}:${rawId}`;
  const event = {
    provider,
    id: id.slice(0, 180),
    kind,
    name: safeDonationText(value.name, 100) || 'Аноним',
    message: safeDonationText(value.message, 2000),
    recipient: safeDonationText(value.recipient, 100),
    customLabel: safeDonationText(value.customLabel, 160),
    sourceType: safeDonationText(value.sourceType, 40) || (provider === 'vklive' ? 'VK Video Live' : 'Twitch'),
  };
  const count = Number(value.count);
  if (Number.isFinite(count) && count > 0) event.count = Math.min(100000, Math.round(count));
  if (typeof value.createdAt === 'number' && Number.isFinite(value.createdAt)) event.createdAt = value.createdAt;
  else if (typeof value.createdAt === 'string' && value.createdAt.trim()) event.createdAt = value.createdAt.trim().slice(0, 64);
  return event;
}

function sendJson(res, status, value) {
  const data = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(data);
}

async function readJson(req, maxBytes = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, 'Слишком большой запрос.');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected object');
    return value;
  } catch (_) {
    throw new HttpError(400, 'Некорректный JSON.');
  }
}

async function readFormUrlEncoded(req, maxBytes = 64 * 1024) {
  const contentType = String(req.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded') throw new HttpError(415, 'VK WebHook должен использовать application/x-www-form-urlencoded.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, 'Слишком большой запрос VK WebHook.');
    chunks.push(chunk);
  }
  const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  if (params.getAll('event').length !== 1 || params.getAll('signature').length !== 1) {
    throw new HttpError(400, 'VK WebHook должен содержать event и signature.');
  }
  return { event: params.get('event') || '', signature: params.get('signature') || '' };
}

function staticFilePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch (_) {
    throw new HttpError(400, 'Некорректный путь.');
  }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const segments = relative.split(/[\\/]+/).filter(Boolean);
  const rootFiles = new Set(['index.html', 'overlay.html', 'obs-panel.html']);
  const safeAssetPath = segments.length > 1
    && ['assets', 'themes'].includes(segments[0])
    && segments.every((segment) => segment !== '.' && segment !== '..' && !segment.startsWith('.'));
  const safeRootFile = segments.length === 1 && rootFiles.has(segments[0]);
  if (!safeRootFile && !safeAssetPath) throw new HttpError(403, 'Этот файл не публикуется локальной панелью.');
  const target = path.resolve(ROOT, ...segments);
  if (target !== ROOT && !target.startsWith(`${ROOT}${path.sep}`)) throw new HttpError(403, 'Недопустимый путь.');
  return target;
}

function createObsControlServer(options = {}) {
  let obsClient = null;
  let obsStatus = { connected: false, state: 'disconnected', obsVersion: '', obsWebSocketVersion: '' };
  const overlayStatuses = new Map();
  const overlayCommands = new Map();
  const overlayDonationEvents = new Map();
  const recentProviderEvents = [];
  const providerDonationIds = new Map();
  const controlOrigins = new Map();
  const createObsClient = options.createObsClient || ((config) => new ObsWebSocketClient(config));

  function publishProviderEvent(value) {
    const providerEvent = normalizeProviderEvent(value);
    if (!providerEvent) return false;
    const now = Date.now();
    for (const [id, seenAt] of providerDonationIds) if (now - seenAt > 86400000) providerDonationIds.delete(id);
    if (providerDonationIds.has(providerEvent.id)) return false;
    providerDonationIds.set(providerEvent.id, now);
    while (providerDonationIds.size > 1000) providerDonationIds.delete(providerDonationIds.keys().next().value);
    recentProviderEvents.unshift({ ...providerEvent, receivedAt: now });
    if (recentProviderEvents.length > MAX_RECENT_PROVIDER_EVENTS) recentProviderEvents.length = MAX_RECENT_PROVIDER_EVENTS;

    for (const [controlId, status] of overlayStatuses) {
      if (!status || now - Number(status.updatedAt) > 15000 || ['demo', 'stopped'].includes(status.state)) continue;
      const queue = overlayDonationEvents.get(controlId) || [];
      if (queue.some((event) => event.id === providerEvent.id)) continue;
      queue.push(providerEvent);
      while (queue.length > 50) queue.shift();
      overlayDonationEvents.set(controlId, queue);
    }
    return true;
  }

  const donationProviders = options.donationProviders || new DonationProviderManager({
    onDonation: publishProviderEvent,
    fetch: options.providerFetch,
    WebSocketImpl: options.providerWebSocket,
  });
  const twitchProvider = options.twitchProvider || new TwitchProviderManager({
    onEvent: publishProviderEvent,
    fetch: options.twitchFetch,
    WebSocketImpl: options.twitchWebSocket,
  });
  const vkLiveProvider = options.vkLiveProvider || new VkLiveProviderManager({
    onEvent: publishProviderEvent,
    fetch: options.vkLiveFetch,
    WebSocketImpl: options.vkLiveWebSocket,
  });

  function requireObs() {
    if (!obsClient || !obsClient.connected) throw new HttpError(409, 'Сначала подключитесь к OBS WebSocket.');
    return obsClient;
  }

  function rememberOverlayUrl(value) {
    try {
      const url = new URL(String(value || ''));
      const controlId = url.searchParams.get('controlId') || '';
      const origin = overlayOrigin(url.href);
      if (origin && isControlId(controlId)) controlOrigins.set(controlId, origin);
    } catch (_) {}
  }

  function authorizeControlRequest(req, res, controlId) {
    if (!isControlId(controlId)) throw new HttpError(400, 'Некорректный ID Browser Source.');
    const origin = req.headers.origin;
    if (!origin) return;
    const isPanelOrigin = isLoopbackHostHeader(req.headers.host) && sameOriginRequest(req);
    if (!isPanelOrigin && controlOrigins.get(controlId) !== origin) {
      throw new HttpError(403, 'Команда не разрешена для этого источника. Переподключите оверлей из OBS Dock.');
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.headers['access-control-request-private-network'] === 'true') {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
  }

  async function readOverlaySource(client, inputName) {
    const result = await client.request('GetInputSettings', { inputName });
    const settings = result.inputSettings || {};
    if (result.inputKind && !String(result.inputKind).includes('browser_source')) {
      throw new HttpError(400, 'Выбранный источник не является Browser Source.');
    }
    if (!isOverlayUrl(settings.url)) throw new HttpError(404, 'В этом Browser Source не найден overlay.html.');
    rememberOverlayUrl(settings.url);
    return { inputName, inputKind: result.inputKind || 'browser_source', inputSettings: settings };
  }

  async function handleApi(req, res, url) {
    const pathname = url.pathname;
    const method = req.method || 'GET';
    const isControlRoute = pathname.startsWith('/api/control/');

    if (isControlRoute && method === 'OPTIONS') {
      const origin = req.headers.origin;
      if (!isWebOrigin(origin)) throw new HttpError(403, 'Некорректный источник запроса.');
      const headers = {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
        'Cache-Control': 'no-store',
        'Vary': 'Origin',
      };
      if (req.headers['access-control-request-private-network'] === 'true') {
        headers['Access-Control-Allow-Private-Network'] = 'true';
      }
      res.writeHead(204, headers);
      res.end();
      return;
    }

    const isDonationCallback = pathname === '/api/donations/donationalerts/callback';
    const isTwitchCallback = pathname === '/api/providers/twitch/callback';
    const isVkLiveCallback = pathname === '/api/providers/vklive/callback';
    const isVkLiveWebhook = pathname === '/api/providers/vklive/webhook';
    if (pathname.startsWith('/api/obs/')) {
      if (!isLoopbackHostHeader(req.headers.host) || !sameOriginRequest(req)) {
        throw new HttpError(403, 'OBS можно управлять только из локальной Dock-панели.');
      }
    } else if (pathname.startsWith('/api/donations/')) {
      if (!isLoopbackHostHeader(req.headers.host) || (!isDonationCallback && !sameOriginRequest(req))) {
        throw new HttpError(403, 'Донатные сервисы можно подключать только из локальной Dock-панели.');
      }
    } else if (pathname.startsWith('/api/providers/')) {
      if ((!isVkLiveWebhook && !isLoopbackHostHeader(req.headers.host))
        || (!isTwitchCallback && !isVkLiveCallback && !isVkLiveWebhook && !sameOriginRequest(req))) {
        throw new HttpError(403, 'Сервисы можно подключать только из локальной Dock-панели.');
      }
    } else if (!isControlRoute && !sameOriginRequest(req)) {
      throw new HttpError(403, 'Разрешены только запросы с этой панели.');
    }

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, obsConnected: obsStatus.connected, panelVersion: 1 });
    }

    if (pathname === '/api/donations/status' && method === 'GET') {
      const status = donationProviders.getStatus();
      return sendJson(res, 200, {
        ...status,
        providers: { ...(status.providers || {}), twitch: twitchProvider.getStatus(), vklive: vkLiveProvider.getStatus() },
        recentEvents: recentProviderEvents,
      });
    }

    if (pathname === '/api/providers/twitch/authorize' && method === 'POST') {
      const body = await readJson(req);
      const redirectUri = new URL('/api/providers/twitch/callback', `http://${req.headers.host}`).href;
      try {
        return sendJson(res, 200, twitchProvider.beginOAuth(body.clientId, body.clientSecret, body.channelLogin, redirectUri));
      } catch (error) {
        throw new HttpError(400, error.message || 'Не удалось начать авторизацию Twitch.');
      }
    }

    if (pathname === '/api/providers/twitch/callback' && method === 'GET') {
      try {
        await twitchProvider.completeOAuth({
          code: url.searchParams.get('code') || '',
          state: url.searchParams.get('state') || '',
          error: url.searchParams.get('error') || '',
        });
        return sendHtml(res, 200, '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Авторизация Twitch завершена</title><body style="margin:3rem auto;max-width:36rem;padding:0 1rem;font:16px system-ui;background:#0b0d14;color:#edf1f8"><h1>Авторизация Twitch завершена</h1><p>Вернитесь в OBS Dock: подключение EventSub ещё проверяется, статус обновится автоматически.</p></body></html>');
      } catch (_) {
        return sendHtml(res, 400, '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Подключение Twitch</title><body style="margin:3rem auto;max-width:36rem;padding:0 1rem;font:16px system-ui;background:#0b0d14;color:#edf1f8"><h1>Подключение не завершено</h1><p>Вернитесь в OBS Dock, проверьте статус Twitch и запустите подключение заново.</p></body></html>');
      }
    }

    if (pathname === '/api/providers/twitch/disconnect' && method === 'POST') {
      return sendJson(res, 200, { status: twitchProvider.disconnect() });
    }

    if (isVkLiveWebhook) {
      if (method !== 'POST') throw new HttpError(405, 'VK WebHook принимает только POST.');
      try {
        const form = await readFormUrlEncoded(req);
        return sendJson(res, 200, vkLiveProvider.handleWebhook(form.event, form.signature, publishProviderEvent));
      } catch (error) {
        if (error instanceof HttpError) return sendJson(res, 200, { id: '', status: 'unprocessable' });
        throw error;
      }
    }

    if (pathname === '/api/providers/vklive/authorize' && method === 'POST') {
      const body = await readJson(req);
      const redirectUri = new URL('/api/providers/vklive/callback', `http://${req.headers.host}`).href;
      try {
        return sendJson(res, 200, vkLiveProvider.beginOAuth(body.clientId, body.clientSecret, redirectUri));
      } catch (error) {
        throw new HttpError(400, error.message || 'Не удалось начать авторизацию VK Video Live.');
      }
    }

    if (pathname === '/api/providers/vklive/callback' && method === 'GET') {
      try {
        await vkLiveProvider.completeOAuth({
          code: url.searchParams.get('code') || '',
          state: url.searchParams.get('state') || '',
          error: url.searchParams.get('error') || '',
        });
        return sendHtml(res, 200, '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>VK Video Live подключён</title><body style="margin:3rem auto;max-width:36rem;padding:0 1rem;font:16px system-ui;background:#0b0d14;color:#edf1f8"><h1>VK Video Live подключён</h1><p>Вернитесь в OBS Dock: соединение с PubSub и подписки на события ещё проверяются, статус обновится автоматически.</p></body></html>');
      } catch (error) {
        const message = error && error.message === 'Авторизация отменена в VK Video Live.'
          ? 'Авторизация отменена. Вернитесь в Dock и попробуйте снова.'
          : 'Не удалось завершить авторизацию. Проверьте статус VK Video Live в OBS Dock и запустите подключение заново.';
        return sendHtml(res, 400, `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Подключение VK Video Live</title><body style="margin:3rem auto;max-width:36rem;padding:0 1rem;font:16px system-ui;background:#0b0d14;color:#edf1f8"><h1>Подключение не завершено</h1><p>${message}</p><p>Вернитесь в OBS Dock.</p></body></html>`);
      }
    }

    if (pathname === '/api/providers/vklive/webhook/configure' && method === 'POST') {
      const body = await readJson(req);
      try {
        return sendJson(res, 200, { status: vkLiveProvider.setWebhookSignatureKey(body.signatureKey) });
      } catch (error) {
        throw new HttpError(400, error.message || 'Не удалось настроить подпись VK WebHook.');
      }
    }

    if (pathname === '/api/providers/vklive/disconnect' && method === 'POST') {
      return sendJson(res, 200, { status: vkLiveProvider.disconnect() });
    }

    if (pathname === '/api/donations/donationalerts/authorize' && method === 'POST') {
      const body = await readJson(req);
      const redirectUri = new URL('/api/donations/donationalerts/callback', `http://${req.headers.host}`).href;
      try {
        const result = donationProviders.beginDonationAlertsOAuth(body.clientId, body.clientSecret, redirectUri);
        return sendJson(res, 200, result);
      } catch (error) {
        throw new HttpError(400, error.message || 'Не удалось начать авторизацию DonationAlerts.');
      }
    }

    if (pathname === '/api/donations/donationalerts/callback' && method === 'GET') {
      try {
        await donationProviders.completeDonationAlertsOAuth({
          code: url.searchParams.get('code') || '',
          state: url.searchParams.get('state') || '',
          error: url.searchParams.get('error') || '',
        });
        return sendHtml(res, 200, '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DonationAlerts подключён</title><body style="margin:3rem auto;max-width:36rem;padding:0 1rem;font:16px system-ui;background:#0b0d14;color:#edf1f8"><h1>DonationAlerts подключён</h1><p>Вернитесь в OBS Dock. Это окно можно закрыть.</p></body></html>');
      } catch (error) {
        const status = error instanceof HttpError ? error.status : 400;
        const message = error && error.message === 'Авторизация отменена в DonationAlerts.'
          ? 'Авторизация отменена. Вернитесь в Dock и попробуйте снова.'
          : 'Не удалось завершить авторизацию. Проверьте статус сервиса в OBS Dock и запустите подключение заново.';
        return sendHtml(res, status, `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Подключение DonationAlerts</title><body style="margin:3rem auto;max-width:36rem;padding:0 1rem;font:16px system-ui;background:#0b0d14;color:#edf1f8"><h1>Подключение не завершено</h1><p>${message}</p><p>Вернитесь в OBS Dock.</p></body></html>`);
      }
    }

    if (pathname === '/api/donations/donationalerts/disconnect' && method === 'POST') {
      donationProviders.disconnect('donationalerts');
      return sendJson(res, 200, donationProviders.getStatus());
    }

    if (pathname === '/api/donations/donatepay/connect' && method === 'POST') {
      const body = await readJson(req);
      try {
        const status = await donationProviders.connectDonatePay(body.apiToken);
        return sendJson(res, 200, { status });
      } catch (error) {
        throw new HttpError(400, error.message || 'Не удалось подключиться к DonatePay.');
      }
    }

    if (pathname === '/api/donations/donatepay/disconnect' && method === 'POST') {
      donationProviders.disconnect('donatepay');
      return sendJson(res, 200, donationProviders.getStatus());
    }

    if (pathname === '/api/obs/status' && method === 'GET') {
      return sendJson(res, 200, Object.assign({}, obsStatus));
    }

    if (pathname === '/api/obs/connect' && method === 'POST') {
      const body = await readJson(req);
      const port = Math.round(Number(body.port) || 4455);
      if (port < 1 || port > 65535) throw new HttpError(400, 'Укажите корректный порт OBS WebSocket.');
      const password = String(body.password || '');
      if (password.length > 1024) throw new HttpError(400, 'Пароль слишком длинный.');

      if (obsClient) obsClient.close();
      obsStatus = { connected: false, state: 'connecting', obsVersion: '', obsWebSocketVersion: '' };
      const client = createObsClient({ port, password });
      obsClient = client;
      client.on('state', (state) => {
        if (obsClient !== client) return;
        if (!state.connected) {
          obsStatus = { connected: false, state: state.reason || 'closed', obsVersion: '', obsWebSocketVersion: '' };
        }
      });
      try {
        await client.connect();
        const version = await client.request('GetVersion');
        obsStatus = {
          connected: true,
          state: 'connected',
          obsVersion: String(version.obsVersion || ''),
          obsWebSocketVersion: String(version.obsWebSocketVersion || ''),
        };
        return sendJson(res, 200, Object.assign({}, obsStatus));
      } catch (error) {
        if (obsClient === client) obsClient = null;
        try { client.close(); } catch (_) {}
        obsStatus = { connected: false, state: 'error', error: error.message, obsVersion: '', obsWebSocketVersion: '' };
        throw new HttpError(502, error.message || 'Не удалось подключиться к OBS.');
      }
    }

    if (pathname === '/api/obs/disconnect' && method === 'POST') {
      if (obsClient) obsClient.close();
      obsClient = null;
      obsStatus = { connected: false, state: 'disconnected', obsVersion: '', obsWebSocketVersion: '' };
      return sendJson(res, 200, Object.assign({}, obsStatus));
    }

    if (pathname === '/api/obs/sources' && method === 'GET') {
      const client = requireObs();
      const result = await client.request('GetInputList');
      const browserInputs = (result.inputs || []).filter((input) => String(input.inputKind || '').includes('browser_source'));
      const sources = [];
      for (const input of browserInputs) {
        try {
          const details = await readOverlaySource(client, input.inputName);
          sources.push({ inputName: input.inputName, url: details.inputSettings.url });
        } catch (error) {
          if (!(error instanceof HttpError) || error.status !== 404) throw error;
        }
      }
      return sendJson(res, 200, { sources });
    }

    if (pathname === '/api/obs/source' && method === 'GET') {
      const client = requireObs();
      const inputName = url.searchParams.get('name') || '';
      if (!inputName || inputName.length > 128) throw new HttpError(400, 'Укажите Browser Source.');
      const source = await readOverlaySource(client, inputName);
      return sendJson(res, 200, {
        inputName: source.inputName,
        inputKind: source.inputKind,
        url: source.inputSettings.url,
        width: Number(source.inputSettings.width) || 0,
        height: Number(source.inputSettings.height) || 0,
      });
    }

    if (pathname === '/api/obs/source/apply' && method === 'POST') {
      const client = requireObs();
      const body = await readJson(req);
      const inputName = String(body.inputName || '').trim();
      const overlayUrlValue = String(body.url || '').trim();
      if (!inputName || inputName.length > 128) throw new HttpError(400, 'Укажите Browser Source.');
      if (!isOverlayUrl(overlayUrlValue)) throw new HttpError(400, 'Можно менять только ссылку overlay.html.');
      const inputSettings = { url: overlayUrlValue };
      const hasWidth = body.width !== undefined && body.width !== null;
      const hasHeight = body.height !== undefined && body.height !== null;
      if (hasWidth !== hasHeight) throw new HttpError(400, 'Укажите ширину и высоту Browser Source.');
      if (hasWidth) {
        const width = Number(body.width);
        const height = Number(body.height);
        if (!Number.isInteger(width) || width < 320 || width > 7680 || !Number.isInteger(height) || height < 180 || height > 4320) {
          throw new HttpError(400, 'Размер Browser Source должен быть в диапазоне 320–7680 × 180–4320 px.');
        }
        inputSettings.width = width;
        inputSettings.height = height;
      }
      await readOverlaySource(client, inputName);
      await client.request('SetInputSettings', { inputName, inputSettings, overlay: true });
      rememberOverlayUrl(overlayUrlValue);
      return sendJson(res, 200, {
        ok: true,
        url: overlayUrlValue,
        width: inputSettings.width,
        height: inputSettings.height,
      });
    }

    if (pathname === '/api/control/status' && method === 'POST') {
      const body = await readJson(req);
      const controlId = String(body.controlId || '');
      const state = String(body.state || '');
      authorizeControlRequest(req, res, controlId);
      if (!CONTROL_STATES.has(state)) throw new HttpError(400, 'Некорректный статус Browser Source.');
      const retryMs = Math.max(0, Math.min(120000, Math.round(Number(body.retryMs) || 0)));
      const status = { state, retryMs, updatedAt: Date.now() };
      if (body.fundraiser !== undefined) {
        if (!body.fundraiser || typeof body.fundraiser !== 'object' || Array.isArray(body.fundraiser)) {
          throw new HttpError(400, 'Некорректный статус сбора.');
        }
        const rawCurrent = body.fundraiser.current;
        const rawTarget = body.fundraiser.target;
        const current = Number(rawCurrent);
        const target = Number(rawTarget);
        if (rawCurrent === null || rawCurrent === undefined || rawCurrent === '' || rawTarget === null || rawTarget === undefined || rawTarget === ''
          || !Number.isFinite(current) || current < 0 || current > 1000000000 || !Number.isFinite(target) || target < 1 || target > 1000000000) {
          throw new HttpError(400, 'Некорректные суммы сбора.');
        }
        const fundraiser = { current, target };
        if (body.fundraiser.seed !== undefined) {
          const rawSeed = body.fundraiser.seed;
          const seed = Number(rawSeed);
          if (rawSeed === null || rawSeed === '' || !Number.isFinite(seed) || seed < 0 || seed > 1000000000) {
            throw new HttpError(400, 'Некорректная стартовая сумма сбора.');
          }
          fundraiser.seed = seed;
        }
        if (body.fundraiser.currency !== undefined) {
          if (typeof body.fundraiser.currency !== 'string' || !body.fundraiser.currency.trim() || body.fundraiser.currency.length > 8) {
            throw new HttpError(400, 'Некорректная валюта сбора.');
          }
          fundraiser.currency = body.fundraiser.currency;
        }
        if (body.fundraiser.auto !== undefined) {
          if (typeof body.fundraiser.auto !== 'boolean') throw new HttpError(400, 'Некорректный параметр автоучёта сбора.');
          fundraiser.auto = body.fundraiser.auto;
        }
        status.fundraiser = fundraiser;
      }
      overlayStatuses.set(controlId, status);
      if (state === 'stopped') overlayDonationEvents.delete(controlId);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/control/status' && method === 'GET') {
      const controlId = url.searchParams.get('controlId') || '';
      authorizeControlRequest(req, res, controlId);
      return sendJson(res, 200, { status: overlayStatuses.get(controlId) || null });
    }

    if (pathname === '/api/control/command' && method === 'POST') {
      const body = await readJson(req);
      const controlId = String(body.controlId || '');
      const command = body.command || {};
      authorizeControlRequest(req, res, controlId);
      const validTest = command.type === 'test' && EVENT_KINDS.has(String(command.kind || ''));
      const validAction = ['reconnect', 'clear', 'testSound'].includes(command.type);
      const validFundraiser = ['fundraiser-adjust', 'fundraiser-set', 'fundraiser-reset'].includes(command.type);
      const validTopDonors = ['top-donors-reset', 'top-donors-test'].includes(command.type);
      const validRecentDonations = ['recent-donations-reset', 'recent-donations-test'].includes(command.type);
      if (!validTest && !validAction && !validFundraiser && !validTopDonors && !validRecentDonations) throw new HttpError(400, 'Неизвестная команда для оверлея.');
      const queued = { type: command.type, kind: validTest ? command.kind : '', id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}` };
      if (validFundraiser && command.type !== 'fundraiser-reset') {
        const rawAmount = command.amount;
        const amount = Number(rawAmount);
        const min = command.type === 'fundraiser-set' ? 0 : -1000000000;
        if (rawAmount === null || rawAmount === undefined || rawAmount === '' || !Number.isFinite(amount) || amount < min || amount > 1000000000) {
          throw new HttpError(400, 'Укажите корректную сумму для сбора.');
        }
        queued.amount = amount;
      }
      const queue = overlayCommands.get(controlId) || [];
      queue.push(queued);
      while (queue.length > 20) queue.shift();
      overlayCommands.set(controlId, queue);
      return sendJson(res, 202, { ok: true });
    }

    if (pathname === '/api/control/commands' && method === 'GET') {
      const controlId = url.searchParams.get('controlId') || '';
      authorizeControlRequest(req, res, controlId);
      const commands = overlayCommands.get(controlId) || [];
      overlayCommands.set(controlId, []);
      return sendJson(res, 200, { commands });
    }

    if (pathname === '/api/control/poll' && method === 'GET') {
      const controlId = url.searchParams.get('controlId') || '';
      authorizeControlRequest(req, res, controlId);
      const commands = overlayCommands.get(controlId) || [];
      const events = overlayDonationEvents.get(controlId) || [];
      overlayCommands.set(controlId, []);
      overlayDonationEvents.set(controlId, []);
      return sendJson(res, 200, { commands, events });
    }

    throw new HttpError(404, 'API-маршрут не найден.');
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Метод не поддерживается.');
      const filePath = staticFilePath(url.pathname);
      let stat;
      try { stat = fs.statSync(filePath); } catch (_) { throw new HttpError(404, 'Файл не найден.'); }
      if (!stat.isFile()) throw new HttpError(404, 'Файл не найден.');
      const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(filePath).pipe(res);
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : (error.message || 'Внутренняя ошибка панели.');
      sendJson(res, status, { error: message });
    }
  });

  server.on('close', () => {
    if (obsClient) obsClient.close();
    obsClient = null;
    if (donationProviders && typeof donationProviders.close === 'function') donationProviders.close();
    if (twitchProvider && typeof twitchProvider.close === 'function') twitchProvider.close();
    if (vkLiveProvider && typeof vkLiveProvider.close === 'function') vkLiveProvider.close();
    overlayStatuses.clear();
    overlayCommands.clear();
    overlayDonationEvents.clear();
    recentProviderEvents.length = 0;
    providerDonationIds.clear();
    controlOrigins.clear();
  });

  return {
    server,
    donationProviders,
    twitchProvider,
    vkLiveProvider,
    publishProviderDonation: publishProviderEvent,
    publishProviderEvent,
  };
}

if (require.main === module) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Math.round(Number(process.env.PORT) || DEFAULT_PORT);
  if (!isLoopbackHostHeader(host)) throw new Error('OBS Control Server must bind to a loopback host only.');
  const app = createObsControlServer();
  app.server.listen(port, host, () => {
    console.log(`OBS control panel: http://${host}:${port}/obs-panel.html`);
    console.log('OBS WebSocket password is held in memory only and is never written to disk.');
  });
  const stop = () => app.server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

module.exports = {
  createObsControlServer,
  isControlId,
  normalizeProviderEvent,
  isLoopbackHostHeader,
  isOverlayUrl,
  isWebOrigin,
  overlayOrigin,
  sameOriginRequest,
};
