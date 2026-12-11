'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const { createObsControlServer, isControlId, isLoopbackHostHeader, isOverlayUrl, overlayOrigin } = require('../scripts/obs-control-server.js');
const { VkLiveProviderManager } = require('../scripts/vklive-provider.js');

class MockObsClient extends EventEmitter {
  constructor() {
    super();
    this.connected = false;
    this.currentUrl = 'https://overlay.example/overlay.html?theme=Neon';
    this.currentWidth = 1920;
    this.currentHeight = 1080;
    this.requests = [];
  }

  async connect() {
    this.connected = true;
    this.emit('state', { connected: true });
  }

  close() {
    this.connected = false;
    this.emit('state', { connected: false, reason: 'disconnected' });
  }

  async request(type, data = {}) {
    this.requests.push({ type, data });
    if (type === 'GetVersion') return { obsVersion: '31.0.0', obsWebSocketVersion: '5.5.0' };
    if (type === 'GetInputList') {
      return {
        inputs: [
          { inputName: 'Alerts', inputKind: 'browser_source' },
          { inputName: 'Browser without overlay', inputKind: 'browser_source' },
          { inputName: 'Microphone', inputKind: 'wasapi_input_capture' },
        ],
      };
    }
    if (type === 'GetInputSettings') {
      if (data.inputName === 'Alerts') return { inputKind: 'browser_source', inputSettings: { url: this.currentUrl, width: this.currentWidth, height: this.currentHeight } };
      if (data.inputName === 'Browser without overlay') return { inputKind: 'browser_source', inputSettings: { url: 'https://example.test/page.html' } };
      return { inputKind: 'wasapi_input_capture', inputSettings: {} };
    }
    if (type === 'SetInputSettings') {
      this.currentUrl = data.inputSettings.url;
      if (Number.isInteger(data.inputSettings.width)) this.currentWidth = data.inputSettings.width;
      if (Number.isInteger(data.inputSettings.height)) this.currentHeight = data.inputSettings.height;
      return {};
    }
    throw new Error(`Unexpected OBS request ${type}`);
  }
}

async function startPanelServer(options = {}) {
  let mockClient;
  const app = createObsControlServer({
    ...options,
    createObsClient: options.createObsClient || (() => (mockClient = new MockObsClient())),
  });
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(0, '127.0.0.1', resolve);
  });
  const address = app.server.address();
  const base = `http://127.0.0.1:${address.port}`;
  return { app, base, get mockClient() { return mockClient; } };
}

async function request(base, pathname, options = {}) {
  const response = await fetch(`${base}${pathname}`, Object.assign({ headers: { Connection: 'close' } }, options));
  let data = {};
  try { data = await response.json(); } catch (_) {}
  return { response, data };
}

function requestWithHost(base, pathname, options = {}) {
  const target = new URL(base);
  return new Promise((resolve, reject) => {
    const outgoing = http.request({
      hostname: target.hostname,
      port: target.port,
      path: pathname,
      method: options.method || 'GET',
      headers: { Connection: 'close', ...(options.headers || {}) },
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let data = {};
        try { data = JSON.parse(text); } catch (_) {}
        resolve({ response: { status: response.statusCode, headers: response.headers }, data });
      });
    });
    outgoing.on('error', reject);
    outgoing.end(options.body);
  });
}

function signedVkWebhook(event, signatureKey) {
  const eventText = JSON.stringify(event);
  const signature = crypto.createHash('sha256').update(eventText + signatureKey).digest('hex');
  return { eventText, signature, body: new URLSearchParams({ event: eventText, signature }).toString() };
}

async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  });
}

test('validates loopback-only panel hosts, overlay URLs, and per-source control IDs', () => {
  assert.equal(isLoopbackHostHeader('localhost:8765'), true);
  assert.equal(isLoopbackHostHeader('127.0.0.1:8765'), true);
  assert.equal(isLoopbackHostHeader('[::1]:8765'), true);
  assert.equal(isLoopbackHostHeader('example.com'), false);
  assert.equal(isOverlayUrl('https://overlay.example/path/overlay.html?theme=Neon'), true);
  assert.equal(isOverlayUrl('https://overlay.example/page.html'), false);
  assert.equal(overlayOrigin('https://overlay.example/path/overlay.html'), 'https://overlay.example');
  assert.equal(isControlId('9ac17c25-ef8a-4be1-9131-4c9234d2f1a8'), true);
  assert.equal(isControlId('short'), false);
});

