'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { ObsWebSocketClient } = require('./obs-websocket-client.js');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_PORT = 8765;
const EVENT_KINDS = new Set(['donation', 'subscription', 'giftSubscription', 'follow', 'raid', 'reward', 'other']);
const CONTROL_STATES = new Set(['demo', 'connecting', 'connected', 'reconnecting', 'error', 'unsupported', 'stopped']);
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
  const controlOrigins = new Map();
  const createObsClient = options.createObsClient || ((config) => new ObsWebSocketClient(config));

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

    if (pathname.startsWith('/api/obs/')) {
      if (!isLoopbackHostHeader(req.headers.host) || !sameOriginRequest(req)) {
        throw new HttpError(403, 'OBS можно управлять только из локальной Dock-панели.');
      }
    } else if (!isControlRoute && !sameOriginRequest(req)) {
      throw new HttpError(403, 'Разрешены только запросы с этой панели.');
    }

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, obsConnected: obsStatus.connected, panelVersion: 1 });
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
      });
    }

    if (pathname === '/api/obs/source/apply' && method === 'POST') {
      const client = requireObs();
      const body = await readJson(req);
      const inputName = String(body.inputName || '').trim();
      const overlayUrlValue = String(body.url || '').trim();
      if (!inputName || inputName.length > 128) throw new HttpError(400, 'Укажите Browser Source.');
      if (!isOverlayUrl(overlayUrlValue)) throw new HttpError(400, 'Можно менять только ссылку overlay.html.');
      await readOverlaySource(client, inputName);
      await client.request('SetInputSettings', {
        inputName,
        inputSettings: { url: overlayUrlValue },
        overlay: true,
      });
      rememberOverlayUrl(overlayUrlValue);
      return sendJson(res, 200, { ok: true, url: overlayUrlValue });
    }

    if (pathname === '/api/control/status' && method === 'POST') {
      const body = await readJson(req);
      const controlId = String(body.controlId || '');
      const state = String(body.state || '');
      authorizeControlRequest(req, res, controlId);
      if (!CONTROL_STATES.has(state)) throw new HttpError(400, 'Некорректный статус Browser Source.');
      const retryMs = Math.max(0, Math.min(120000, Math.round(Number(body.retryMs) || 0)));
      overlayStatuses.set(controlId, { state, retryMs, updatedAt: Date.now() });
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
      const validAction = ['reconnect', 'clear'].includes(command.type);
      if (!validTest && !validAction) throw new HttpError(400, 'Неизвестная команда для оверлея.');
      const queue = overlayCommands.get(controlId) || [];
      queue.push({ type: command.type, kind: validTest ? command.kind : '', id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}` });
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
    overlayStatuses.clear();
    overlayCommands.clear();
    controlOrigins.clear();
  });

  return { server };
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
  isLoopbackHostHeader,
  isOverlayUrl,
  isWebOrigin,
  overlayOrigin,
  sameOriginRequest,
};
