(function () {
  'use strict';

  const Engine = window.MinichatOverlayEngine;
  const catalog = Array.isArray(window.MINICHAT_OVERLAY_THEMES) ? window.MINICHAT_OVERLAY_THEMES : [];
  const config = Engine.readConfig(window.location.search, catalog);
  const body = document.body;
  const root = document.documentElement;
  const stack = document.getElementById('alert-stack');
  const fundraiserWidget = document.getElementById('fundraiser-widget');
  const topDonorsWidget = document.getElementById('top-donors-widget');
  const topDonorsList = document.getElementById('top-donors-list');
  const statusBox = document.getElementById('connection-status');
  const statusLabel = statusBox.querySelector('.connection-status__label');
  const queueLabel = statusBox.querySelector('.connection-status__queue');
  const ambient = document.getElementById('ambient-layer');
  let currentCard = null;
  let socket = null;
  let controlPollTimer = null;
  let controlHeartbeatTimer = null;
  let topDonorsRefreshTimer = null;
  let controlPollInFlight = false;
  let latestControlState = 'connecting';
  let latestRetryMs = 0;
  let latestFundraiserState = null;
  const fundraiserProgress = new Engine.FundraiserProgress({
    current: config.fundraiserCurrent,
    currency: config.fundraiserCurrency,
    auto: config.fundraiserAuto,
  });
  const donorLeaderboard = new Engine.DonorLeaderboard();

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
    body.dataset.overlay = config.widgetType;
    root.dataset.overlay = config.widgetType;
    document.title = `Minichat — ${{ alerts: 'Уведомления', fundraiser: 'Сбор средств', 'top-donors': 'Топ донатеров' }[config.widgetType] || 'Уведомления'}`;
    body.dataset.fx = config.ambient ? '1' : '0';
    root.style.setProperty('--theme-accent', accent);
    root.style.setProperty('--theme-background', rgba(bg, opacity));
    root.style.setProperty('--theme-text', text);
    root.style.setProperty('--theme-font', theme.fontFamily || 'Arial, sans-serif');
    root.style.setProperty('--theme-radius', `${Math.max(0, Number(theme.borderRadius) || 0)}px`);
    root.style.setProperty('--theme-border-width', `${Math.max(0, Number(theme.borderWidth) || 0)}px`);
    root.style.setProperty('--alert-scale', String(config.alertScale || 1));
    root.style.setProperty('--alert-enter-scale', String((config.alertScale || 1) * 0.96));
    root.style.setProperty('--alert-exit-scale', String((config.alertScale || 1) * 0.98));
    stack.dataset.position = config.alertPosition || 'bottom';
    stack.dataset.align = config.alertAlign || 'center';
    fundraiserWidget.dataset.position = config.alertPosition || 'bottom';
    fundraiserWidget.dataset.align = config.alertAlign || 'center';
    topDonorsWidget.dataset.position = config.alertPosition || 'bottom';
    topDonorsWidget.dataset.align = config.alertAlign || 'center';
    stack.hidden = config.widgetType !== 'alerts';
    fundraiserWidget.hidden = config.widgetType !== 'fundraiser';
    topDonorsWidget.hidden = config.widgetType !== 'top-donors';
    applyFundraiserDesign();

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

  function formatGoalAmount(value) {
    const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Math.max(0, Number(value) || 0));
    const rawCurrency = String(config.fundraiserCurrencyInput || '').trim();
    const currency = config.fundraiserCurrencyDisplay === 'code' && /^[a-z]{3}$/i.test(rawCurrency)
      ? rawCurrency.toUpperCase()
      : config.fundraiserCurrency;
    return `${number} ${currency}`;
  }

  function formatFundraiserSummary(current, target, percent) {
    const currentText = formatGoalAmount(current);
    const targetText = formatGoalAmount(target);
    if (config.fundraiserValueFormat === 'amount') return currentText;
    if (config.fundraiserValueFormat === 'percent') return `${Math.round(percent)}%`;
    if (config.fundraiserValueFormat === 'amount-target-percent') return `${currentText} / ${targetText} (${Math.round(percent)}%)`;
    return `${currentText} / ${targetText}`;
  }

  function fundraiserCountdownText() {
    const remaining = Number(config.fundraiserDeadline) - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) return 'Срок сбора истёк';
    const totalMinutes = Math.ceil(remaining / 60000);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return `Осталось: ${days} д ${hours} ч`;
    if (hours > 0) return `Осталось: ${hours} ч ${minutes} мин`;
    return `Осталось: ${Math.max(1, minutes)} мин`;
  }

  function updateFundraiserCountdown() {
    const countdown = document.getElementById('fundraiser-countdown');
    if (!countdown) return;
    const visible = config.fundraiserCountdownMode === 'deadline' && config.fundraiserDeadline > 0;
    countdown.hidden = !visible;
    if (visible) countdown.textContent = fundraiserCountdownText();
  }

  function fontStack(key) {
    const stacks = {
      theme: 'var(--theme-font)',
      system: 'system-ui, sans-serif',
      arial: 'Arial, sans-serif',
      georgia: 'Georgia, serif',
      mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      trebuchet: '"Trebuchet MS", sans-serif',
    };
    return stacks[key] || stacks.theme;
  }

  function applyFundraiserDesign() {
    const card = fundraiserWidget.querySelector('.fundraiser-card');
    card.dataset.layout = config.fundraiserLayout;
    card.dataset.titlePosition = config.fundraiserTitlePosition;
    card.dataset.progressPosition = config.fundraiserProgressPosition;
    card.dataset.design = config.fundraiserDesign;
    card.dataset.panel = config.fundraiserPanel ? '1' : '0';
    card.style.setProperty('--goal-width', `${config.fundraiserWidth}px`);
    card.style.setProperty('--goal-title-align', config.fundraiserTitleAlign);

    if (config.fundraiserDesign === 'custom') {
      const panel = config.fundraiserPanel ? rgba(config.fundraiserPanelColor, config.fundraiserPanelOpacity / 100) : 'transparent';
      const cardBorderWidth = config.fundraiserCardBorder ? config.fundraiserCardBorderWidth : 0;
      const trackBorderWidth = config.fundraiserIndicatorBorder ? config.fundraiserIndicatorBorderWidth : 0;
      const fill = config.fundraiserGradient
        ? `linear-gradient(${config.fundraiserGradientAngle}deg, ${config.fundraiserFillColor}, ${config.fundraiserFillEndColor})`
        : config.fundraiserFillColor;
      card.style.setProperty('--goal-panel-background', panel);
      card.style.setProperty('--goal-card-border', `${cardBorderWidth}px solid ${config.fundraiserCardBorderColor}`);
      card.style.setProperty('--goal-card-radius', `${config.fundraiserCardRadius}px`);
      card.style.setProperty('--goal-card-clip', 'none');
      card.style.setProperty('--goal-card-shadow', config.fundraiserPanel ? '0 20px 60px rgba(0, 0, 0, 0.36)' : 'none');
      card.style.setProperty('--goal-title-font', fontStack(config.fundraiserTitleFont));
      card.style.setProperty('--goal-title-size', `${config.fundraiserTitleSize}px`);
      card.style.setProperty('--goal-title-weight', String(config.fundraiserTitleWeight));
      card.style.setProperty('--goal-title-color', config.fundraiserTitleColor);
      card.style.setProperty('--goal-title-align', config.fundraiserTitleAlign);
      card.style.setProperty('--goal-value-font', fontStack(config.fundraiserValueFont));
      card.style.setProperty('--goal-value-size', `${config.fundraiserValueSize}px`);
      card.style.setProperty('--goal-value-weight', String(config.fundraiserValueWeight));
      card.style.setProperty('--goal-value-color', config.fundraiserValueColor);
      card.style.setProperty('--goal-indicator-height', `${config.fundraiserIndicatorHeight}px`);
      card.style.setProperty('--goal-indicator-radius', `${config.fundraiserIndicatorRadius}px`);
      card.style.setProperty('--goal-track-border', `${trackBorderWidth}px solid ${config.fundraiserIndicatorBorderColor}`);
      card.style.setProperty('--goal-track-background', rgba(config.fundraiserTrackColor, config.fundraiserTrackOpacity / 100));
      card.style.setProperty('--goal-progress-fill', fill);
    } else {
      [
        '--goal-panel-background', '--goal-card-border', '--goal-card-radius', '--goal-card-clip', '--goal-card-shadow',
        '--goal-title-font', '--goal-title-size', '--goal-title-weight', '--goal-title-color',
        '--goal-value-font', '--goal-value-size', '--goal-value-weight', '--goal-value-color',
        '--goal-indicator-height', '--goal-indicator-radius', '--goal-track-border', '--goal-track-background', '--goal-progress-fill',
      ].forEach((property) => card.style.removeProperty(property));
    }
    updateFundraiserCountdown();
  }

  function fundraiserStorageKey() {
    return `minichat-fundraiser:${config.controlId || window.location.pathname}`;
  }

  function saveFundraiserProgress() {
    try {
      window.localStorage.setItem(fundraiserStorageKey(), JSON.stringify(fundraiserProgress.snapshot()));
    } catch (_) {}
  }

  function renderFundraiserProgress() {
    if (config.widgetType !== 'fundraiser') return;
    const target = Math.max(1, Number(config.fundraiserTarget) || 1);
    const percent = Math.max(0, Math.min(100, (fundraiserProgress.current / target) * 100));
    const roundedPercent = Math.round(percent);
    const summary = formatFundraiserSummary(fundraiserProgress.current, target, percent);
    const track = document.getElementById('fundraiser-track');
    track.setAttribute('aria-valuenow', String(roundedPercent));
    track.setAttribute('aria-valuetext', summary);
    document.getElementById('fundraiser-title').textContent = config.fundraiserTitle;
    document.getElementById('fundraiser-inline-value').textContent = summary;
    document.getElementById('fundraiser-summary').textContent = summary;
    document.getElementById('fundraiser-percent').textContent = `${roundedPercent}%`;
    document.getElementById('fundraiser-percent').hidden = config.fundraiserValueFormat.includes('percent');
    document.getElementById('fundraiser-fill').style.width = `${percent}%`;
    const note = fundraiserProgress.current >= target
      ? 'Цель достигнута — спасибо за поддержку!'
      : fundraiserProgress.lastDonor
        ? `Последний донат: ${fundraiserProgress.lastDonor}`
        : config.fundraiserAuto
          ? 'Новые донаты автоматически прибавляются к сбору'
          : 'Поддержи цель стрима';
    const noteElement = document.getElementById('fundraiser-note');
    noteElement.textContent = note;
    noteElement.hidden = !config.fundraiserShowNote;
    updateFundraiserCountdown();
    latestFundraiserState = {
      current: fundraiserProgress.current,
      target,
      seed: config.fundraiserCurrent,
      currency: config.fundraiserCurrency,
      auto: config.fundraiserAuto,
    };
    reportControlStatus(latestControlState, latestRetryMs);
  }

  function restoreFundraiserProgress() {
    try {
      const stored = JSON.parse(window.localStorage.getItem(fundraiserStorageKey()) || 'null');
      fundraiserProgress.restore(stored);
    } catch (_) {}
    saveFundraiserProgress();
    renderFundraiserProgress();
  }

  function setFundraiserCurrent(value, donor) {
    if (!fundraiserProgress.setCurrent(value, donor)) return false;
    saveFundraiserProgress();
    renderFundraiserProgress();
    return true;
  }

  function adjustFundraiser(amount, donor) {
    if (!fundraiserProgress.adjust(amount, donor)) return false;
    saveFundraiserProgress();
    renderFundraiserProgress();
    return true;
  }

  function countFundraiserDonation(event) {
    if (!fundraiserProgress.countDonation(event)) return;
    saveFundraiserProgress();
    renderFundraiserProgress();
  }

  function topDonorsStorageKey() {
    return `minichat-top-donors:${config.controlId || window.location.pathname}`;
  }

  function saveDonorLeaderboard() {
    try { window.localStorage.setItem(topDonorsStorageKey(), JSON.stringify(donorLeaderboard.snapshot())); } catch (_) {}
  }

  function restoreDonorLeaderboard() {
    try {
      const stored = JSON.parse(window.localStorage.getItem(topDonorsStorageKey()) || 'null');
      donorLeaderboard.restore(stored);
    } catch (_) {}
    saveDonorLeaderboard();
    renderTopDonors();
  }

  function renderTopDonors() {
    if (config.widgetType !== 'top-donors') return;
    const periodLabels = { day: '24 ЧАСА', week: '7 ДНЕЙ', month: '30 ДНЕЙ', all: 'ВСЁ ВРЕМЯ' };
    const entries = donorLeaderboard.ranking({
      period: config.topDonorsPeriod,
      currency: config.topDonorsCurrency,
      limit: config.topDonorsLimit,
    });
    topDonorsList.replaceChildren();
    entries.forEach((entry, index) => {
      const row = makeElement('li', 'top-donors-row');
      row.append(makeElement('span', 'top-donors-row__rank', String(index + 1).padStart(2, '0')));
      const identity = makeElement('span', 'top-donors-row__identity');
      identity.append(makeElement('span', 'top-donors-row__name', entry.name));
      identity.append(makeElement('span', 'top-donors-row__count', `${entry.donations} ${russianPlural(entry.donations, ['донат', 'доната', 'донатов'])}`));
      row.append(identity);
      const amount = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(entry.total);
      row.append(makeElement('strong', 'top-donors-row__total', `${amount} ${entry.currency}`));
      topDonorsList.append(row);
    });
    document.getElementById('top-donors-empty').hidden = entries.length > 0;
    document.getElementById('top-donors-period-label').textContent = periodLabels[config.topDonorsPeriod] || periodLabels.week;
  }

  function recordTopDonorDonation(event) {
    if (!donorLeaderboard.recordDonation(event)) return false;
    saveDonorLeaderboard();
    renderTopDonors();
    return true;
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
    const statusPayload = {
      controlId: config.controlId,
      state,
      retryMs: Math.max(0, Number(retryMs) || 0),
    };
    if (config.widgetType === 'fundraiser' && latestFundraiserState) statusPayload.fundraiser = latestFundraiserState;
    const payload = JSON.stringify(statusPayload);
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
    if (command.type === 'top-donors-reset') {
      if (config.widgetType !== 'top-donors') return;
      donorLeaderboard.clear();
      saveDonorLeaderboard();
      renderTopDonors();
      return;
    }
    if (command.type === 'top-donors-test') {
      if (config.widgetType !== 'top-donors') return;
      recordTopDonorDonation({
        provider: 'donationalerts', id: `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: 'donation', name: 'Тестовый донатер', amount: 1234, currency: config.topDonorsCurrency, createdAt: Date.now(),
      });
      return;
    }
    if (['fundraiser-adjust', 'fundraiser-set', 'fundraiser-reset'].includes(command.type)) {
      if (config.widgetType !== 'fundraiser') return;
      if (command.type === 'fundraiser-adjust') adjustFundraiser(command.amount);
      else if (command.type === 'fundraiser-set') setFundraiserCurrent(command.amount, '');
      else setFundraiserCurrent(config.fundraiserCurrent, '');
      return;
    }
    if (command.type === 'test' && Engine.TYPE_ORDER.includes(command.kind)) {
      queue.enqueue(Engine.makeDemoEvent(command.kind, config.minAmount));
      return;
    }
    if (command.type === 'testSound') {
      const themeFx = window.ThemeFX;
      if (!themeFx || !themeFx._glue || !config.sound || config.soundVolume <= 0) return;
      themeFx._glue.vm = {
        EnableSound: true,
        SoundVolume: config.soundVolume,
        SoundScheme: config.soundScheme,
      };
      themeFx.playSound('donation');
      return;
    }
    if (command.type === 'clear') {
      queue.clear();
      return;
    }
    if (command.type === 'reconnect') {
      if (config.demo) {
        setStatus('demo', 'Демо-режим не подключается к MiniChat');
      } else if (config.widgetType === 'top-donors') {
        renderTopDonors();
      } else if (socket) {
        socket.reconnect();
      } else {
        startSocket();
      }
    }
  }

  function deliverNormalizedEvent(event, source) {
    if (!event) return;
    if (config.widgetType === 'fundraiser') {
      countFundraiserDonation(event);
      return;
    }
    if (config.widgetType === 'top-donors') {
      if (source === 'provider') recordTopDonorDonation(event);
      return;
    }
    queue.enqueue(event);
  }

  function handleProviderEvent(raw) {
    if (!raw || typeof raw !== 'object') return;
    const donationProvider = ['donationalerts', 'donatepay'].includes(raw.provider) && raw.kind === 'donation';
    const streamProvider = raw.provider === 'twitch' && ['follow', 'subscription', 'giftSubscription', 'raid', 'reward', 'other'].includes(raw.kind);
    if (!donationProvider && !streamProvider) return;
    const event = Engine.normalizeRoutedEvent(raw, 'provider', {
      currency: config.widgetType === 'fundraiser' ? config.fundraiserCurrency : config.currency,
      ignoreMinichatDonations: config.ignoreMinichatDonations,
    });
    if (event) deliverNormalizedEvent(event, 'provider');
  }

  async function pollControlCommands() {
    const endpoint = controlEndpoint(`poll?controlId=${encodeURIComponent(config.controlId)}`);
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
      if (!config.demo && Array.isArray(result.events)) result.events.forEach(handleProviderEvent);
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
    statusBox.hidden = config.widgetType === 'top-donors' || !(config.debug || config.status);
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

  function handleSocketEvent(raw) {
    if (config.widgetType === 'top-donors') return;
    const event = Engine.normalizeRoutedEvent(raw, 'minichat', {
      currency: config.widgetType === 'fundraiser' ? config.fundraiserCurrency : config.currency,
      ignoreMinichatDonations: config.ignoreMinichatDonations,
    });
    if (event) deliverNormalizedEvent(event, 'minichat');
  }

  function startSocket() {
    socket = new Engine.ReconnectingSocket({
      url: config.wsUrl,
      onData: handleSocketEvent,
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
    if (config.widgetType === 'fundraiser') {
      restoreFundraiserProgress();
      if (config.fundraiserCountdownMode === 'deadline' && config.fundraiserDeadline > 0) {
        window.setInterval(updateFundraiserCountdown, 30000);
      }
    } else if (config.widgetType === 'top-donors') {
      restoreDonorLeaderboard();
      topDonorsRefreshTimer = window.setInterval(renderTopDonors, 60000);
    }
    setStatus(config.demo ? 'demo' : (config.widgetType === 'top-donors' ? 'connected' : 'connecting'));
    if (!config.demo && config.widgetType !== 'top-donors') {
      startSocket();
    } else if (config.widgetType === 'alerts' && (config.preview || new URLSearchParams(window.location.search).get('demo') === '1')) {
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
    if (topDonorsRefreshTimer !== null) window.clearInterval(topDonorsRefreshTimer);
    controlPollTimer = null;
    controlHeartbeatTimer = null;
    topDonorsRefreshTimer = null;
    if (socket) socket.stop();
    else reportControlStatus('stopped', 0, true);
    queue.destroy();
  });
})();