test('serves the OBS Dock and exposes only overlay Browser Sources from OBS', async (t) => {
  const panel = await startPanelServer();
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  const page = await fetch(`${base}/obs-panel.html`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /MiniChat — панель OBS/);
  assert.equal((await fetch(`${base}/scripts/obs-control-server.js`)).status, 403);
  assert.equal((await fetch(`${base}/.git/config`)).status, 403);

  const connected = await request(base, '/api/obs/connect', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ port: 4455, password: 'only-in-memory' }),
  });
  assert.equal(connected.response.status, 200);
  assert.equal(connected.data.obsVersion, '31.0.0');
  assert.equal(panel.mockClient.connected, true);

  const sources = await request(base, '/api/obs/sources', { headers: { Origin: base, Connection: 'close' } });
  assert.equal(sources.response.status, 200);
  assert.deepEqual(sources.data.sources.map((source) => source.inputName), ['Alerts']);

  const forbiddenFeature = await request(base, '/api/obs/source/create', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({}),
  });
  assert.equal(forbiddenFeature.response.status, 404);
  assert.equal(panel.mockClient.requests.some((item) => item.type === 'CreateInput' || item.type === 'GetCurrentProgramScene'), false);
});

test('bridges overlay status and commands only to the recorded source origin', async (t) => {
  const panel = await startPanelServer();
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  await request(base, '/api/obs/connect', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ port: 4455, password: '' }),
  });
  const source = await request(base, '/api/obs/source?name=Alerts', { headers: { Origin: base, Connection: 'close' } });
  assert.equal(source.response.status, 200);
  assert.equal(source.data.width, 1920);
  assert.equal(source.data.height, 1080);

  const controlId = 'obs-control-987654321';
  const overlayUrl = `https://overlay.example/overlay.html?theme=Neon&controlId=${controlId}&controlUrl=${encodeURIComponent(base)}`;
  const applied = await request(base, '/api/obs/source/apply', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ inputName: 'Alerts', url: overlayUrl, width: 1600, height: 900 }),
  });
  assert.equal(applied.response.status, 200);
  assert.equal(applied.data.url, overlayUrl);
  assert.equal(applied.data.width, 1600);
  assert.equal(applied.data.height, 900);
  assert.equal(panel.mockClient.currentWidth, 1600);
  assert.equal(panel.mockClient.currentHeight, 900);

  const invalidDimensions = await request(base, '/api/obs/source/apply', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ inputName: 'Alerts', url: overlayUrl, width: 200, height: 900 }),
  });
  assert.equal(invalidDimensions.response.status, 400);

  const preflight = await fetch(`${base}/api/control/status`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://overlay.example',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
      'Access-Control-Request-Private-Network': 'true',
      Connection: 'close',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://overlay.example');
  assert.equal(preflight.headers.get('access-control-allow-private-network'), 'true');

  const statusUpdate = await request(base, '/api/control/status', {
    method: 'POST',
    headers: { Origin: 'https://overlay.example', 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, state: 'connected', retryMs: 0, fundraiser: { current: 1250, target: 50000, seed: 0, currency: '₽', auto: true } }),
  });
  assert.equal(statusUpdate.response.status, 200);
  assert.equal(statusUpdate.response.headers.get('access-control-allow-origin'), 'https://overlay.example');

  const panelStatus = await request(base, `/api/control/status?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: base, Connection: 'close' },
  });
  assert.equal(panelStatus.response.status, 200);
  assert.equal(panelStatus.data.status.state, 'connected');
  assert.deepEqual(panelStatus.data.status.fundraiser, { current: 1250, target: 50000, seed: 0, currency: '₽', auto: true });
  assert.ok(panelStatus.data.status.updatedAt > 0);

  const command = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'test', kind: 'donation' } }),
  });
  assert.equal(command.response.status, 202);

  const received = await request(base, `/api/control/commands?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.equal(received.response.status, 200);
  assert.equal(received.data.commands.length, 1);
  assert.equal(received.data.commands[0].kind, 'donation');

  const consumed = await request(base, `/api/control/commands?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.deepEqual(consumed.data.commands, []);

  const soundTest = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'testSound' } }),
  });
  assert.equal(soundTest.response.status, 202);
  const receivedSoundTest = await request(base, `/api/control/commands?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.equal(receivedSoundTest.data.commands[0].type, 'testSound');

  const fundraiserAdjustment = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'fundraiser-adjust', amount: -250 } }),
  });
  assert.equal(fundraiserAdjustment.response.status, 202);
  const receivedFundraiserAdjustment = await request(base, `/api/control/commands?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.equal(receivedFundraiserAdjustment.data.commands[0].type, 'fundraiser-adjust');
  assert.equal(receivedFundraiserAdjustment.data.commands[0].amount, -250);

  const topDonorsTest = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'top-donors-test' } }),
  });
  assert.equal(topDonorsTest.response.status, 202);
  const receivedTopDonorsTest = await request(base, `/api/control/commands?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.equal(receivedTopDonorsTest.data.commands[0].type, 'top-donors-test');
  const topDonorsReset = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'top-donors-reset' } }),
  });
  assert.equal(topDonorsReset.response.status, 202);
  const recentDonationsTest = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'recent-donations-test' } }),
  });
  assert.equal(recentDonationsTest.response.status, 202);
  const recentDonationsReset = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'recent-donations-reset' } }),
  });
  assert.equal(recentDonationsReset.response.status, 202);
  const receivedRecentCommands = await request(base, `/api/control/commands?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.deepEqual(receivedRecentCommands.data.commands.map((command) => command.type), [
    'top-donors-reset', 'recent-donations-test', 'recent-donations-reset',
  ]);

  const invalidFundraiserSet = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'fundraiser-set', amount: -5 } }),
  });
  assert.equal(invalidFundraiserSet.response.status, 400);

  const missingFundraiserAmount = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'fundraiser-adjust', amount: null } }),
  });
  assert.equal(missingFundraiserAmount.response.status, 400);

  const attacker = await request(base, '/api/control/command', {
    method: 'POST',
    headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, command: { type: 'clear' } }),
  });
  assert.equal(attacker.response.status, 403);
});

test('routes provider donations only to active authorised overlays and deduplicates events', async (t) => {
  const panel = await startPanelServer();
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  const connected = await request(base, '/api/obs/connect', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ port: 4455, password: '' }),
  });
  assert.equal(connected.response.status, 200);

  const controlId = 'donation-source-12345';
  const overlayUrl = `https://overlay.example/overlay.html?controlId=${controlId}&controlUrl=${encodeURIComponent(base)}`;
  const applied = await request(base, '/api/obs/source/apply', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ inputName: 'Alerts', url: overlayUrl, width: 1920, height: 1080 }),
  });
  assert.equal(applied.response.status, 200);

  const activeStatus = await request(base, '/api/control/status', {
    method: 'POST',
    headers: { Origin: 'https://overlay.example', 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, state: 'provider-only', retryMs: 0 }),
  });
  assert.equal(activeStatus.response.status, 200, 'a source explicitly running without MiniChat must be eligible for direct events');

  const donation = { provider: 'donatepay', id: 'pay-1', kind: 'donation', name: 'Саша', amount: 125.5, currency: 'RUB', message: 'На микрофон', createdAt: '2026-11-30T12:15:00.000Z' };
  assert.equal(app.publishProviderDonation(donation), true);
  assert.equal(app.publishProviderDonation(donation), false);

  const eventFeed = await request(base, '/api/donations/status', {
    headers: { Origin: base, Connection: 'close' },
  });
  assert.equal(eventFeed.response.status, 200);
  assert.equal(eventFeed.data.recentEvents.length, 1);
  assert.equal(eventFeed.data.recentEvents[0].id, 'donatepay:pay-1');
  assert.equal(eventFeed.data.recentEvents[0].amount, 125.5);
  assert.equal(eventFeed.data.recentEvents[0].message, 'На микрофон');
  assert.ok(eventFeed.data.recentEvents[0].receivedAt > 0);

  const rejectedEventFeed = await request(base, '/api/donations/status', {
    headers: { Origin: 'https://attacker.example', Connection: 'close' },
  });
  assert.equal(rejectedEventFeed.response.status, 403);

  const attackerPoll = await request(base, `/api/control/poll?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://attacker.example', Connection: 'close' },
  });
  assert.equal(attackerPoll.response.status, 403);

  const poll = await request(base, `/api/control/poll?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.equal(poll.response.status, 200);
  assert.deepEqual(poll.data.events, [{
    provider: 'donatepay', id: 'donatepay:pay-1', kind: 'donation', name: 'Саша', amount: 125.5, currency: 'RUB', message: 'На микрофон', createdAt: '2026-11-30T12:15:00.000Z',
  }]);

  const donationAlertsTest = {
    provider: 'donationalerts', id: 'da-test-702', kind: 'donation', name: 'Лена', amount: 330.75, currency: 'RUB', message: 'Тестовый донат',
  };
  assert.equal(app.publishProviderDonation(donationAlertsTest), true);
  assert.equal(app.publishProviderDonation(donationAlertsTest), false, 'a repeated DonationAlerts ID must be suppressed');
  const donationAlertsPoll = await request(base, `/api/control/poll?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.deepEqual(donationAlertsPoll.data.events, [{
    provider: 'donationalerts', id: 'donationalerts:da-test-702', kind: 'donation',
    name: 'Лена', amount: 330.75, currency: 'RUB', message: 'Тестовый донат',
  }]);
  assert.equal(app.publishProviderDonation(donationAlertsTest), false, 'a replay after polling must not re-enter the event queue');
  const replayPoll = await request(base, `/api/control/poll?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.deepEqual(replayPoll.data.events, []);

  const twitchEvent = { provider: 'twitch', id: 'twitch:follow-123', kind: 'follow', name: 'TwitchFan', message: '', sourceType: 'Twitch', createdAt: '2026-12-01T12:00:00Z' };
  assert.equal(app.publishProviderEvent(twitchEvent), true);
  assert.equal(app.publishProviderEvent(twitchEvent), false, 'a repeated Twitch EventSub ID must be suppressed');
  const twitchPoll = await request(base, `/api/control/poll?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.deepEqual(twitchPoll.data.events, [{
    provider: 'twitch', id: 'twitch:follow-123', kind: 'follow', name: 'TwitchFan', message: '',
    recipient: '', customLabel: '', sourceType: 'Twitch', createdAt: '2026-12-01T12:00:00Z',
  }]);

  const vkReward = { provider: 'vklive', id: 'vklive:points-123', kind: 'reward', name: 'Участник VK', message: 'Привет', customLabel: 'Написать в чат', sourceType: 'VK Video Live' };
  assert.equal(app.publishProviderEvent(vkReward), true);
  assert.equal(app.publishProviderEvent(vkReward), false, 'a repeated VK event ID must be suppressed');
  assert.equal(app.publishProviderEvent({ provider: 'vklive', id: 'money-1', kind: 'donation', name: 'Участник', amount: 500, currency: 'RUB' }), false, 'VK channel-point rewards must not be treated as cash donations');
  const vkPoll = await request(base, `/api/control/poll?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.deepEqual(vkPoll.data.events, [{
    provider: 'vklive', id: 'vklive:points-123', kind: 'reward', name: 'Участник VK', message: 'Привет',
    recipient: '', customLabel: 'Написать в чат', sourceType: 'VK Video Live',
  }]);

  const demoStatus = await request(base, '/api/control/status', {
    method: 'POST',
    headers: { Origin: 'https://overlay.example', 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ controlId, state: 'demo', retryMs: 0 }),
  });
  assert.equal(demoStatus.response.status, 200);
  assert.equal(app.publishProviderDonation({ ...donation, id: 'pay-2' }), true);
  const demoPoll = await request(base, `/api/control/poll?controlId=${encodeURIComponent(controlId)}`, {
    headers: { Origin: 'https://overlay.example', Connection: 'close' },
  });
  assert.deepEqual(demoPoll.data.events, []);
});

