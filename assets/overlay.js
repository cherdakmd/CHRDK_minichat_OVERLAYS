(function () {
  'use strict';

  const Engine = window.MinichatOverlayEngine;
  const catalog = Array.isArray(window.MINICHAT_OVERLAY_THEMES) ? window.MINICHAT_OVERLAY_THEMES : [];
  const config = Engine.readConfig(window.location.search, catalog);
  const body = document.body;
  const root = document.documentElement;
  const stack = document.getElementById('alert-stack');
  const statusBox = document.getElementById('connection-status');
  const statusLabel = statusBox.querySelector('.connection-status__label');
  const queueLabel = statusBox.querySelector('.connection-status__queue');
  const ambient = document.getElementById('ambient-layer');
  let currentCard = null;
  let socket = null;
  let controlPollTimer = null;
  let controlHeartbeatTimer = null;
  let controlPollInFlight = false;
  let latestControlState = 'connecting';
  let latestRetryMs = 0;

  function rgba(hex, alpha) {
    const value = String(hex || '#111111').replace('#', '');
    const full = value.length === 3 ? value.split('').map((part) => part + part).join('') : value;
    const safe = /^[0-9a-f]{6}$/i.test(full) ? full : '111111';
    const parts = [0, 2, 4].map((start) => parseInt(safe.slice(start, start + 2), 16));
    return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${Math.max(0, Math.min(1, Number(alpha) || 0))})`;
  }

  function waitForStylesheet(id, href) {
    return new Promise((resolve) => {
      const link = document.getElementById(id);
      if (!link || !href) return resolve();
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      link.addEventListener('load', done, { once: true });
      link.addEventListener('error', done, { once: true });
      link.href = new URL(href, document.baseURI).href;
      window.setTimeout(done, 1400);
    });
  }

  function applyTheme() {
    const theme = config.theme || {};
    const accent = Engine.validColor(theme.accentColor) || '#FF3EF0';
    const bg = Engine.validColor(theme.backgroundColor) || '#0B1020';
    const opacity = Math.max(0.76, Math.min(0.96, Number(theme.backgroundOpacity || 70) / 100));
    const text = Engine.validColor(theme.textColor) || '#F7F8FC';
    body.dataset.theme = config.themeId;
    root.dataset.theme = config.themeId;
    body.dataset.fx = config.ambient ? '1' : '0';
    root.style.setProperty('--theme-accent', accent);
    root.style.setProperty('--theme-background', rgba(bg, opacity));
    root.style.setProperty('--theme-text', text);
    root.style.setProperty('--theme-font', theme.fontFamily || 'Arial, sans-serif');
    root.style.setProperty('--theme-radius', `${Math.max(0, Number(theme.borderRadius) || 0)}px`);
    root.style.setProperty('--theme-border-width', `${Math.max(0, Number(theme.borderWidth) || 0)}px`);

    const fontsReady = waitForStylesheet('theme-fonts', theme.fontCss);
    const styleReady = waitForStylesheet('theme-style', theme.themeCss);
    addAmbientDecorations(config.themeId, config.ambient);
    return Promise.all([fontsReady, styleReady]);
  }

  function addAmbientDecorations(themeId, enabled) {
    if (!enabled) return;
    const byTheme = {
      CRT: '<div class="crt-overlay"><div class="scanlines"></div><div class="flicker"></div><div class="curve"></div></div><div class="crt-osd"><span class="osd-ch">CH 01</span><span class="osd-clock" id="ambient-clock"></span></div>',
      Space: '<div class="space-nebula"></div><div class="hud-frame"><span class="hud-corner tr"></span><span class="hud-corner bl"></span><span class="hud-timer">T+ LIVE</span></div>',
      Cyberpunk: '<div class="scanline-sweep"></div>',
      Arcade: '<div class="arcade-coin insert-coin">INSERT COIN</div>',
    };
    if (themeId === 'Matrix') {
      const columns = [];
      const count = Math.max(12, Math.min(24, Math.round(window.innerWidth / 100)));
      const symbols = '01アイウエオカキクケコサシスセソ';
      for (let index = 0; index < count; index += 1) {
        const text = Array.from({ length: 12 }, () => symbols[Math.floor(Math.random() * symbols.length)]).join('\n');
        const left = (index / count) * 100 + Math.random() * 2;
        const duration = 8 + Math.random() * 13;
        const delay = -Math.random() * duration;
        columns.push(`<div class="rain-col" style="left:${left}%;animation-duration:${duration}s;animation-delay:${delay}s">${text}</div>`);
      }
      ambient.innerHTML = `<div class="matrix-rain">${columns.join('')}</div>`;
      return;
    }
    if (byTheme[themeId]) ambient.innerHTML = byTheme[themeId];
    if (themeId === 'CRT') {
      const clock = document.getElementById('ambient-clock');
      const updateClock = () => {
        if (!clock) return;
        clock.textContent = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date());
      };
      updateClock();
      window.setInterval(updateClock, 15000);
    }
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function formatAmount(event) {
    if (event.amount === null || event.amount === undefined || !Number.isFinite(Number(event.amount))) return '';
    const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(event.amount));
    return `${number} ${event.currency || config.currency || '₽'}`;
  }

  function russianPlural(value, forms) {
    const count = Math.abs(Math.trunc(Number(value) || 0));
    const lastTwo = count % 100;
    if (lastTwo >= 11 && lastTwo <= 14) return forms[2];
    const last = count % 10;
    if (last === 1) return forms[0];
    if (last >= 2 && last <= 4) return forms[1];
    return forms[2];
  }

  function detailLine(event) {
    const details = [];
    if (event.recipient) details.push(`для ${event.recipient}`);
    if (event.count && event.kind === 'raid') details.push(`${event.count} ${russianPlural(event.count, ['зритель', 'зрителя', 'зрителей'])}`);
    else if (event.count && event.kind === 'giftSubscription') details.push(`${event.count} ${russianPlural(event.count, ['подарок', 'подарка', 'подарков'])}`);
    return details.join(' · ');
  }

  function renderEvent(event) {
    const info = event.info || Engine.TYPE_INFO[event.kind] || Engine.TYPE_INFO.other;
    const card = makeElement('article', `live_event alert-card alert-card--${event.kind} is-entering`);
    card.dataset.kind = event.kind;
    card.setAttribute('role', 'status');
    card.style.setProperty('--accent', event.color || config.theme.accentColor || '#FF3EF0');
    card.style.setProperty('--event-accent', event.color || config.theme.accentColor || '#FF3EF0');

    const top = makeElement('div', 'alert-card__topline');
    const brand = makeElement('span', 'alert-card__brand', 'MINICHAT / LIVE');
    const label = makeElement('span', 'alert-card__label');
    label.append(makeElement('span', 'alert-card__icon', info.icon));
    label.append(makeElement('span', 'alert-card__type', event.customLabel || info.label));
    top.append(brand, label);

    const content = makeElement('div', 'alert-card__content');
    const copy = makeElement('div', 'alert-card__copy');
    copy.append(makeElement('p', 'alert-card__eyebrow', info.title));
    copy.append(makeElement('h2', 'alert-card__name', event.name || 'Гость'));
    const message = event.message || (event.kind === 'donation' ? 'Спасибо за щедрую поддержку!' : 'Рады видеть тебя в эфире.');
    copy.append(makeElement('p', 'alert-card__message', message));
    const extra = detailLine(event);
    if (extra) copy.append(makeElement('p', 'alert-card__detail', extra));
    content.append(copy);

    const amountText = formatAmount(event);
    if (amountText) {
      const amount = makeElement('div', 'alert-card__amount');
      amount.append(makeElement('span', 'alert-card__amount-label', event.kind === 'reward' ? 'НАГРАДА' : 'СУММА'));
      amount.append(makeElement('strong', 'alert-card__amount-value', amountText));
      content.append(amount);
    }

    const footer = makeElement('div', 'alert-card__footer');
    footer.append(makeElement('span', 'alert-card__footer-mark', event.kind === 'donation' ? '✦' : '◆'));
    footer.append(makeElement('span', 'alert-card__footer-text', 'Спасибо, что ты с нами'));
    const queue = makeElement('span', 'alert-card__queue');
    footer.append(queue);

    const ornament = makeElement('span', 'alert-card__ornament');
    ornament.setAttribute('aria-hidden', 'true');
    card.append(ornament, top, content, footer);
    stack.replaceChildren(card);
    currentCard = card;

    window.requestAnimationFrame(() => {
      if (card.isConnected) card.classList.remove('is-entering');
    });
  }

  function controlEndpoint(path) {
    if (!config.controlId || !config.controlUrl) return '';
    return `${config.controlUrl}/api/control/${path}`;
  }

  function reportControlStatus(state, retryMs, keepalive) {
    const endpoint = controlEndpoint('status');
    if (!endpoint || typeof window.fetch !== 'function') return;
    const payload = JSON.stringify({
      controlId: config.controlId,
      state,
      retryMs: Math.max(0, Number(retryMs) || 0),
    });
    if (keepalive && navigator.sendBeacon) {
      try {
        navigator.sendBeacon(endpoint, new Blob([payload], { type: 'text/plain;charset=UTF-8' }));
        return;
      } catch (_) {}
    }
    window.fetch(endpoint, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      keepalive: Boolean(keepalive),
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    }).catch(() => {});
  }

  function handleControlCommand(command) {
    if (!command || typeof command !== 'object') return;
    if (command.type === 'test' && Engine.TYPE_ORDER.includes(command.kind)) {
      queue.enqueue(Engine.makeDemoEvent(command.kind, config.minAmount));
      return;
    }
    if (command.type === 'clear') {
      queue.clear();
      return;
    }
    if (command.type === 'reconnect') {
      if (config.demo) {
        setStatus('demo', 'Демо-режим не подключается к MiniChat');
      } else if (socket) {
        socket.reconnect();
      } else {
        startSocket();
      }
    }
  }

  async function pollControlCommands() {
    const endpoint = controlEndpoint(`commands?controlId=${encodeURIComponent(config.controlId)}`);
    if (!endpoint || controlPollInFlight || document.visibilityState === 'hidden') return;
    controlPollInFlight = true;
    try {
      const response = await window.fetch(endpoint, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
      });
      if (!response.ok) return;
      const result = await response.json();
      if (Array.isArray(result.commands)) result.commands.forEach(handleControlCommand);
    } catch (_) {
      // The local Dock bridge may not be running; MiniChat alerts still work normally.
    } finally {
      controlPollInFlight = false;
    }
  }

  function startControlBridge() {
    if (!controlEndpoint('commands') || controlPollTimer !== null) return;
    reportControlStatus(latestControlState, latestRetryMs);
    pollControlCommands();
    controlPollTimer = window.setInterval(pollControlCommands, 1000);
    controlHeartbeatTimer = window.setInterval(() => reportControlStatus(latestControlState, latestRetryMs), 3000);
  }

  function setStatus(state, detail, retryMs) {
    latestControlState = state;
    latestRetryMs = Math.max(0, Number(retryMs) || 0);
    reportControlStatus(state, retryMs, state === 'stopped');
    const names = {
      demo: 'Демо · без Minichat',
      connecting: 'Подключение к Minichat…',
      connected: 'Minichat подключён',
      reconnecting: retryMs ? `Переподключение через ${Math.ceil(retryMs / 1000)} с` : 'Переподключение…',
      error: detail || 'Ошибка WebSocket',
      unsupported: detail || 'WebSocket недоступен',
      stopped: 'Соединение остановлено',
    };
    statusBox.dataset.state = state;
    statusBox.hidden = !(config.debug || config.status);
    statusLabel.textContent = names[state] || detail || state;
    const payload = { source: 'minichat-overlays', type: 'status', state, detail: detail || '', retryMs: retryMs || 0 };
    if (window.parent && window.parent !== window) window.parent.postMessage(payload, '*');
  }

  function setQueueStatus(pending) {
    queueLabel.textContent = pending > 0 ? `+${pending} в очереди` : '';
    if (currentCard) {
      const cardQueue = currentCard.querySelector('.alert-card__queue');
      if (cardQueue) cardQueue.textContent = pending > 0 ? `В очереди · ${pending}` : '';
    }
  }

  function setThemeFx(event) {
    const themeFx = window.ThemeFX;
    if (!themeFx || !themeFx._glue) return;
    themeFx._glue.vm = {
      EnableSound: config.sound && config.soundVolume > 0,
      SoundVolume: config.soundVolume || 70,
      SoundScheme: config.soundScheme,
      ShowConfetti: config.confetti,
      AccentColor: event.color || config.theme.accentColor,
      MaxFPS: 30,
      LightMode: false,
    };
    if (config.sound) themeFx.playSound(event.kind === 'donation' ? 'donation' : 'live');
    if (config.confetti) {
      const isDonation = event.kind === 'donation';
      themeFx.burst(isDonation ? 84 : 50, window.innerWidth * 0.5, window.innerHeight * 0.28);
    }
  }

  const queue = new Engine.AlertQueue({
    config,
    onShow: (event) => {
      renderEvent(event);
      setThemeFx(event);
    },
    onHide: () => {
      if (!currentCard) return;
      currentCard.classList.add('is-exiting');
    },
    onChange: (pending, active) => {
      setQueueStatus(pending);
      if (!active && currentCard && currentCard.classList.contains('is-exiting')) {
        currentCard.remove();
        currentCard = null;
      }
    },
  });

  function startSocket() {
    socket = new Engine.ReconnectingSocket({
      url: config.wsUrl,
      onData: (event) => queue.enqueue(event),
      onState: (state, detail, retryMs) => setStatus(state, detail, retryMs),
    });
    socket.start();
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || !event.data || event.data.source !== 'minichat-overlay-builder') return;
    if (event.data.type === 'test' && Engine.TYPE_ORDER.includes(event.data.kind)) {
      queue.enqueue(Engine.makeDemoEvent(event.data.kind, config.minAmount));
    } else if (event.data.type === 'clear') {
      queue.clear();
    }
  });

  applyTheme().then(() => {
    setStatus(config.demo ? 'demo' : 'connecting');
    if (!config.demo) {
      startSocket();
    } else if (config.preview || new URLSearchParams(window.location.search).get('demo') === '1') {
      window.setTimeout(() => queue.enqueue(Engine.makeDemoEvent('donation', config.minAmount)), 750);
    }
    startControlBridge();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ source: 'minichat-overlays', type: 'ready', theme: config.themeId }, '*');
    }
  });

  window.addEventListener('beforeunload', () => {
    if (controlPollTimer !== null) window.clearInterval(controlPollTimer);
    if (controlHeartbeatTimer !== null) window.clearInterval(controlHeartbeatTimer);
    controlPollTimer = null;
    controlHeartbeatTimer = null;
    if (socket) socket.stop();
    else reportControlStatus('stopped', 0, true);
    queue.destroy();
  });
})();
