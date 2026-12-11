'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DonationProviderManager,
  normalizeDonationAlerts,
  normalizeDonatePay,
  openCentrifugoSession,
} = require('../scripts/donation-providers.js');

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

function makeMockWebSocket(publicationFactory) {
  const sockets = [];
  class MockWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.listeners = new Map();
      this.channel = '';
      sockets.push(this);
      queueMicrotask(() => {
        if (this.readyState === 3) return;
        this.readyState = 1;
        this.dispatch('open', {});
      });
    }

    addEventListener(type, listener) {
      const listeners = this.listeners.get(type) || new Set();
      listeners.add(listener);
      this.listeners.set(type, listeners);
    }

    removeEventListener(type, listener) {
      this.listeners.get(type)?.delete(listener);
    }

    dispatch(type, event) {
      for (const listener of this.listeners.get(type) || []) listener(event);
    }

    send(raw) {
      const command = JSON.parse(raw);
      if (command.id === 1) {
        queueMicrotask(() => this.dispatch('message', { data: JSON.stringify({ id: 1, result: { client: 'client-1' } }) }));
      } else if (command.id === 2) {
        this.channel = command.params.channel;
        queueMicrotask(() => {
          this.dispatch('message', { data: JSON.stringify({ id: 2, result: {} }) });
          const publication = publicationFactory && publicationFactory(this.channel);
          if (publication) this.dispatch('message', { data: JSON.stringify({ result: publication }) });
        });
      }
    }

    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.dispatch('close', {});
    }
  }
  return { WebSocketImpl: MockWebSocket, sockets };
}

function waitFor(predicate, timeoutMs = 1500) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const poll = () => {
      if (predicate()) return resolve();
      if (Date.now() - started > timeoutMs) return reject(new Error('Timed out waiting for async test state.'));
      setTimeout(poll, 5);
    };
    poll();
  });
}

test('normalizes DonationAlerts and DonatePay publications and rejects non-donation or unsafe values', () => {
  assert.deepEqual(normalizeDonationAlerts({
    data: { data: { id: 44, alert_type: 1, username: '  Ира  ', amount: '150.25', currency: 'RUB', message: 'Спасибо!', created_at: '2026-11-30T12:15:00.000Z' } },
  }), {
    provider: 'donationalerts', id: '44', kind: 'donation', name: 'Ира', amount: 150.25, currency: 'RUB', message: 'Спасибо!', createdAt: '2026-11-30T12:15:00.000Z',
  });
  assert.equal(normalizeDonationAlerts({ id: 45, alert_type: 2, username: 'Ира', amount: 10, currency: 'RUB' }), null);
  assert.equal(normalizeDonationAlerts({ id: 46, username: 'Ира', amount: '1e20', currency: 'RUB' }), null);
  assert.equal(normalizeDonationAlerts({ username: 'Ира', amount: 10, currency: 'RUB' }), null);

  const replayOne = normalizeDonationAlerts({
    id: 'centrifugo-publication-1', donation_id: 'da-payment-47', username: 'Ира', amount: 10, currency: 'RUB',
  });
  const replayTwo = normalizeDonationAlerts({
    id: 'centrifugo-publication-2', donation_id: 'da-payment-47', username: 'Ира', amount: 10, currency: 'RUB',
  });
  assert.equal(replayOne.id, 'da-payment-47');
  assert.equal(replayTwo.id, replayOne.id, 'a retry with a different transport ID must retain the payment ID');
  assert.equal(normalizeDonationAlerts({
    donation_id: '', id: 48, username: 'Ира', amount: 10, currency: 'RUB',
  }).id, '48', 'an empty optional payment ID should fall back to the event ID');

  assert.deepEqual(normalizeDonatePay({
    data: {
      notification: { id: 81, type: 'donation', vars: JSON.stringify({ name: 'Миша', sum: '25,50', comment: 'Привет' }) },
      transaction: { currency: 'EUR', created_at: 1796040900000 },
    },
  }), {
    provider: 'donatepay', id: '81', kind: 'donation', name: 'Миша', amount: 25.5, currency: 'EUR', message: 'Привет', createdAt: 1796040900000,
  });
  assert.equal(normalizeDonatePay({ notification: { id: 82, type: 'subscription', vars: '{}' } }), null);
  assert.equal(normalizeDonatePay({ notification: { id: 83, type: 'donation', vars: '{broken' } }), null);
  assert.equal(normalizeDonatePay({ notification: { id: 84, type: 'donation', vars: '{"sum":-10}' } }), null);
});

