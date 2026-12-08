'use strict';

const { EventEmitter } = require('node:events');
const { createHash } = require('node:crypto');

function makeAuthentication(password, salt, challenge) {
  const secret = createHash('sha256').update(`${password}${salt}`).digest('base64');
  return createHash('sha256').update(`${secret}${challenge}`).digest('base64');
}

function messageText(data) {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return String(data == null ? '' : data);
}

class ObsWebSocketClient extends EventEmitter {
  constructor(options = {}) {
    super();
    const port = Number(options.port) || 4455;
    this.url = options.url || `ws://127.0.0.1:${port}`;
    this.password = String(options.password || '');
    this.WebSocketImpl = options.WebSocketImpl || globalThis.WebSocket;
    this.connectTimeoutMs = Number(options.connectTimeoutMs) || 10000;
    this.requestTimeoutMs = Number(options.requestTimeoutMs) || 7000;
    this.socket = null;
    this.connected = false;
    this.connecting = false;
    this.identified = false;
    this.requestCounter = 0;
    this.pending = new Map();
    this.connectPromise = null;
    this.connectTimer = null;
    this.intentionalClose = false;
    this.version = null;
  }

  connect() {
    if (this.connected) return Promise.resolve(this);
    if (this.connectPromise) return this.connectPromise;
    if (typeof this.WebSocketImpl !== 'function') {
      return Promise.reject(new Error('Для OBS-панели требуется Node.js 22 или новее.'));
    }

    this.connecting = true;
    this.intentionalClose = false;
    this.connectPromise = new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.connectTimer = null;
        this.connecting = false;
        this.connectPromise = null;
        if (this.finishConnect === finish) this.finishConnect = null;
        if (error) reject(error);
        else resolve(this);
      };
      this.finishConnect = finish;

      try {
        this.socket = new this.WebSocketImpl(this.url);
      } catch (error) {
        this.socket = null;
        finish(new Error(`Не удалось открыть OBS WebSocket: ${error.message}`));
        return;
      }
      const socket = this.socket;

      this.connectTimer = setTimeout(() => {
        finish(new Error('OBS WebSocket не ответил. Проверьте порт и включение WebSocket-сервера в OBS.'));
        this.close();
      }, this.connectTimeoutMs);

      this._listen('message', (event) => {
        if (this.socket !== socket) return;
        const data = event && event.data;
        if (typeof Blob !== 'undefined' && data instanceof Blob) {
          data.text().then((text) => this._handleMessage(text)).catch(() => {});
        } else {
          this._handleMessage(data);
        }
      });
      this._listen('error', () => {
        if (this.socket !== socket) return;
        if (!this.identified) finish(new Error('Не удалось подключиться к OBS WebSocket. Проверьте порт и пароль.'));
        else this.emit('socketError');
      });
      this._listen('close', (event) => {
        if (this.socket !== socket) return;
        const wasIdentified = this.identified;
        const reason = event && event.reason ? String(event.reason) : '';
        this.connected = false;
        this.connecting = false;
        this.identified = false;
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.connectTimer = null;
        const closedError = new Error(reason || 'Соединение с OBS закрыто.');
        this._rejectPending(closedError);
        if (!wasIdentified) finish(new Error('OBS закрыл соединение до завершения авторизации. Проверьте пароль WebSocket.'));
        this.emit('state', { connected: false, reason: this.intentionalClose ? 'disconnected' : 'closed' });
      });
    });

    return this.connectPromise;
  }

  _listen(type, callback) {
    if (!this.socket) return;
    if (typeof this.socket.addEventListener === 'function') this.socket.addEventListener(type, callback);
    else this.socket[`on${type}`] = callback;
  }

  _handleMessage(data) {
    let message;
    try {
      message = JSON.parse(messageText(data));
    } catch (_) {
      return;
    }
    if (message.op === 0) {
      const hello = message.d || {};
      const identify = {
        rpcVersion: Number(hello.rpcVersion) || 1,
        eventSubscriptions: 0,
      };
      if (hello.authentication && hello.authentication.challenge && hello.authentication.salt) {
        identify.authentication = makeAuthentication(
          this.password,
          hello.authentication.salt,
          hello.authentication.challenge,
        );
      }
      this._send({ op: 1, d: identify });
      return;
    }
    if (message.op === 2) {
      this.connected = true;
      this.connecting = false;
      this.identified = true;
      this.version = (message.d && message.d.negotiatedRpcVersion) || null;
      if (this.finishConnect) this.finishConnect(null);
      this.emit('state', { connected: true, version: this.version });
      return;
    }
    if (message.op === 7) {
      const response = message.d || {};
      const pending = this.pending.get(String(response.requestId));
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(String(response.requestId));
      const status = response.requestStatus || {};
      if (!status.result) {
        pending.reject(new Error(status.comment || `OBS request failed (${status.code || 'unknown'})`));
      } else {
        pending.resolve(response.responseData || {});
      }
    }
  }

  _send(payload) {
    if (!this.socket || this.socket.readyState !== 1) throw new Error('OBS WebSocket is not open.');
    this.socket.send(JSON.stringify(payload));
  }

  _rejectPending(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  request(requestType, requestData = {}) {
    if (!this.connected || !this.identified) return Promise.reject(new Error('Сначала подключитесь к OBS.'));
    const requestId = `minichat-panel-${++this.requestCounter}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`OBS не ответил на запрос ${requestType}.`));
      }, this.requestTimeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      try {
        this._send({ op: 6, d: { requestType, requestId, requestData } });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(error);
      }
    });
  }

  close() {
    this.intentionalClose = true;
    const socket = this.socket;
    const wasConnecting = this.connecting;
    this.connected = false;
    this.connecting = false;
    this.identified = false;
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
    if (wasConnecting && this.finishConnect) {
      this.finishConnect(new Error('Подключение к OBS было закрыто.'));
    }
    this._rejectPending(new Error('Соединение с OBS закрыто.'));
    this.socket = null;
    if (socket && socket.readyState < 2) {
      try { socket.close(1000, 'Panel disconnected'); } catch (_) {}
    }
  }
}

module.exports = { ObsWebSocketClient, makeAuthentication };