test('keeps only the 30 newest accepted provider events in the local diagnostics feed', async (t) => {
  const panel = await startPanelServer();
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  for (let index = 1; index <= 35; index += 1) {
    assert.equal(app.publishProviderEvent({
      provider: 'twitch', id: `event-${index}`, kind: 'follow', name: `Viewer ${index}`,
    }), true);
  }

  const feed = await request(base, '/api/donations/status', {
    headers: { Origin: base, Connection: 'close' },
  });
  assert.equal(feed.response.status, 200);
  assert.equal(feed.data.recentEvents.length, 30);
  assert.equal(feed.data.recentEvents[0].id, 'twitch:event-35');
  assert.equal(feed.data.recentEvents.at(-1).id, 'twitch:event-6');
  assert.ok(feed.data.recentEvents.every((event) => Number.isFinite(event.receivedAt) && event.provider === 'twitch'));
});

test('local VK Video Live routes protect OAuth setup, expose no secrets, and complete the callback', async (t) => {
  const vkLiveProvider = {
    status: { provider: 'vklive', label: 'VK Video Live', state: 'disconnected', connected: false, detail: '', updatedAt: 1 },
    lastBegin: null,
    lastCallback: null,
    getStatus() { return { ...this.status }; },
    beginOAuth(clientId, clientSecret, redirectUri) {
      this.lastBegin = { clientId, clientSecret, redirectUri };
      this.status = { ...this.status, state: 'connecting', detail: 'Ожидает OAuth.' };
      return { authorizationUrl: 'https://auth.live.vkvideo.ru/app/oauth2/authorize?state=server-test', redirectUri };
    },
    async completeOAuth(params) {
      this.lastCallback = params;
      this.status = { ...this.status, state: 'connecting', detail: 'Проверяем PubSub.' };
      return this.getStatus();
    },
    disconnect() {
      this.status = { ...this.status, state: 'disconnected', connected: false, detail: '' };
      return this.getStatus();
    },
    close() {},
  };
  const panel = await startPanelServer({ vkLiveProvider });
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  const rejected = await request(base, '/api/providers/vklive/authorize', {
    method: 'POST',
    headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ clientId: 'id', clientSecret: 'secret' }),
  });
  assert.equal(rejected.response.status, 403);
  assert.equal(vkLiveProvider.lastBegin, null);

  const started = await request(base, '/api/providers/vklive/authorize', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ clientId: 'vk-client', clientSecret: 'secret-value' }),
  });
  assert.equal(started.response.status, 200);
  assert.equal(started.data.authorizationUrl, 'https://auth.live.vkvideo.ru/app/oauth2/authorize?state=server-test');
  assert.equal(started.data.redirectUri, `${base}/api/providers/vklive/callback`);
  assert.deepEqual(vkLiveProvider.lastBegin, {
    clientId: 'vk-client', clientSecret: 'secret-value', redirectUri: `${base}/api/providers/vklive/callback`,
  });

  const status = await request(base, '/api/donations/status');
  assert.equal(status.response.status, 200);
  assert.equal(status.data.providers.vklive.state, 'connecting');
  assert.equal(JSON.stringify(status.data).includes('secret-value'), false);

  const callbackResponse = await fetch(`${base}/api/providers/vklive/callback?code=auth-code&state=callback-state`, {
    headers: { Origin: 'https://auth.live.vkvideo.ru', Connection: 'close' },
  });
  assert.equal(callbackResponse.status, 200);
  assert.match(await callbackResponse.text(), /VK Video Live подключён/);
  assert.deepEqual(vkLiveProvider.lastCallback, { code: 'auth-code', state: 'callback-state', error: '' });

  const disconnected = await request(base, '/api/providers/vklive/disconnect', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({}),
  });
  assert.equal(disconnected.response.status, 200);
  assert.equal(disconnected.data.status.state, 'disconnected');
  assert.equal(app.vkLiveProvider, vkLiveProvider);
});