test('speaks legacy Centrifugo connect/subscribe, filters channels and closes on abort', async () => {
  const controller = new AbortController();
  const received = [];
  let connected = false;
  const fake = makeMockWebSocket((channel) => ({
    channel,
    type: 0,
    data: { data: { donation: true } },
  }));
  const session = openCentrifugoSession({
    url: 'wss://centrifugo.example/connection/websocket',
    token: 'socket-token',
    WebSocketImpl: fake.WebSocketImpl,
    signal: controller.signal,
    subscribe: async (client) => {
      assert.equal(client, 'client-1');
      return { channel: '$alerts:donation_7', token: 'subscribe-token' };
    },
    onConnected: () => { connected = true; },
    onPublication: (data) => received.push(data),
  });

  await waitFor(() => connected && received.length === 1);
  assert.equal(fake.sockets.length, 1);
  assert.equal(fake.sockets[0].url, 'wss://centrifugo.example/connection/websocket');
  assert.deepEqual(received, [{ donation: true }]);
  controller.abort();
  await session;
  assert.equal(fake.sockets[0].readyState, 3);
});

test('connects DonatePay in memory, forwards live donations and exposes no token in status', async (t) => {
  const calls = [];
  const received = [];
  const fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ url: target, method: options.method || 'GET', body: options.body && String(options.body) });
    if (target.startsWith('https://donatepay.ru/api/v1/user')) return jsonResponse({ status: 'success', data: { id: 901 } });
    if (target === 'https://donatepay.ru/api/v2/socket/token') return jsonResponse({ token: 'dp-socket-token' });
    throw new Error('Unexpected provider URL');
  };
  const fake = makeMockWebSocket((channel) => channel === 'notifications#901' ? ({
    channel,
    type: 0,
    data: { data: { notification: { id: 16, type: 'donation', vars: JSON.stringify({ name: 'Даша', sum: '125', comment: 'На цель' }) }, transaction: { currency: 'RUB' } } },
  }) : null);
  const manager = new DonationProviderManager({ fetch, WebSocketImpl: fake.WebSocketImpl, onDonation: (event) => received.push(event) });
  t.after(() => manager.close());

  await manager.connectDonatePay('secret-donatepay-api-token');
  await waitFor(() => manager.getStatus().providers.donatepay.state === 'connected' && received.length === 1);
  assert.deepEqual(received, [{
    provider: 'donatepay', id: '16', kind: 'donation', name: 'Даша', amount: 125, currency: 'RUB', message: 'На цель',
  }]);
  assert.ok(calls.some((call) => call.url.includes('access_token=secret-donatepay-api-token')));
  assert.doesNotMatch(JSON.stringify(manager.getStatus()), /secret-donatepay-api-token|dp-socket-token/);
  manager.disconnect('donatepay');
  assert.equal(manager.getStatus().providers.donatepay.state, 'disconnected');
});

