const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../assets/engine.js');

const catalog = [
  { id: 'Neon', accentColor: '#FF3EF0', backgroundColor: '#080C1E', backgroundOpacity: 55 },
  { id: 'Arcade', accentColor: '#FFD700', backgroundColor: '#080418', backgroundOpacity: 62 },
];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('normalizes direct Donation and keeps the amount, currency and message', () => {
  const event = Engine.normalizeEvent({
    Type: 'Donation',
    GUID: 'don-1',
    UserName: 'Алиса',
    Amount: '1 234,50',
    Currency: 'RUB',
    Message: 'На свет и хорошие идеи',
  });

  assert.equal(event.kind, 'donation');
  assert.equal(event.name, 'Алиса');
  assert.equal(event.amount, 1234.5);
  assert.equal(event.currency, '₽');
  assert.equal(event.message, 'На свет и хорошие идеи');
  assert.equal(event.id, 'don-1');
});

test('normalizes Live subtypes from common Minichat envelope shapes', () => {
  const cases = [
    [{ Type: 'Live', EventType: 'Subscription', UserName: 'Иван' }, 'subscription'],
    [{ Type: 'Live', Data: { Type: 'GiftSubscription', UserName: 'Мария', GiftCount: 2 } }, 'giftSubscription'],
    [{ Type: 'Live', Event: { Type: 'Follow', UserName: 'Лена' } }, 'follow'],
    [{ Type: 'Live', LiveType: 'Raid', UserName: 'Pixel', ViewerCount: 42 }, 'raid'],
    [{ Type: 'Live', LiveEvent: { Type: 'Follow', UserName: 'Саша' } }, 'follow'],
    [{ Type: 'Live', Data: { Type: 'Reward', UserName: 'Рома', RewardName: 'Выбор игры' } }, 'reward'],
    [{ Type: 'Live', EventType: 'CommunityMoment', UserName: 'Гость' }, 'other'],
  ];
  for (const [payload, kind] of cases) {
    assert.equal(Engine.normalizeEvent(payload).kind, kind);
  }
});

test('ignores chat Message frames but accepts an event wrapper carrying an event type', () => {
  assert.equal(Engine.normalizeEvent({ Type: 'Message', UserName: 'viewer', Text: 'hello chat' }), null);
  assert.equal(Engine.normalizeEvent({ Type: 'Message', EventType: 'Follow', UserName: 'viewer' }).kind, 'follow');
});

test('parses JSON batches and nested payloads', () => {
  const parsed = Engine.parseFrame(JSON.stringify({
    Events: [
      { Type: 'Live', EventType: 'Follow', UserName: 'A' },
      { Type: 'Live', EventType: 'Raid', UserName: 'B' },
    ],
  }));
  assert.equal(parsed.length, 2);
  assert.equal(Engine.normalizeEvent(parsed[0]).kind, 'follow');
  assert.equal(Engine.normalizeEvent(parsed[1]).kind, 'raid');
  assert.deepEqual(Engine.parseFrame('{not-json'), []);
});

test('reads and clamps query-string settings, theme, type colors and event-specific duration', () => {
  const config = Engine.readConfig(
    '?theme=Arcade&demo=1&min=-10&duration=100&durationRaid=9&colorRaid=%23FF8855&types=donation,raid&sound=0&confetti=0&ws=javascript%3Aalert(1)',
    catalog,
  );
  assert.equal(config.themeId, 'Arcade');
  assert.equal(config.demo, true);
  assert.equal(config.minAmount, 0);
  assert.equal(config.durationMs, 30000);
  assert.equal(config.typeDurations.raid, 9000);
  assert.equal(config.typeColors.raid, '#FF8855');
  assert.equal(config.enabledTypes.has('donation'), true);
  assert.equal(config.enabledTypes.has('follow'), false);
  assert.equal(config.enabledTypes.has('other'), false);
  assert.equal(Engine.normalizeKind('Other'), 'other');
  assert.equal(Engine.readConfig('?types=other', catalog).enabledTypes.has('other'), true);
  assert.equal(config.sound, false);
  assert.equal(config.confetti, false);
  assert.equal(config.wsUrl, Engine.DEFAULT_WS);
  assert.equal(Engine.readConfig('', catalog).status, true);
  assert.equal(Engine.readConfig('?status=0', catalog).status, false);
});

test('alert queue filters by minimum amount and enabled types, then serializes alerts', async () => {
  const shown = [];
  const hidden = [];
  const queue = new Engine.AlertQueue({
    config: {
      enabledTypes: new Set(['donation', 'follow']),
      minAmount: 100,
      durationMs: 20,
      exitMs: 0,
      maxQueue: 3,
      theme: catalog[0],
      typeDurations: {},
    },
    onShow: (event) => shown.push(event),
    onHide: (event) => hidden.push(event),
  });

  assert.equal(queue.enqueue({ Type: 'Donation', UserName: 'Low', Amount: 50 }), false);
  assert.equal(queue.enqueue({ Type: 'Raid', UserName: 'Muted' }), false);
  assert.equal(queue.enqueue({ Type: 'Donation', GUID: 'd-2', UserName: 'A', Amount: 125 }), true);
  assert.equal(queue.enqueue({ Type: 'Live', EventType: 'Follow', UserName: 'B' }), true);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].name, 'A');

  await delay(26);
  assert.equal(shown.length, 2);
  assert.equal(shown[1].kind, 'follow');
  await delay(25);
  assert.equal(hidden.length, 2);
  queue.destroy();
});

