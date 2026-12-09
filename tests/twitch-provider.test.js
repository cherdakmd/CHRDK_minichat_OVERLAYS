'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  EVENT_SUBSCRIPTIONS,
  TWITCH_SCOPES,
  TwitchProviderManager,
  isLoopbackCallback,
  isTwitchEventSubReconnectUrl,
  normalizeTwitchNotification,
} = require('../scripts/twitch-provider.js');

function makeResponse(value, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: { cancel: async () => {} },
    json: async () => value,
  };
}

class MockWebSocket {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.listeners = new Map();
    MockWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.emit('open', {});
      this.emit('message', {
        data: JSON.stringify({
          metadata: { message_type: 'session_welcome', message_id: 'welcome-1' },
          payload: { session: { id: 'eventsub-session', keepalive_timeout_seconds: 30 } },
        }),
      });
    });
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }

  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  send() {}
  emit(type, event) { for (const handler of this.listeners.get(type) || []) handler(event); }
  close() { this.readyState = 3; }
}
MockWebSocket.instances = [];


test('Twitch callback URL accepts only the Dock loopback OAuth route', () => {
  for (const callback of [
    'http://127.0.0.1:8765/api/providers/twitch/callback',
    'http://localhost:8765/api/providers/twitch/callback',
    'http://[::1]:8765/api/providers/twitch/callback',
  ]) assert.equal(isLoopbackCallback(callback), true, callback);
  for (const callback of [
    'https://localhost:8765/api/providers/twitch/callback',
    'http://localhost/api/providers/twitch/callback',
    'http://127.0.0.1:8765/api/donations/twitch/callback',
    'http://example.com:8765/api/providers/twitch/callback',
    'http://user:pass@localhost:8765/api/providers/twitch/callback',
    'http://localhost:8765/api/providers/twitch/callback?x=1',
  ]) assert.equal(isLoopbackCallback(callback), false, callback);
});


test('accepts Twitch EventSub reconnect URLs only on the official websocket origin', () => {
  assert.equal(isTwitchEventSubReconnectUrl('wss://eventsub.wss.twitch.tv/ws?session_id=abc'), true);
  assert.equal(isTwitchEventSubReconnectUrl('wss://edge.eventsub.wss.twitch.tv/ws?session_id=abc'), true);
  for (const value of [
    'ws://eventsub.wss.twitch.tv/ws?session_id=abc',
    'wss://attacker.example/ws?session_id=abc',
    'wss://eventsub.wss.twitch.tv:8443/ws?session_id=abc',
    'wss://eventsub.wss.twitch.tv/not-ws?session_id=abc',
    'wss://user@eventsub.wss.twitch.tv/ws?session_id=abc',
    'wss://eventsub.wss.twitch.tv/ws',
  ]) assert.equal(isTwitchEventSubReconnectUrl(value), false, value);
});


test('normalizes supported Twitch EventSub notifications into overlay event kinds', () => {
  const cases = [
    ['channel.follow', { user_name: 'NewFollower', followed_at: '2026-12-01T12:00:00Z' }, 'follow', 'NewFollower'],
    ['channel.subscribe', { user_name: 'NewSub', tier: '1000', is_gift: false }, 'subscription', 'NewSub'],
    ['channel.subscription.gift', { user_name: 'Gifter', total: 3, tier: '1000', is_anonymous: false }, 'giftSubscription', 'Gifter'],
    ['channel.raid', { from_broadcaster_user_name: 'Raider', viewers: 42 }, 'raid', 'Raider'],
    ['channel.channel_points_custom_reward_redemption.add', { user_name: 'Redeemer', user_input: 'Hello', reward: { title: 'VIP' } }, 'reward', 'Redeemer'],
  ];

  for (const [type, event, kind, name] of cases) {
    const normalized = normalizeTwitchNotification({
      metadata: { message_type: 'notification', message_id: `message-${kind}` },
      payload: { subscription: { type }, event },
    });
    assert.equal(normalized.provider, 'twitch');
    assert.equal(normalized.kind, kind);
    assert.equal(normalized.name, name);
    assert.equal(normalized.id, `twitch:message-${kind}`);
  }
  const reward = normalizeTwitchNotification({
    metadata: { message_type: 'notification', message_id: 'reward-1' },
    payload: { subscription: { type: 'channel.channel_points_custom_reward_redemption.add' }, event: { user_name: 'User', user_input: 'hello', reward: { title: 'VIP' } } },
  });
  assert.equal(reward.message, 'hello');
  assert.equal(reward.customLabel, 'VIP');
  assert.equal(normalizeTwitchNotification({ metadata: { message_type: 'notification' }, payload: { subscription: { type: 'channel.update' }, event: {} } }), null);
  assert.equal(normalizeTwitchNotification({ metadata: { message_type: 'notification' }, payload: { subscription: { type: 'channel.follow' }, event: {} } }), null);
});