test('completes DonationAlerts OAuth only for the pending state and keeps its secret server-side', async (t) => {
  const calls = [];
  const received = [];
  const fetch = async (url, options = {}) => {
    const target = String(url);
    const method = options.method || 'GET';
    calls.push({ url: target, method, body: options.body && String(options.body) });
    if (target === 'https://www.donationalerts.com/oauth/token') {
      const body = new URLSearchParams(String(options.body));
      if (body.get('grant_type') === 'authorization_code') {
        assert.equal(body.get('client_secret'), 'private-app-secret');
        return jsonResponse({ access_token: 'da-access-token', refresh_token: 'da-refresh-token', expires_in: 3600 });
      }
      throw new Error('Unexpected token refresh');
    }
    if (target === 'https://www.donationalerts.com/api/v1/user/oauth') {
      return jsonResponse({ data: { id: 77, socket_connection_token: 'da-socket-token' } });
    }
    if (target === 'https://www.donationalerts.com/api/v1/centrifuge/subscribe') {
      const body = JSON.parse(String(options.body));
      assert.equal(body.channels[0], '$alerts:donation_77');
      return jsonResponse({ channels: [{ channel: body.channels[0], token: 'da-subscription-token' }] });
    }
    throw new Error('Unexpected provider URL');
  };
  const fake = makeMockWebSocket((channel) => channel === '$alerts:donation_77' ? ({
    channel,
    type: 0,
    data: { data: { id: 702, alert_type: 1, username: 'Лена', amount: '330.75', currency: 'RUB', message: 'Спасибо!' } },
  }) : null);
  const manager = new DonationProviderManager({ fetch, WebSocketImpl: fake.WebSocketImpl, onDonation: (event) => received.push(event) });
  t.after(() => manager.close());

  const redirectUri = 'http://127.0.0.1:8765/api/donations/donationalerts/callback';
  const pending = manager.beginDonationAlertsOAuth('client-id-abc', 'private-app-secret', redirectUri);
  const loginUrl = new URL(pending.authorizationUrl);
  assert.equal(loginUrl.origin, 'https://www.donationalerts.com');
  assert.equal(loginUrl.pathname, '/auth/login');
  const authorizationUrl = new URL(loginUrl.searchParams.get('redirectTo'));
  assert.equal(authorizationUrl.origin, 'https://www.donationalerts.com');
  assert.equal(authorizationUrl.pathname, '/oauth/authorize');
  assert.equal(authorizationUrl.searchParams.get('redirect_uri'), redirectUri);
  assert.match(authorizationUrl.searchParams.get('scope'), /oauth-user-show/);
  assert.match(authorizationUrl.searchParams.get('scope'), /oauth-donation-subscribe/);
  assert.doesNotMatch(authorizationUrl.searchParams.get('scope'), /oauth-donation-index/);
  assert.equal(authorizationUrl.searchParams.has('client_secret'), false);
  const state = authorizationUrl.searchParams.get('state');
  await assert.rejects(manager.completeDonationAlertsOAuth({ state: 'wrong-state', code: 'auth-code' }), /проверку/);

  await manager.completeDonationAlertsOAuth({ state, code: 'temporary-auth-code' });
  await waitFor(() => manager.getStatus().providers.donationalerts.state === 'connected' && received.length === 1);
  assert.deepEqual(received, [{
    provider: 'donationalerts', id: '702', kind: 'donation', name: 'Лена', amount: 330.75, currency: 'RUB', message: 'Спасибо!',
  }]);
  assert.ok(calls.some((call) => call.url.endsWith('/oauth/token') && call.body.includes('client_secret=private-app-secret')));
  assert.doesNotMatch(JSON.stringify(manager.getStatus()), /private-app-secret|da-access-token|da-socket-token/);
});

test('rejects non-loopback OAuth callbacks before retaining credentials', () => {
  const manager = new DonationProviderManager({ fetch: async () => { throw new Error('network should not be called'); } });
  assert.throws(() => manager.beginDonationAlertsOAuth('client-id', 'secret', 'https://example.com/api/donations/donationalerts/callback'), /локальный адрес/);
  assert.equal(manager.getStatus().providers.donationalerts.state, 'disconnected');
  manager.close();
});
