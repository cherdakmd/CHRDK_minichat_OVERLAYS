(function () {
  'use strict';

  const Engine = window.MinichatOverlayEngine;
  const ThemeCatalog = window.MinichatOverlayThemeCatalog;
  const themes = Array.isArray(window.MINICHAT_OVERLAY_THEMES) ? window.MINICHAT_OVERLAY_THEMES : [];
  const themeGrid = document.getElementById('theme-grid');
  const themeSearch = document.getElementById('theme-search');
  const themeCount = document.getElementById('theme-count');
  const themeSearchStatus = document.getElementById('theme-search-status');
  const previewFrame = document.getElementById('preview-frame');
  const previewStage = document.getElementById('preview-stage');
  const obsUrlOutput = document.getElementById('obs-url');
  const previewThemeName = document.getElementById('preview-theme-name');
  const previewSwatch = document.getElementById('preview-swatch');
  const previewStatus = document.getElementById('preview-status');
  const previewStatusDot = document.getElementById('preview-status-dot');
  const openPreview = document.getElementById('open-preview');
  const openPreviewLabel = document.getElementById('open-preview-label');
  const previewModeButtons = Array.from(document.querySelectorAll('[data-preview-mode]'));
  const previewActionEyebrow = document.getElementById('preview-action-eyebrow');
  const previewActionTitle = document.getElementById('preview-action-title');
  const previewModeNote = document.getElementById('preview-mode-note');
  const testButtons = document.getElementById('test-buttons');
  const fundraiserPreviewFields = document.getElementById('fundraiser-preview-fields');
  const wsInput = document.getElementById('ws-url');
  const wsHint = document.getElementById('ws-hint');
  const customColors = new Set();
  let selectedTheme = themes[0] || { id: 'Neon', name: 'Neon', accentColor: '#FF3EF0', backgroundColor: '#080C1E' };
  let previewReady = false;
  let pendingTests = [];
  let previewTimer = null;
  let customSoundScheme = false;
  let previewMode = 'alerts';
  const previewFundraiserId = `preview-fundraiser-${Math.random().toString(36).slice(2, 12)}`;

  const soundByTheme = {
    Neon: 'crystal', CRT: 'spooky', Space: 'crystal', Cyberpunk: 'retro', Arcade: 'retro', Matrix: 'retro',
  };

  const TYPE_NAMES = {
    donation: 'Донат',
    subscription: 'Подписка',
    giftSubscription: 'Подарочная подписка',
    follow: 'Фоллоу',
    raid: 'Рейд',
    reward: 'Награда',
    other: 'Другие Live-события',
  };

  const byId = (id) => document.getElementById(id);

  function safeColor(value, fallback) {
    return Engine.validColor(value) || fallback;
  }

  function getTheme(id) {
    return themes.find((theme) => theme.id === id) || selectedTheme;
  }

  function defaultTypeColor(kind, theme) {
    return Engine.eventColor({ kind }, { theme, typeColors: {} });
  }

  function renderThemes() {
    const query = themeSearch.value.trim();
    const filteredThemes = ThemeCatalog.search(themes, query);
    themeCount.textContent = String(themes.length);
    themeSearchStatus.hidden = !query && themes.length > 0;
    if (!themes.length) {
      themeSearchStatus.textContent = 'Каталог тем не загружен.';
      themeSearchStatus.hidden = false;
    } else if (query && filteredThemes.length === 0) {
      themeSearchStatus.textContent = 'Ничего не найдено. Попробуйте другой запрос.';
    } else if (query) {
      themeSearchStatus.textContent = `Показано ${filteredThemes.length} из ${themes.length} тем.`;
    } else {
      themeSearchStatus.textContent = '';
    }

    themeGrid.replaceChildren();
    filteredThemes.forEach((theme) => {
      const index = themes.indexOf(theme);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'theme-option';
      button.dataset.theme = theme.id;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', theme.id === selectedTheme.id ? 'true' : 'false');
      button.style.setProperty('--theme-color', safeColor(theme.accentColor, '#84f2cd'));
      const iconWrap = document.createElement('span');
      iconWrap.className = 'theme-icon-wrap';
      if (theme.icon) {
        const image = document.createElement('img');
        image.src = theme.icon;
        image.alt = '';
        image.loading = 'lazy';
        image.onerror = () => {
          image.remove();
          const fallback = document.createElement('span');
          fallback.className = 'theme-icon-fallback';
          fallback.textContent = String(index + 1).padStart(2, '0');
          iconWrap.append(fallback);
        };
        iconWrap.append(image);
      } else {
        const fallback = document.createElement('span');
        fallback.className = 'theme-icon-fallback';
        fallback.textContent = String(index + 1).padStart(2, '0');
        iconWrap.append(fallback);
      }
      const copy = document.createElement('span');
      copy.className = 'theme-option-copy';
      const name = document.createElement('span');
      name.className = 'theme-option-name';
      name.textContent = theme.name;
      const description = document.createElement('span');
      description.className = 'theme-option-desc';
      description.textContent = theme.description || 'Стиль Minichat';
      copy.append(name, description);
      const mark = document.createElement('span');
      mark.className = 'theme-selected-mark';
      button.append(iconWrap, copy, mark);
      button.addEventListener('click', () => selectTheme(theme.id));
      themeGrid.append(button);
    });
    updateThemeButtons();
  }

  function renderTypeCustomizations() {
    const host = byId('type-customizations');
    host.replaceChildren();
    Engine.TYPE_ORDER.forEach((kind) => {
      const row = document.createElement('label');
      row.className = 'type-custom-row';
      const name = document.createElement('span');
      name.className = 'type-custom-name';
      name.textContent = TYPE_NAMES[kind] || kind;
      const color = document.createElement('input');
      color.type = 'color';
      color.value = defaultTypeColor(kind, selectedTheme);
      color.dataset.kindColor = kind;
      color.setAttribute('aria-label', `Цвет события: ${TYPE_NAMES[kind] || kind}`);
      const durationWrap = document.createElement('span');
      durationWrap.className = 'type-duration-wrap';
      const duration = document.createElement('input');
      duration.type = 'number';
      duration.min = '2';
      duration.max = '30';
      duration.step = '1';
      duration.placeholder = '—';
      duration.dataset.kindDuration = kind;
      duration.setAttribute('aria-label', `Длительность события: ${TYPE_NAMES[kind] || kind}, секунд`);
      durationWrap.append(duration);
      color.addEventListener('input', () => {
        customColors.add(kind);
        updatePreviewTheme();
        scheduleUpdate();
      });
      duration.addEventListener('input', scheduleUpdate);
      row.append(name, color, durationWrap);
      host.append(row);
    });
  }

  function updateThemeButtons() {
    const buttons = Array.from(themeGrid.querySelectorAll('.theme-option'));
    const selected = buttons.find((button) => button.dataset.theme === selectedTheme.id);
    const focusTarget = selected || buttons[0];
    buttons.forEach((button) => {
      const active = button.dataset.theme === selectedTheme.id;
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.tabIndex = button === focusTarget ? 0 : -1;
    });
  }

  function updatePreviewTheme() {
    previewThemeName.textContent = selectedTheme.name || selectedTheme.id;
    previewSwatch.style.background = safeColor(selectedTheme.accentColor, '#84f2cd');
    previewSwatch.style.color = safeColor(selectedTheme.accentColor, '#84f2cd');
    document.documentElement.style.setProperty('--selected-theme-color', safeColor(selectedTheme.accentColor, '#84f2cd'));
    document.querySelectorAll('[data-kind-color]').forEach((input) => {
      const kind = input.dataset.kindColor;
      if (!customColors.has(kind)) input.value = defaultTypeColor(kind, selectedTheme);
    });
  }

  function selectTheme(themeId) {
    selectedTheme = getTheme(themeId);
    if (!customSoundScheme && soundByTheme[selectedTheme.id]) byId('sound-scheme').value = soundByTheme[selectedTheme.id];
    updateThemeButtons();
    updatePreviewTheme();
    scheduleUpdate();
  }

  function setPreviewMode(mode) {
    previewMode = mode === 'fundraiser' ? 'fundraiser' : 'alerts';
    const isFundraiser = previewMode === 'fundraiser';
    previewModeButtons.forEach((button) => {
      const active = button.dataset.previewMode === previewMode;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.classList.toggle('is-active', active);
    });
    testButtons.hidden = isFundraiser;
    fundraiserPreviewFields.hidden = !isFundraiser;
    previewActionEyebrow.textContent = isFundraiser ? 'FUNDRAISER PREVIEW' : 'INTERACTION TEST';
    previewActionTitle.textContent = isFundraiser ? 'Проверить прогресс сбора' : 'Отправить тестовый алерт';
    previewModeNote.textContent = isFundraiser ? 'отдельный Browser Source · без MiniChat' : 'без подключения к MiniChat';
    openPreviewLabel.textContent = isFundraiser ? 'Открыть сбор отдельно' : 'Открыть оверлей отдельно';
    pendingTests = [];
    previewStatus.textContent = isFundraiser ? 'Загружаем демо-цель…' : 'Загружаем предпросмотр…';
    scheduleUpdate();
  }

  function socketInputValid(value) {
    try {
      const url = new URL(value.trim());
      return (url.protocol === 'ws:' || url.protocol === 'wss:') && !url.username && !url.password;
    } catch (_) {
      return false;
    }
  }

  function selectedTypes() {
    return Array.from(document.querySelectorAll('#event-types input[type="checkbox"]:checked')).map((input) => input.value);
  }

  function getParams(preview) {
    const params = new URLSearchParams();
    const fundraiserPreview = preview && previewMode === 'fundraiser';
    params.set('type', fundraiserPreview ? 'fundraiser' : 'alerts');
    params.set('theme', selectedTheme.id);
    params.set('ws', Engine.validSocketUrl(wsInput.value.trim()));
    params.set('min', String(Math.max(0, Number(byId('minimum').value) || 0)));
    params.set('duration', String(Number(byId('duration').value) || 6));
    params.set('types', selectedTypes().join(','));
    params.set('sound', byId('sound-enabled').checked ? '1' : '0');
    params.set('soundScheme', byId('sound-scheme').value);
    params.set('confetti', byId('confetti-enabled').checked ? '1' : '0');
    params.set('fx', byId('ambient-enabled').checked ? '1' : '0');
    params.set('demo', preview || byId('demo-mode').checked ? '1' : '0');
    if (preview) {
      params.set('preview', '1');
      params.set('debug', fundraiserPreview ? '0' : '1');
    }
    if (fundraiserPreview) {
      const targetValue = Number(byId('preview-goal-target').value);
      const currentValue = Number(byId('preview-goal-current').value);
      params.set('goalTitle', byId('preview-goal-title').value.trim() || 'Цель стрима');
      params.set('goalTarget', String(Math.max(1, Math.min(1000000000, Number.isFinite(targetValue) ? targetValue : 100000))));
      params.set('goalCurrent', String(Math.max(0, Math.min(1000000000, Number.isFinite(currentValue) ? currentValue : 0))));
      params.set('goalCurrency', byId('preview-goal-currency').value.trim().slice(0, 8) || '₽');
      params.set('goalAuto', '0');
      params.set('controlId', previewFundraiserId);
      params.set('status', '0');
    }

    document.querySelectorAll('[data-kind-color]').forEach((input) => {
      const kind = input.dataset.kindColor;
      const fallback = defaultTypeColor(kind, selectedTheme);
      if (safeColor(input.value, fallback).toLowerCase() !== fallback.toLowerCase()) {
        params.set(`color${kind.charAt(0).toUpperCase()}${kind.slice(1)}`, input.value);
      }
    });
    document.querySelectorAll('[data-kind-duration]').forEach((input) => {
      if (input.value !== '') params.set(`duration${input.dataset.kindDuration.charAt(0).toUpperCase()}${input.dataset.kindDuration.slice(1)}`, String(Math.max(2, Math.min(30, Number(input.value) || 6))));
    });
    return params;
  }

  function overlayUrl(preview) {
    const url = new URL('overlay.html', window.location.href);
    url.search = getParams(preview).toString();
    return url.href;
  }

  function validateSocketField() {
    const valid = socketInputValid(wsInput.value);
    wsInput.setAttribute('aria-invalid', valid ? 'false' : 'true');
    if (valid) {
      wsHint.innerHTML = 'Подключение по <code>ws://</code> или защищённому <code>wss://</code>.';
    } else {
      wsHint.textContent = 'Укажите корректный адрес WebSocket, например ws://localhost:4848/Chat';
    }
    return valid;
  }

  function resizePreviewFrame() {
    const scale = Math.max(0.1, Math.min(1, previewStage.clientWidth / 1920));
    previewStage.style.setProperty('--preview-scale', String(scale));
    previewFrame.style.transform = `scale(${scale})`;
  }

  function updatePreview() {
    previewReady = false;
    resizePreviewFrame();
    const liveUrl = overlayUrl(false);
    const previewUrl = overlayUrl(true);
    obsUrlOutput.textContent = liveUrl;
    obsUrlOutput.dataset.fullUrl = liveUrl;
    previewFrame.src = previewUrl;
    openPreview.href = previewUrl;
    byId('copy-url').disabled = !validateSocketField();
  }

  function scheduleUpdate() {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(updatePreview, 220);
  }

  function flushTests() {
    if (previewMode !== 'alerts') {
      pendingTests = [];
      return;
    }
    if (!previewReady || !previewFrame.contentWindow) return;
    const tests = pendingTests.slice();
    pendingTests = [];
    tests.forEach((kind) => {
      previewFrame.contentWindow.postMessage({ source: 'minichat-overlay-builder', type: 'test', kind }, '*');
    });
  }

  function sendTest(kind) {
    if (previewMode !== 'alerts' || !Engine.TYPE_ORDER.includes(kind)) return;
    if (!previewReady || !previewFrame.contentWindow) {
      pendingTests.push(kind);
      previewStatus.textContent = 'Предпросмотр загружается, тест будет отправлен…';
      return;
    }
    previewFrame.contentWindow.postMessage({ source: 'minichat-overlay-builder', type: 'test', kind }, '*');
  }

  function previewReadyText() {
    return previewMode === 'fundraiser'
      ? 'Демо-сбор активен · MiniChat не подключается'
      : 'Демо-режим · тестовые события доступны';
  }

  function statusText(state) {
    const labels = {
      demo: previewMode === 'fundraiser' ? 'Демо-сбор активен · API не нужен' : 'Демо-режим активен · API не нужен',
      connecting: 'Проверяем соединение…',
      connected: 'Minichat подключён',
      reconnecting: 'Ожидаем Minichat и переподключаемся',
      error: 'Нет соединения · предпросмотр остаётся доступен',
      unsupported: 'WebSocket недоступен в этом браузере',
      stopped: 'Соединение остановлено',
    };
    return labels[state] || 'Предпросмотр готов';
  }

  async function copyUrl() {
    const value = obsUrlOutput.dataset.fullUrl || obsUrlOutput.textContent;
    const feedback = byId('copy-feedback');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const temporary = document.createElement('textarea');
        temporary.value = value;
        temporary.setAttribute('readonly', '');
        temporary.style.position = 'fixed';
        temporary.style.left = '-9999px';
        document.body.append(temporary);
        temporary.select();
        const copied = document.execCommand('copy');
        temporary.remove();
        if (!copied) throw new Error('Clipboard copy is not available');
      }
      feedback.textContent = 'Ссылка скопирована. Добавьте её в Browser Source в OBS.';
      feedback.dataset.state = 'success';
    } catch (_) {
      feedback.textContent = 'Не удалось скопировать автоматически — выделите ссылку и скопируйте вручную.';
      feedback.dataset.state = 'error';
    }
    window.setTimeout(() => {
      feedback.textContent = 'Уведомления: 1920 × 1080 · сбор средств добавляется отдельным Browser Source через Dock.';
      feedback.dataset.state = '';
    }, 3500);
  }

  renderThemes();
  themeSearch.addEventListener('input', renderThemes);
  renderTypeCustomizations();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resizePreviewFrame).observe(previewStage);
  window.addEventListener('resize', resizePreviewFrame);
  updateThemeButtons();
  updatePreviewTheme();

  byId('duration').addEventListener('input', () => {
    byId('duration-output').textContent = `${byId('duration').value} с`;
    scheduleUpdate();
  });
  byId('sound-scheme').addEventListener('change', () => {
    customSoundScheme = true;
    scheduleUpdate();
  });
  byId('copy-url').addEventListener('click', copyUrl);
  previewModeButtons.forEach((button) => {
    button.addEventListener('click', () => setPreviewMode(button.dataset.previewMode));
  });
  ['preview-goal-title', 'preview-goal-current', 'preview-goal-target', 'preview-goal-currency'].forEach((id) => {
    byId(id).addEventListener('input', scheduleUpdate);
    byId(id).addEventListener('change', scheduleUpdate);
  });
  byId('test-buttons').addEventListener('click', (event) => {
    const button = event.target.closest('[data-test-kind]');
    if (button) sendTest(button.dataset.testKind);
  });

  [
    'minimum', 'ws-url', 'demo-mode', 'sound-enabled', 'confetti-enabled', 'ambient-enabled',
  ].forEach((id) => byId(id).addEventListener('input', scheduleUpdate));
  ['minimum', 'ws-url', 'demo-mode', 'sound-enabled', 'confetti-enabled', 'ambient-enabled'].forEach((id) => byId(id).addEventListener('change', scheduleUpdate));
  document.querySelectorAll('#event-types input[type="checkbox"]').forEach((input) => input.addEventListener('change', scheduleUpdate));

  previewFrame.addEventListener('load', () => {
    previewReady = true;
    previewStatus.textContent = previewReadyText();
    flushTests();
  });

  window.addEventListener('message', (event) => {
    if (event.source !== previewFrame.contentWindow || !event.data || event.data.source !== 'minichat-overlays') return;
    if (event.data.type === 'ready') {
      previewReady = true;
      previewStatus.textContent = previewReadyText();
      flushTests();
    }
    if (event.data.type === 'status') {
      previewStatus.textContent = statusText(event.data.state);
      previewStatusDot.dataset.state = event.data.state;
    }
  });

  updatePreview();
})();