test('Twitch OAuth requests only the required account scopes', () => {
  assert.deepEqual(TWITCH_SCOPES, [
    'moderator:read:followers',
    'channel:read:subscriptions',
    'channel:read:redemptions',
  ]);
});


test('rejects Twitch OAuth when required scopes are missing or the authorized account is not the channel owner', async (t) => {
  MockWebSocket.instances = [];
  const makeFetch = (scopes, broadcasterId = '12345') => async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/oauth2/token') return makeResponse({ access_token: 'access-secret', refresh_token: 'refresh-secret', expires_in: 3600 });
    if (parsed.pathname === '/oauth2/validate') return makeResponse({ client_id: 'client-123', user_id: '12345', scopes });
    if (parsed.pathname === '/helix/users') return makeResponse({ data: [{ id: broadcasterId, login: 'streamer' }] });
    if (parsed.pathname === '/helix/eventsub/subscriptions') return makeResponse({ data: [{ status: 'enabled' }] });
    throw new Error(`Unexpected URL ${url}`);
  };
  const authorize = async (manager) => {
    const started = manager.beginOAuth('client-123', 'client-secret', 'streamer', 'http://127.0.0.1:8765/api/providers/twitch/callback');
    return manager.completeOAuth({ code: 'auth-code', state: new URL(started.authorizationUrl).searchParams.get('state') });
  };

  const missingScopeManager = new TwitchProviderManager({ fetch: makeFetch(TWITCH_SCOPES.slice(1)), WebSocketImpl: MockWebSocket });
  t.after(() => missingScopeManager.close());
  await assert.rejects(authorize(missingScopeManager), /не выданы разрешения Twitch/i);
  assert.equal(missingScopeManager.getStatus().state, 'error');
  assert.equal(MockWebSocket.instances.length, 0, 'EventSub must not start without all required scopes');

  const wrongOwnerManager = new TwitchProviderManager({ fetch: makeFetch(TWITCH_SCOPES, '99999'), WebSocketImpl: MockWebSocket });
  t.after(() => wrongOwnerManager.close());
  await assert.rejects(authorize(wrongOwnerManager), /должен совпадать с логином канала/i);
  assert.equal(wrongOwnerManager.getStatus().state, 'error');
  assert.equal(MockWebSocket.instances.length, 0);
});