test('VK WebHook accepts only signed, linked form events through its public receiver route', async (t) => {
  const provider = new VkLiveProviderManager();
  provider.linkedOwnerIds.add('123');
  const panel = await startPanelServer({ vkLiveProvider: provider });
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  const signatureKey = 'webhook-test-signature-key';
  const configured = await request(base, '/api/providers/vklive/webhook/configure', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ signatureKey }),
  });
  assert.equal(configured.response.status, 200);
  assert.equal(configured.data.status.webhookConfigured, true);
  assert.equal(JSON.stringify(configured.data).includes(signatureKey), false);

  const event = {
    id: 'webhook-123', user_id: 123, time: 1786114300,
    type: 'channel_follow_create', data: { follow: { follower: { nick: 'VK follower' } } },
  };
  const signed = signedVkWebhook(event, signatureKey);
  const post = (body) => requestWithHost(base, '/api/providers/vklive/webhook', {
    method: 'POST',
    headers: { Host: 'public-hook.example', 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const received = await post(signed.body);
  assert.equal(received.response.status, 200);
  assert.deepEqual(received.data, { id: 'webhook-123', status: 'ok' });
  const replay = await post(signed.body);
  assert.deepEqual(replay.data, { id: 'webhook-123', status: 'already_processed' });

  const invalidSignature = await post(new URLSearchParams({ event: signed.eventText, signature: 'f'.repeat(64) }).toString());
  assert.deepEqual(invalidSignature.data, { id: 'webhook-123', status: 'invalid_signature' });
  const unlinked = signedVkWebhook({ ...event, id: 'webhook-unlinked', user_id: 999 }, signatureKey);
  assert.deepEqual((await post(unlinked.body)).data, { id: 'webhook-unlinked', status: 'not_linked' });
  const malformedContentType = await requestWithHost(base, '/api/providers/vklive/webhook', {
    method: 'POST',
    headers: { Host: 'public-hook.example', 'Content-Type': 'text/plain' },
    body: signed.body,
  });
  assert.equal(malformedContentType.response.status, 200);
  assert.deepEqual(malformedContentType.data, { id: '', status: 'unprocessable' });

  const protectedRoute = await requestWithHost(base, '/api/providers/vklive/disconnect', {
    method: 'POST',
    headers: { Host: 'public-hook.example', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(protectedRoute.response.status, 403, 'the public Host/origin exception applies only to the HMAC-protected WebHook receiver');
  assert.equal(provider.getStatus().webhookConfigured, true);
});

test('OBS endpoints reject non-panel origins and disconnect cleanly', async (t) => {
  const panel = await startPanelServer();
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  const rejected = await request(base, '/api/obs/connect', {
    method: 'POST',
    headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ port: 4455, password: '' }),
  });
  assert.equal(rejected.response.status, 403);
  assert.equal(panel.mockClient, undefined);

  const connected = await request(base, '/api/obs/connect', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ port: 4455, password: '' }),
  });
  assert.equal(connected.response.status, 200);
  const disconnected = await request(base, '/api/obs/disconnect', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({}),
  });
  assert.equal(disconnected.data.state, 'disconnected');
  assert.equal(panel.mockClient.connected, false);
});

