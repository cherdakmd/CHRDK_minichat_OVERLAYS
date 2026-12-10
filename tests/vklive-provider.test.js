'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  VKLIVE_AUTH,
  VKLIVE_PUBSUB_URL,
  VKLIVE_SCOPES,
  VkLiveProviderManager,
  isVkLiveCallback,
  normalizeVkLiveEvent,
  normalizeVkLiveEvents,
} = require('../scripts/vklive-provider.js');

function makeResponse(value, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: { cancel: async () => {} },
    json: async () => value,
  };
}

function signWebhookEvent(eventText, key) {
  return crypto.createHash('sha256').update(eventText + key).digest('hex');
}

class MockWebSocket {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.listeners = new Map();
    this.sent = [];
    MockWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.emit('open', {});
    });
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }

  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }

  send(value) {
    const message = JSON.parse(value);
    this.sent.push(message);
    if (message.id === 1 && message.connect && message.connect.token) {
      queueMicrotask(() => this.emit('message', { data: JSON.stringify({ id: 1, connect: { client: 'pubsub-client', pong: true } }) }));
    } else if (message.subscribe) {
      queueMicrotask(() => this.emit('message', { data: JSON.stringify({ id: message.id, subscribe: { expires: false } }) }));
    }
  }

  emit(type, event) {
    for (const handler of this.listeners.get(type) || []) handler(event);
  }

  publish(channel, data) {
    this.emit('message', { data: JSON.stringify({ push: { channel, pub: { data } } }) });
  }

  close() { this.readyState = 3; }
}
MockWebSocket.instances = [];

function waitFor(predicate, message) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const check = () => {
      if (predicate()) return resolve();
      if (Date.now() - startedAt > 1500) return reject(new Error(message || 'Timed out waiting for condition'));
      setTimeout(check, 0);
    };
    check();
  });
}

test('VK Video Live OAuth callback accepts only the local Dock route', () => {
  assert.equal(isVkLiveCallback('http://127.0.0.1:8765/api/providers/vklive/callback'), true);
  assert.equal(isVkLiveCallback('http://localhost:8765/api/providers/vklive/callback'), true);
  for (const value of [
    'https://localhost:8765/api/providers/vklive/callback',
    'http://localhost/api/providers/vklive/callback',
    'http://localhost:8765/api/providers/twitch/callback',
    'http://example.com:8765/api/providers/vklive/callback',
    'http://user:pass@localhost:8765/api/providers/vklive/callback',
    'http://localhost:8765/api/providers/vklive/callback?state=x',
  ]) assert.equal(isVkLiveCallback(value), false, value);
});