test('Twitch OAuth uses state validation, checks channel ownership, and subscribes EventSub over WebSocket', async (t) => {
  MockWebSocket.instances = [];
  const calls = [];
  const events = [];
  const fakeFetch = async (url, options = {}) => {
    const parsed = new URL(url);
    calls.push({ url: parsed, options });
    if (parsed.pathname === '/oauth2/token') return makeResponse({ access_token: 'access-secret', refresh_token: 'refresh-secret', expires_in: 3600 });
    if (parsed.pathname === '/oauth2/validate') return makeResponse({ client_id: 'client-123', user_id: '12345', scopes: [...TWITCH_SCOPES] });
    if (parsed.pathname === '/helix/users') return makeResponse({ data: [{ id: '12345', login: 'streamer' }] });
    if (parsed.pathname === '/helix/eventsub/subscriptions') return makeResponse({ data: [{ status: 'enabled' }] });
    throw new Error(`Unexpected URL ${url}`);
  };
  const manager = new TwitchProviderManager({ fetch: fakeFetch, WebSocketImpl: MockWebSocket, onEvent: (event) => events.push(event) });
  t.after(() => manager.close());

  const started = manager.beginOAuth('client-123', 'client-secret', 'Streamer', 'http://127.0.0.1:8765/api/providers/twitch/callback');
  const authorize = new URL(started.authorizationUrl);
  assert.equal(authorize.origin, 'https://id.twitch.tv');
  assert.equal(authorize.pathname, '/oauth2/authorize');
  assert.equal(authorize.searchParams.get('client_id'), 'client-123');
  assert.equal(authorize.searchParams.get('redirect_uri'), started.redirectUri);
  assert.equal(authorize.searchParams.get('response_type'), 'code');
  assert.equal(authorize.searchParams.get('force_verify'), 'true');
  assert.deepEqual(authorize.searchParams.get('scope').split(' '), [...TWITCH_SCOPES]);
  await assert.rejects(manager.completeOAuth({ code: 'auth-code', state: 'not-the-state' }), /не прошло проверку/i);
  assert.equal(calls.length, 0);

  await manager.completeOAuth({ code: 'auth-code', state: authorize.searchParams.get('state') });
  for (let attempt = 0; attempt < 30 && manager.getStatus().state !== 'connected'; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(manager.getStatus().state, 'connected');
  assert.match(manager.getStatus().detail, /5 типов событий/);
  assert.equal(JSON.stringify(manager.getStatus()).includes('access-secret'), false);
  assert.equal(calls.filter((call) => call.url.pathname === '/helix/eventsub/subscriptions').length, EVENT_SUBSCRIPTIONS.length);
  const followRequest = calls.find((call) => call.url.pathname === '/helix/eventsub/subscriptions' && JSON.parse(call.options.body).type === 'channel.follow');
  assert.deepEqual(JSON.parse(followRequest.options.body).condition, { broadcaster_user_id: '12345', moderator_user_id: '12345' });

  MockWebSocket.instances[0].emit('message', {
    data: JSON.stringify({
      metadata: { message_type: 'notification', message_id: 'follow-message' },
      payload: { subscription: { type: 'channel.follow' }, event: { user_name: 'Follower', followed_at: '2026-12-01T12:00:00Z' } },
    }),
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'follow');
  assert.equal(events[0].provider, 'twitch');

  MockWebSocket.instances[0].emit('close', {});
  for (let attempt = 0; attempt < 350 && MockWebSocket.instances.length < 2; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(MockWebSocket.instances.length, 2, 'EventSub close should trigger the reconnect timer');
  for (let attempt = 0; attempt < 30 && manager.getStatus().state !== 'connected'; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(manager.getStatus().state, 'connected');

  const subscriptionsBeforeResume = calls.filter((call) => call.url.pathname === '/helix/eventsub/subscriptions').length;
  const reconnectUrl = 'wss://eventsub.wss.twitch.tv/ws?session_id=resume-123';
  MockWebSocket.instances[1].emit('message', {
    data: JSON.stringify({
      metadata: { message_type: 'session_reconnect', message_id: 'reconnect-1' },
      payload: { session: { reconnect_url: reconnectUrl } },
    }),
  });
  for (let attempt = 0; attempt < 100 && MockWebSocket.instances.length < 3; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(MockWebSocket.instances.length, 3, 'Twitch reconnect notice should open the supplied EventSub URL');
  assert.equal(MockWebSocket.instances[2].url, reconnectUrl);
  for (let attempt = 0; attempt < 30 && manager.getStatus().state !== 'connected'; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(manager.getStatus().state, 'connected');
  assert.equal(calls.filter((call) => call.url.pathname === '/helix/eventsub/subscriptions').length, subscriptionsBeforeResume, 'resumed EventSub sessions must not recreate existing subscriptions');
});