test('local Twitch routes expose status, start OAuth, accept only same-origin setup, and disconnect', async (t) => {
  const twitchProvider = {
    status: { provider: 'twitch', label: 'Twitch', state: 'disconnected', connected: false, detail: '', updatedAt: 1 },
    lastBegin: null,
    lastCallback: null,
    getStatus() { return { ...this.status }; },
    beginOAuth(clientId, clientSecret, channelLogin, redirectUri) {
      this.lastBegin = { clientId, clientSecret, channelLogin, redirectUri };
      this.status = { ...this.status, state: 'connecting', detail: 'Ожидает подтверждения в браузере.' };
      return { authorizationUrl: 'https://id.twitch.tv/oauth2/authorize?state=server-test', redirectUri };
    },
    async completeOAuth(params) {
      this.lastCallback = params;
      this.status = { ...this.status, state: 'connecting', detail: 'Проверяем EventSub.' };
      return this.getStatus();
    },
    disconnect() {
      this.status = { ...this.status, state: 'disconnected', connected: false, detail: '' };
      return this.getStatus();
    },
    close() {},
  };
  const panel = await startPanelServer({ twitchProvider });
  const { app, base } = panel;
  t.after(() => closeServer(app.server));

  const rejected = await request(base, '/api/providers/twitch/authorize', {
    method: 'POST',
    headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ clientId: 'id', clientSecret: 'secret', channelLogin: 'streamer' }),
  });
  assert.equal(rejected.response.status, 403);
  assert.equal(twitchProvider.lastBegin, null);

  const started = await request(base, '/api/providers/twitch/authorize', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({ clientId: 'client-123', clientSecret: 'secret-value', channelLogin: 'streamer' }),
  });
  assert.equal(started.response.status, 200);
  assert.equal(started.data.authorizationUrl, 'https://id.twitch.tv/oauth2/authorize?state=server-test');
  assert.equal(started.data.redirectUri, `${base}/api/providers/twitch/callback`);
  assert.deepEqual(twitchProvider.lastBegin, {
    clientId: 'client-123', clientSecret: 'secret-value', channelLogin: 'streamer',
    redirectUri: `${base}/api/providers/twitch/callback`,
  });

  const status = await request(base, '/api/donations/status');
  assert.equal(status.response.status, 200);
  assert.equal(status.data.providers.twitch.state, 'connecting');
  assert.equal(JSON.stringify(status.data).includes('secret-value'), false);

  const callbackResponse = await fetch(`${base}/api/providers/twitch/callback?code=auth-code&state=callback-state`, {
    headers: { Connection: 'close' },
  });
  assert.equal(callbackResponse.status, 200);
  assert.match(await callbackResponse.text(), /Авторизация Twitch завершена/);
  assert.deepEqual(twitchProvider.lastCallback, { code: 'auth-code', state: 'callback-state', error: '' });

  const disconnected = await request(base, '/api/providers/twitch/disconnect', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json', Connection: 'close' },
    body: JSON.stringify({}),
  });
  assert.equal(disconnected.response.status, 200);
  assert.equal(disconnected.data.status.state, 'disconnected');
  assert.ok(app.twitchProvider === twitchProvider);
});