test('normalizes candidate VK Video Live event shapes without converting points to cash donations', () => {
  const follow = normalizeVkLiveEvent({
    id: '101',
    time: 1786114210,
    type: 'channel_follow_create',
    data: { follow: { follower: { nick: 'Новый фолловер', id: 42 } } },
  });
  assert.equal(follow.provider, 'vklive');
  assert.equal(follow.id, 'vklive:101');
  assert.equal(follow.kind, 'follow');
  assert.equal(follow.name, 'Новый фолловер');
  assert.equal(follow.createdAt, 1786114210);

  const unfollow = normalizeVkLiveEvent({
    id: '101b',
    type: 'channel_follow_delete',
    data: { follow: { follower: { nick: 'Ушедший фолловер' }, ended_at: 1786114211 } },
  });
  assert.equal(unfollow.kind, 'other', 'unfollows should not be mislabeled as new follows');
  assert.equal(unfollow.name, 'Ушедший фолловер');
  assert.equal(unfollow.customLabel, 'Отписка от канала');

  const subscription = normalizeVkLiveEvent({
    id: '102',
    type: 'channel_subscription_renew',
    data: { subscription: { subscriber: { nick: 'Подписчик' }, amount: 500, level: { name: 'Канал+' } } },
  });
  assert.equal(subscription.kind, 'subscription');
  assert.equal(subscription.name, 'Подписчик');
  assert.equal(subscription.customLabel, 'Канал+');
  assert.equal(Object.hasOwn(subscription, 'amount'), false, 'subscription value must not be treated as a cash donation');

  const subscriptionDelete = normalizeVkLiveEvent({
    id: '102b',
    type: 'channel_subscription_delete',
    data: { subscription: { subscriber: { nick: 'Отписавшийся подписчик' }, level: { name: 'Канал+' } } },
  });
  assert.equal(subscriptionDelete.kind, 'other', 'subscription deletions should not look like new subscriptions');
  assert.equal(subscriptionDelete.name, 'Отписавшийся подписчик');
  assert.equal(subscriptionDelete.customLabel, 'Отмена подписки');

  const gift = normalizeVkLiveEvent({
    id: '103',
    type: 'channel_subscription_gift_give',
    data: { subscription: { donator: { nick: 'Даритель' }, subscriber: { nick: 'Получатель' }, level: { name: 'Плюс' } } },
  });
  assert.equal(gift.kind, 'giftSubscription');
  assert.equal(gift.name, 'Даритель');
  assert.equal(gift.recipient, 'Получатель');
  assert.equal(gift.count, 1);

  const raid = normalizeVkLiveEvent({
    id: '104',
    type: 'raid_start',
    data: { raid: { source: { owner: { nick: 'Рейдер' } }, raiders_count: 37 } },
  });
  assert.equal(raid.kind, 'raid');
  assert.equal(raid.name, 'Рейдер');
  assert.equal(raid.count, 37);

  const pointsReward = normalizeVkLiveEvent({
    id: '105',
    time: 1786114250,
    type: 'channel_points_reward_demand_create',
    data: {
      demand: {
        user: { nick: 'Участник' },
        reward: { id: 'reward-1' },
        message_parts: [{ text: { content: 'Привет!' } }],
      },
    },
  });
  assert.equal(pointsReward.kind, 'reward');
  assert.equal(pointsReward.name, 'Участник');
  assert.equal(pointsReward.message, 'Привет!');
  assert.equal(Object.hasOwn(pointsReward, 'amount'), false);

  const streamCandidates = [
    ['channel_stream_start', 'Эфир начался'],
    ['channel_stream_pause', 'Эфир приостановлен'],
    ['channel_stream_resume', 'Эфир продолжился'],
    ['channel_stream_stop', 'Эфир завершён'],
    ['channel_stream_settings_change', 'Настройки эфира изменены'],
    ['channel_stream_record_new', 'Создана запись эфира'],
  ];
  streamCandidates.forEach(([type, label], index) => {
    const recordEvent = type === 'channel_stream_record_new';
    const title = recordEvent ? 'Запись эфира' : 'Игровой эфир';
    const payloadKey = recordEvent ? 'stream_record' : 'stream';
    const normalized = normalizeVkLiveEvent({
      id: String(106 + index), type, data: { [payloadKey]: { title } },
    });
    assert.equal(normalized.kind, 'other', `${type} is an incoming alert event, not a stream-control action`);
    assert.equal(normalized.customLabel, label);
    assert.equal(normalized.message, title);
  });

  assert.equal(normalizeVkLiveEvent({ type: 'cash_donation_create', data: { amount: 500 } }), null);
});

test('unwraps VK PubSub event batches and ignores regular chat payloads', () => {
  const events = normalizeVkLiveEvents({
    type: 'notification',
    payload: {
      events: [
        { type: 'channel_subscription_create', id: 's-1', data: { subscription: { subscriber: { nick: 'Sub' } } } },
        { type: 'channel_points_reward_demand_create', id: 'p-1', data: { demand: { user: { nick: 'Points' } } } },
        { type: 'chat_message', id: 'chat-1', data: { message: 'hello' } },
      ],
    },
  });
  assert.deepEqual(events.map((event) => event.kind), ['subscription', 'reward']);
  assert.equal(events[0].name, 'Sub');
  assert.equal(events[1].name, 'Points');
});

