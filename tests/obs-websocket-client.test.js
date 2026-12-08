'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { ObsWebSocketClient, makeAuthentication } = require('../scripts/obs-websocket-client.js');

function expectedAuthentication(password, salt, challenge) {
  const secret = createHash('sha256').update(`${password}${salt}`).digest('base64');
  return createHash('sha256').update(`${secret}${challenge}`).digest('base64');
}

function mockWebSocketClass(options = {}) {
  const sockets = [];
  class MockWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.listeners = new Map();
      this.sent = [];
      sockets.push(this);
      queueMicrotask(() => {
        if (this.readyState !== 0) return;
        this.readyState = 1;
        this.dispatch('open', {});
        this.dispatch('message', {
          data: JSON.stringify({
            op: 0,
            d: {
              rpcVersion: 1,
              authentication: options.authentication === false ? undefined : { salt: 'salt-abc', challenge: 'challenge-xyz' },
            },
          }),
        });
      });
    }

    addEventListener(type, callback) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(callback);
    }

    dispatch(type, event) {
      for (const callback of this.listeners.get(type) || []) callback(event);
    }

    send(raw) {
      const message = JSON.parse(raw);
      this.sent.push(message);
      if (message.op === 1) {
        if (options.rejectIdentify) {
          queueMicrotask(() => this.drop('Authentication failed'));
        } else {
          queueMicrotask(() => this.dispatch('message', {
            data: JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }),
          }));
        }
      }
      if (message.op === 6 && options.respondToRequests !== false) {
        const responseData = message.d.requestType === 'GetVersion'
          ? { obsVersion: '31.0.0', obsWebSocketVersion: '5.5.0' }
          : { echoed: message.d.requestData };
        queueMicrotask(() => this.dispatch('message', {
          data: JSON.stringify({
            op: 7,
            d: {
              requestId: message.d.requestId,
              requestStatus: { result: true, code: 100 },
              responseData,
            },
          }),
        }));
      }
    }

    close(code, reason) {
      if (this.readyState >= 2) return;
      this.readyState = 3;
      queueMicrotask(() => this.dispatch('close', { code, reason: reason || '' }));
    }

    drop(reason) {
      if (this.readyState >= 2) return;
      this.readyState = 3;
      this.dispatch('close', { code: 4005, reason: reason || '' });
    }
  }
  MockWebSocket.sockets = sockets;
  return MockWebSocket;
}

test('OBS authentication matches the v5 SHA-256/Base64 challenge formula', () => {
  assert.equal(makeAuthentication('secret', 'salt-abc', 'challenge-xyz'), expectedAuthentication('secret', 'salt-abc', 'challenge-xyz'));
});

test('identifies with OBS, authenticates, and resolves requests', async () => {
  const WebSocketImpl = mockWebSocketClass();
  const client = new ObsWebSocketClient({ port: 4455, password: 'secret', WebSocketImpl });
  const states = [];
  client.on('state', (state) => states.push(state));

  await client.connect();
  assert.equal(client.connected, true);
  assert.equal(client.identified, true);
  assert.equal(WebSocketImpl.sockets[0].url, 'ws://127.0.0.1:4455');
  assert.equal(WebSocketImpl.sockets[0].sent[0].op, 1);
  assert.equal(WebSocketImpl.sockets[0].sent[0].d.authentication, expectedAuthentication('secret', 'salt-abc', 'challenge-xyz'));

  const version = await client.request('GetVersion');
  assert.equal(version.obsVersion, '31.0.0');
  assert.equal(version.obsWebSocketVersion, '5.5.0');
  assert.equal(states.some((state) => state.connected), true);
  client.close();
});

test('a rejected OBS handshake is reported as an authentication failure', async () => {
  const WebSocketImpl = mockWebSocketClass({ rejectIdentify: true });
  const client = new ObsWebSocketClient({ password: 'wrong', WebSocketImpl });

  await assert.rejects(client.connect(), /закрыл соединение до завершения авторизации/);
  assert.equal(client.connected, false);
  assert.equal(client.identified, false);
});

test('unexpected close rejects pending requests and emits a disconnected state', async () => {
  const WebSocketImpl = mockWebSocketClass({ respondToRequests: false });
  const client = new ObsWebSocketClient({ WebSocketImpl, requestTimeoutMs: 1000 });
  const states = [];
  client.on('state', (state) => states.push(state));
  await client.connect();

  const pending = client.request('GetVersion');
  const rejection = assert.rejects(pending, /OBS server restarted/);
  WebSocketImpl.sockets[0].drop('OBS server restarted');
  await rejection;

  assert.equal(client.connected, false);
  assert.equal(client.pending.size, 0);
  assert.equal(states.at(-1).reason, 'closed');
});

test('closing during the handshake rejects immediately instead of leaving a hanging promise', async () => {
  const WebSocketImpl = mockWebSocketClass();
  const client = new ObsWebSocketClient({ WebSocketImpl, connectTimeoutMs: 5000 });
  const connecting = client.connect();
  client.close();
  await assert.rejects(connecting, /было закрыто/);
  assert.equal(client.connecting, false);
  assert.equal(client.socket, null);
});