test('deduplicates replayed IDs after reconnect and bounds the waiting queue', () => {
  const shown = [];
  const queue = new Engine.AlertQueue({
    config: { enabledTypes: new Set(Engine.TYPE_ORDER), durationMs: 5000, exitMs: 0, maxQueue: 2, theme: catalog[0] },
    onShow: (event) => shown.push(event),
  });
  assert.equal(queue.enqueue({ Type: 'Donation', GUID: 'same', UserName: 'A', Amount: 1 }), true);
  assert.equal(queue.enqueue({ Type: 'Donation', GUID: 'same', UserName: 'A', Amount: 1 }), false);
  queue.enqueue({ Type: 'Live', EventType: 'Follow', UserName: 'B' });
  queue.enqueue({ Type: 'Live', EventType: 'Raid', UserName: 'C' });
  queue.enqueue({ Type: 'Live', EventType: 'Reward', UserName: 'D' });
  assert.equal(queue.pending.length, 2);
  assert.deepEqual(queue.pending.map((event) => event.kind), ['raid', 'reward']);
  assert.equal(shown.length, 1);
  queue.destroy();
});

test('reconnecting WebSocket delivers MessageEvent.data and backs off after close', () => {
  class FakeSocket {
    static instances = [];
    constructor(url) { this.url = url; FakeSocket.instances.push(this); }
    close() { if (this.onclose) this.onclose(); }
  }
  FakeSocket.instances = [];
  const timers = [];
  const states = [];
  const received = [];
  const client = new Engine.ReconnectingSocket({
    url: 'ws://localhost:4848/Chat',
    WebSocketImpl: FakeSocket,
    minDelay: 100,
    maxDelay: 1000,
    random: () => 0.5,
    setTimeout: (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
    clearTimeout: (timer) => { timer.cleared = true; },
    onData: (event) => received.push(event),
    onState: (state) => states.push(state),
  });

  client.start();
  assert.equal(FakeSocket.instances.length, 1);
  FakeSocket.instances[0].onmessage({ data: JSON.stringify({ Type: 'Live', EventType: 'Follow', UserName: 'M' }) });
  assert.equal(received[0].EventType, 'Follow');
  FakeSocket.instances[0].onclose();
  assert.equal(timers[0].ms, 100);
  assert.equal(states.includes('reconnecting'), true);
  client.stop();
  assert.equal(timers[0].cleared, true);
});

test('short-lived WebSocket opens do not reset the retry backoff', () => {
  class FakeSocket {
    static instances = [];
    constructor() { FakeSocket.instances.push(this); }
    close() { if (this.onclose) this.onclose(); }
  }
  FakeSocket.instances = [];
  const timers = [];
  const client = new Engine.ReconnectingSocket({
    url: 'ws://localhost:4848/Chat',
    WebSocketImpl: FakeSocket,
    minDelay: 100,
    maxDelay: 1000,
    random: () => 0.5,
    setTimeout: (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
    clearTimeout: (timer) => { timer.cleared = true; },
  });

  client.start();
  FakeSocket.instances[0].onclose();
  assert.equal(timers[0].ms, 100);
  timers[0].fn();
  FakeSocket.instances[1].onopen();
  FakeSocket.instances[1].onclose();
  assert.equal(timers[1].ms, 200);
  client.stop();
});

test('accepts only ws/wss endpoints and normalizes URL defaults', () => {
  assert.equal(Engine.validSocketUrl('https://example.com'), Engine.DEFAULT_WS);
  assert.equal(Engine.validSocketUrl('ws://127.0.0.1:4848/Chat'), 'ws://127.0.0.1:4848/Chat');
  assert.equal(Engine.validSocketUrl('wss://chat.example/Chat'), 'wss://chat.example/Chat');
});

test('accepts only loopback control-bridge URLs and validates the source ID', () => {
  const id = '9ac17c25-ef8a-4be1-9131-4c9234d2f1a8';
  const config = Engine.readConfig(`?controlId=${id}&controlUrl=${encodeURIComponent('http://localhost:8765/')}`, catalog);
  assert.equal(config.controlId, id);
  assert.equal(config.controlUrl, 'http://localhost:8765');
  assert.equal(Engine.readConfig('?controlUrl=https%3A%2F%2Fevil.example', catalog).controlUrl, '');
  assert.equal(Engine.readConfig('?controlUrl=javascript%3Aalert(1)', catalog).controlUrl, '');
  assert.equal(Engine.readConfig('?controlId=short', catalog).controlId, '');
});

test('manual reconnect replaces a live WebSocket and clears a scheduled retry', () => {
  class FakeSocket {
    static instances = [];
    constructor(url) { this.url = url; this.closed = false; FakeSocket.instances.push(this); }
    close() { this.closed = true; if (this.onclose) this.onclose(); }
  }
  FakeSocket.instances = [];
  const timers = [];
  const states = [];
  const client = new Engine.ReconnectingSocket({
    url: 'ws://localhost:4848/Chat',
    WebSocketImpl: FakeSocket,
    setTimeout: (fn, ms) => { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
    clearTimeout: (timer) => { timer.cleared = true; },
    onState: (state) => states.push(state),
  });

  client.start();
  const first = FakeSocket.instances[0];
  first.onopen();
  client.reconnect();
  assert.equal(first.closed, true);
  assert.equal(FakeSocket.instances.length, 2);
  assert.equal(states.at(-1), 'connecting');
  FakeSocket.instances[1].onclose();
  assert.equal(timers.length, 1);
  client.reconnect();
  assert.equal(timers[0].cleared, true);
  assert.equal(FakeSocket.instances.length, 3);
  client.stop();
});