test('VK Video Live CodeFlow uses a protected local callback and joins candidate PubSub channels', async (t) => {
  MockWebSocket.instances = [];
  const calls = [];
  const events = [];
  const fakeFetch = async (url, options = {}) => {
    const parsed = new URL(url);
    calls.push({ url: parsed, options });
    if (parsed.pathname === '/oauth/server/token') {
      const body = new URLSearchParams(options.body);
      if (body.get('grant_type') === 'authorization_code') {
        return makeResponse({ access_token: 'access-secret', refresh_token: 'refresh-secret', expires_in: 3600 });
      }
      if (body.get('grant_type') === 'refresh_token') {
        return makeResponse({ access_token: 'access-secret-2', refresh_token: 'refresh-secret-2', expires_in: 3600 });
      }
    }
    if (parsed.pathname === '/v1/current_user') {
      return makeResponse({ data: { channel: { url: 'my-channel' }, user: { id: 123, is_streamer: true } } });
    }
    if (parsed.pathname === '/v1/channel') {
      return makeResponse({ data: { channel: { url: 'my-channel', web_socket_channels: {
        info: 'channel-info',
        channel_points: 'channel-points',
        private_info: 'private-info',
        private_channel_points: 'private-points',
      } } } });
    }
    if (parsed.pathname === '/v1/websocket/subscription_token') {
      assert.deepEqual(parsed.searchParams.get('channels').split(','), ['private-info', 'private-points']);
      return makeResponse({ data: { channel_tokens: [
        { channel: 'private-info', token: 'private-info-token' },
        { channel: 'private-points', token: 'private-points-token' },
      ] } });
    }
    if (parsed.pathname === '/v1/websocket/token') return makeResponse({ data: { token: 'websocket-jwt' } });
    throw new Error(`Unexpected URL ${url}`);
  };
  const manager = new VkLiveProviderManager({ fetch: fakeFetch, WebSocketImpl: MockWebSocket, onEvent: (event) => events.push(event) });
  t.after(() => manager.close());

  const callback = 'http://127.0.0.1:8765/api/providers/vklive/callback';
  const started = manager.beginOAuth('vk-client-id', 'vk-client-secret', callback);
  const authorizeUrl = new URL(started.authorizationUrl);
  assert.equal(authorizeUrl.origin + authorizeUrl.pathname, VKLIVE_AUTH);
  assert.equal(authorizeUrl.searchParams.get('client_id'), 'vk-client-id');
  assert.equal(authorizeUrl.searchParams.get('redirect_uri'), callback);
  assert.equal(authorizeUrl.searchParams.get('response_type'), 'code');
  assert.deepEqual(authorizeUrl.searchParams.get('scope').split(','), [...VKLIVE_SCOPES]);
  assert.ok(authorizeUrl.searchParams.get('state'));
  await assert.rejects(manager.completeOAuth({ code: 'auth-code', state: 'wrong-state' }), /не прошло проверку/i);
  assert.equal(calls.length, 0);

  const state = authorizeUrl.searchParams.get('state');
  await manager.completeOAuth({ code: 'auth-code', state });
  await waitFor(() => manager.getStatus().state === 'connected', 'VK PubSub connection did not become ready');

  const tokenExchange = calls.find((call) => call.url.pathname === '/oauth/server/token');
  assert.equal(tokenExchange.options.headers.Authorization, `Basic ${Buffer.from('vk-client-id:vk-client-secret').toString('base64')}`);
  assert.equal(new URLSearchParams(tokenExchange.options.body).get('redirect_uri'), callback);
  assert.equal(calls.some((call) => call.url.pathname === '/v1/current_user'), true);
  assert.equal(calls.some((call) => call.url.pathname === '/v1/channel' && call.url.searchParams.get('channel_url') === 'my-channel'), true);
  assert.equal(calls.some((call) => call.url.pathname === '/v1/websocket/token'), true);
  assert.equal(MockWebSocket.instances.length, 1);
  const socket = MockWebSocket.instances[0];
  assert.equal(socket.url, VKLIVE_PUBSUB_URL);
  assert.deepEqual(socket.sent.filter((message) => message.subscribe).map((message) => message.subscribe.channel), [
    'channel-info', 'channel-points', 'private-info', 'private-points',
  ]);
  assert.equal(socket.sent.find((message) => message.id === 1).connect.token, 'websocket-jwt');
  assert.equal(socket.sent.find((message) => message.subscribe && message.subscribe.channel === 'private-info').subscribe.token, 'private-info-token');
  socket.emit('message', { data: '{}' });
  assert.deepEqual(socket.sent[socket.sent.length - 1], {}, 'protocol-v2 server pings are answered with an empty pong command');
  assert.equal(JSON.stringify(manager.getStatus()).includes('secret'), false, 'status must not expose OAuth credentials');

  socket.publish('channel-info', {
    type: 'channel_subscription_create',
    id: 'sub-event-1',
    time: 1786114210,
    data: { subscription: { subscriber: { nick: 'Новый подписчик' }, level: { name: 'Канал+' } } },
  });
  socket.publish('channel-points', {
    type: 'channel_points_reward_demand_create',
    id: 'points-event-1',
    data: { demand: { user: { nick: 'Участник' }, message_parts: [{ content: 'Привет' }] } },
  });
  assert.deepEqual(events.map((event) => event.kind), ['subscription', 'reward']);
  assert.equal(events[0].name, 'Новый подписчик');
  assert.equal(events[1].message, 'Привет');

  const signatureKey = 'vk-app-signature-key-only-in-memory';
  const webhookStatus = manager.setWebhookSignatureKey(signatureKey);
  assert.equal(webhookStatus.webhookConfigured, true);
  assert.equal(JSON.stringify(webhookStatus).includes(signatureKey), false);
  const webhookEvent = {
    id: 'webhook-follow-1', user_id: 123, time: 1786114300,
    type: 'channel_follow_create', data: { follow: { follower: { nick: 'Webhook follower' } } },
  };
  const webhookText = JSON.stringify(webhookEvent);
  const webhookSignature = signWebhookEvent(webhookText, signatureKey);
  const publishWebhook = (event) => { events.push(event); return true; };
  assert.deepEqual(manager.handleWebhook(webhookText, webhookSignature, publishWebhook), { id: 'webhook-follow-1', status: 'ok' });
  assert.equal(events.at(-1).kind, 'follow');
  assert.equal(events.at(-1).name, 'Webhook follower');
  assert.equal(manager.handleWebhook(webhookText, '0'.repeat(64), publishWebhook).status, 'invalid_signature');
  const unlinkedEvent = { ...webhookEvent, id: 'webhook-unlinked', user_id: 999 };
  assert.equal(manager.handleWebhook(JSON.stringify(unlinkedEvent), signWebhookEvent(JSON.stringify(unlinkedEvent), signatureKey), publishWebhook).status, 'not_linked');
  const unsupportedMoneyEvent = { id: 'cash-donation-1', user_id: 123, type: 'cash_donation_create', data: { amount: 500, currency: 'RUB' } };
  const unsupportedText = JSON.stringify(unsupportedMoneyEvent);
  assert.deepEqual(manager.handleWebhook(unsupportedText, signWebhookEvent(unsupportedText, signatureKey), publishWebhook), { id: 'cash-donation-1', status: 'ok' });
  assert.equal(events.length, 3, 'unknown cash-donation events are acknowledged but never mapped to monetary donations');
  assert.equal(manager.handleWebhook(webhookText, webhookSignature, () => false).status, 'already_processed');
  assert.equal(manager.disconnect().state, 'disconnected');
  assert.equal(manager.getStatus().webhookConfigured, false, 'disconnect clears the in-memory WebHook signature key');
});

test('refreshes expired VK CodeFlow credentials before calling DevAPI', async (t) => {
  MockWebSocket.instances = [];
  let refreshCount = 0;
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    const parsed = new URL(url);
    calls.push({ url: parsed, options });
    if (parsed.pathname === '/oauth/server/token') {
      const body = new URLSearchParams(options.body);
      if (body.get('grant_type') === 'authorization_code') return makeResponse({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 1 });
      refreshCount += 1;
      return makeResponse({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600 });
    }
    if (parsed.pathname === '/v1/current_user') return makeResponse({ data: { channel: { url: 'streamer' }, user: { id: 456 } } });
    if (parsed.pathname === '/v1/channel') return makeResponse({ data: { channel: { web_socket_channels: { info: 'info-channel' } } } });
    if (parsed.pathname === '/v1/websocket/token') return makeResponse({ data: { token: 'ws-token' } });
    throw new Error(`Unexpected URL ${url}`);
  };
  const manager = new VkLiveProviderManager({ fetch: fakeFetch, WebSocketImpl: MockWebSocket });
  t.after(() => manager.close());
  const started = manager.beginOAuth('id', 'secret', 'http://localhost:8765/api/providers/vklive/callback');
  const state = new URL(started.authorizationUrl).searchParams.get('state');
  await manager.completeOAuth({ code: 'auth-code', state });
  await waitFor(() => manager.getStatus().state === 'connected', 'refreshed VK session did not connect');
  assert.equal(refreshCount, 1);
  const currentUser = calls.find((call) => call.url.pathname === '/v1/current_user');
  assert.equal(currentUser.options.headers.Authorization, 'Bearer access-2');
  assert.equal(JSON.stringify(manager.getStatus()).includes('secret'), false);
  manager.disconnect();
});

test('cancelled VK OAuth rejects without making an API call or exposing tokens', async () => {
  const calls = [];
  const manager = new VkLiveProviderManager({ fetch: async (...args) => { calls.push(args); } });
  const started = manager.beginOAuth('id', 'secret', 'http://localhost:8765/api/providers/vklive/callback');
  const state = new URL(started.authorizationUrl).searchParams.get('state');
  await assert.rejects(manager.completeOAuth({ error: 'access_denied', state }), /Авторизация отменена/i);
  assert.equal(manager.getStatus().state, 'error');
  assert.equal(JSON.stringify(manager.getStatus()).includes('secret'), false);
  assert.equal(calls.length, 0);
  manager.close();
});
