(function () {
  'use strict';

  const Engine = window.MinichatOverlayEngine;
  const themes = Array.isArray(window.MINICHAT_OVERLAY_THEMES) ? window.MINICHAT_OVERLAY_THEMES : [];
  const EVENT_LABELS = {
    donation: 'Донат', subscription: 'Подписка', giftSubscription: 'Подарок',
    follow: 'Фоллоу', raid: 'Рейд', reward: 'Награда', other: 'Другие Live-события',
  };
  const byId = (id) => document.getElementById(id);
  const state = { connected: false, sourceName: '', sourceUrl: '', controlId: '', pollTimer: null };
  const hostIsLocal = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname.replace(/^\[|\]$/g, '').toLowerCase());

  function setMessage(element, text, kind) {
    element.textContent = text;
    element.dataset.state = kind || '';
  }

  function setPill(element, stateName, label) {
    element.dataset.state = stateName;
    element.querySelector('span').textContent = label;
  }

  async function api(path, options) {
    const config = Object.assign({ method: 'GET', cache: 'no-store', credentials: 'same-origin' }, options || {});
    if (config.body && typeof config.body !== 'string') {
      config.headers = Object.assign({}, config.headers || {}, { 'Content-Type': 'application/json' });
      config.body = JSON.stringify(config.body);
    }
    const response = await fetch(path, config);
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(data.error || `Запрос не выполнен (${response.status}).`);
    return data;
  }

  function setObsConnected(connected, detail) {
    state.connected = Boolean(connected);
    const pill = byId('obs-state-pill');
    setPill(pill, state.connected ? 'connected' : (detail ? 'error' : 'disconnected'), state.connected ? 'OBS подключён' : 'Не подключено');
    byId('obs-connect').hidden = state.connected;
    byId('obs-disconnect').hidden = !state.connected;
    byId('overlay-source').disabled = !state.connected;
    byId('refresh-sources').disabled = !state.connected;
    if (!state.connected) {
      byId('overlay-controls').hidden = true;
      if (state.pollTimer) clearInterval(state.pollTimer);
      state.pollTimer = null;
      byId('overlay-source').replaceChildren(new Option('Сначала подключите OBS', ''));
      state.sourceName = '';
      state.sourceUrl = '';
      state.controlId = '';
      setPill(byId('module-state-pill'), 'offline', 'Нет источника');
      setMessage(byId('module-detail'), 'Подключите OBS и выберите Browser Source с overlay.html.', '');
    }
    if (detail) setMessage(byId('obs-message'), detail, 'error');
  }

  function validateSocketUrl(value) {
    try {
      const url = new URL(String(value || '').trim());
      return (url.protocol === 'ws:' || url.protocol === 'wss:') && !url.username && !url.password;
    } catch (_) {
      return false;
    }
  }

  function makeControlId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return `mc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }

  function booleanParam(params, name, fallback) {
    if (!params.has(name)) return fallback;
    return !['0', 'false', 'off', 'no'].includes(String(params.get(name)).toLowerCase());
  }

  function addThemeOptions() {
    const select = byId('theme-select');
    select.replaceChildren();
    themes.forEach((theme) => {
      const option = document.createElement('option');
      option.value = theme.id;
      option.textContent = theme.name || theme.id;
      select.append(option);
    });
  }

  function fillSettings(urlValue) {
    const url = new URL(urlValue);
    const params = url.searchParams;
    const selectedTheme = themes.some((theme) => theme.id === params.get('theme')) ? params.get('theme') : (themes[0] && themes[0].id) || 'Neon';
    byId('theme-select').value = selectedTheme;
    byId('overlay-ws-url').value = params.get('ws') || Engine.DEFAULT_WS;
    byId('minimum').value = String(Math.max(0, Number(params.get('min')) || 0));
    const duration = Math.max(2, Math.min(30, Number(params.get('duration')) || 6));
    byId('duration').value = String(duration);
    byId('duration-output').textContent = `${duration} с`;
    const enabled = params.has('types')
      ? new Set(String(params.get('types')).split(',').map((kind) => kind.trim()))
      : new Set(Engine.TYPE_ORDER);
    document.querySelectorAll('.event-grid input[type="checkbox"]').forEach((input) => {
      input.checked = enabled.has(input.value);
    });
    byId('sound-enabled').checked = booleanParam(params, 'sound', true);
    byId('sound-scheme').value = ['classic', 'retro', 'bubble', 'crystal', 'spooky'].includes(params.get('soundScheme')) ? params.get('soundScheme') : 'classic';
    byId('confetti-enabled').checked = booleanParam(params, 'confetti', true);
    byId('ambient-enabled').checked = booleanParam(params, 'fx', false);
    byId('status-enabled').checked = booleanParam(params, 'status', booleanParam(params, 'debug', true));
    byId('demo-enabled').checked = booleanParam(params, 'demo', false);
  }

  function renderModuleStatus(result) {
    const now = Date.now();
    const status = result && result.status;
    const fresh = status && now - Number(status.updatedAt) <= 10000;
    const pill = byId('module-state-pill');
    if (!fresh) {
      setPill(pill, 'offline', 'Нет связи с модулем');
      setMessage(byId('module-detail'), 'Источник выбран, но он пока не передал статус. Убедитесь, что Browser Source включён и не закрыт в OBS.', '');
      return;
    }
    const labels = {
      demo: ['demo', 'Демо-режим'],
      connecting: ['connecting', 'Подключается…'],
      connected: ['connected', 'Модуль подключён'],
      reconnecting: ['reconnecting', 'Переподключение…'],
      error: ['error', 'Нет соединения'],
      unsupported: ['error', 'WebSocket недоступен'],
      stopped: ['offline', 'Остановлен'],
    };
    const [stateName, label] = labels[status.state] || ['offline', 'Неизвестный статус'];
    setPill(pill, stateName, label);
    const age = Math.max(0, Math.floor((now - Number(status.updatedAt)) / 1000));
    const retry = status.retryMs ? ` · повтор через ${Math.ceil(status.retryMs / 1000)} с` : '';
    setMessage(byId('module-detail'), `Источник «${state.sourceName}» · обновлено ${age} с назад${retry}`, status.state === 'error' ? 'error' : '');
  }

  async function pollModuleStatus() {
    if (!state.controlId || !state.connected) return;
    try {
      const result = await api(`/api/control/status?controlId=${encodeURIComponent(state.controlId)}`);
      renderModuleStatus(result);
    } catch (_) {
      setPill(byId('module-state-pill'), 'offline', 'Статус недоступен');
      setMessage(byId('module-detail'), 'Локальный мост недоступен. Перезапустите obs-panel-server.', 'error');
    }
  }

  function startModulePolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    if (!state.controlId) return;
    pollModuleStatus();
    state.pollTimer = setInterval(pollModuleStatus, 2000);
  }

  async function applyUrl(urlValue, successMessage) {
    if (!state.sourceName) throw new Error('Сначала выберите Browser Source.');
    const result = await api('/api/obs/source/apply', {
      method: 'POST',
      body: { inputName: state.sourceName, url: urlValue },
    });
    state.sourceUrl = result.url;
    setMessage(byId('settings-message'), successMessage || 'Настройки применены к Browser Source.', 'success');
    window.setTimeout(pollModuleStatus, 900);
    return result;
  }

  async function loadSource(inputName) {
    if (!inputName) return;
    byId('overlay-controls').hidden = true;
    setPill(byId('module-state-pill'), 'connecting', 'Читаем источник…');
    try {
      const source = await api(`/api/obs/source?name=${encodeURIComponent(inputName)}`);
      state.sourceName = source.inputName;
      let url = new URL(source.url);
      let controlId = url.searchParams.get('controlId');
      const validControlId = /^[A-Za-z0-9_-]{8,64}$/.test(controlId || '');
      const localControlUrl = window.location.origin;
      const needsBridgeUpdate = !validControlId
        || url.searchParams.get('controlUrl') !== localControlUrl
        || (!url.searchParams.has('status') && !url.searchParams.has('debug'));
      if (!validControlId) {
        controlId = makeControlId();
        url.searchParams.set('controlId', controlId);
      }
      if (needsBridgeUpdate) {
        url.searchParams.set('controlUrl', localControlUrl);
        if (!url.searchParams.has('status') && !url.searchParams.has('debug')) url.searchParams.set('status', '1');
        await applyUrl(url.href, 'Оверлей подключён к локальному мосту OBS Dock.');
        url = new URL(state.sourceUrl);
      } else {
        state.sourceUrl = url.href;
      }
      state.controlId = controlId;
      fillSettings(state.sourceUrl);
      byId('overlay-controls').hidden = false;
      setMessage(byId('settings-message'), 'Выберите настройки и примените их в OBS.', '');
      setPill(byId('module-state-pill'), 'connecting', 'Ждём ответ оверлея…');
      setMessage(byId('module-detail'), `Источник «${state.sourceName}» выбран.`, '');
      startModulePolling();
    } catch (error) {
      state.sourceName = '';
      state.sourceUrl = '';
      state.controlId = '';
      byId('overlay-controls').hidden = true;
      setPill(byId('module-state-pill'), 'error', 'Не удалось открыть источник');
      setMessage(byId('module-detail'), error.message, 'error');
    }
  }

  async function refreshSources(preferredName) {
    if (!state.connected) return;
    const select = byId('overlay-source');
    const previous = preferredName || select.value || state.sourceName;
    try {
      const result = await api('/api/obs/sources');
      const sources = Array.isArray(result.sources) ? result.sources : [];
      select.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = sources.length ? 'Выберите Browser Source…' : 'Оверлеи не найдены';
      select.append(placeholder);
      sources.forEach((source) => {
        const option = document.createElement('option');
        option.value = source.inputName;
        option.textContent = source.inputName;
        select.append(option);
      });
      select.disabled = false;
      byId('refresh-sources').disabled = false;
      if (!sources.length) {
        state.sourceName = '';
        state.sourceUrl = '';
        state.controlId = '';
        byId('overlay-controls').hidden = true;
        setPill(byId('module-state-pill'), 'offline', 'Нет источника');
        if (state.pollTimer) clearInterval(state.pollTimer);
        state.pollTimer = null;
        setMessage(byId('module-detail'), 'Не найден Browser Source с overlay.html. Добавьте источник вручную в OBS и нажмите «Обновить список Browser Source».', '');
        return;
      }
      const selected = sources.find((source) => source.inputName === previous) || sources[0];
      select.value = selected.inputName;
      await loadSource(selected.inputName);
    } catch (error) {
      setMessage(byId('obs-message'), error.message, 'error');
    }
  }

  function buildSettingsUrl() {
    if (!state.sourceUrl || !state.controlId) throw new Error('Сначала выберите Browser Source.');
    if (!validateSocketUrl(byId('overlay-ws-url').value)) throw new Error('Укажите корректный ws:// или wss:// адрес MiniChat.');
    const url = new URL(state.sourceUrl);
    const params = url.searchParams;
    const min = Math.max(0, Math.min(1000000000, Number(byId('minimum').value) || 0));
    const duration = Math.max(2, Math.min(30, Number(byId('duration').value) || 6));
    params.set('type', 'alerts');
    params.set('theme', byId('theme-select').value || 'Neon');
    params.set('ws', byId('overlay-ws-url').value.trim());
    params.set('min', String(min));
    params.set('duration', String(duration));
    params.set('types', Array.from(document.querySelectorAll('.event-grid input[type="checkbox"]:checked')).map((input) => input.value).join(','));
    params.set('sound', byId('sound-enabled').checked ? '1' : '0');
    params.set('soundScheme', byId('sound-scheme').value);
    params.set('confetti', byId('confetti-enabled').checked ? '1' : '0');
    params.set('fx', byId('ambient-enabled').checked ? '1' : '0');
    params.set('status', byId('status-enabled').checked ? '1' : '0');
    params.delete('debug');
    params.set('demo', byId('demo-enabled').checked ? '1' : '0');
    params.set('controlId', state.controlId);
    params.set('controlUrl', window.location.origin);
    return url.href;
  }

  async function applySettings() {
    const button = byId('apply-settings');
    button.disabled = true;
    try {
      await applyUrl(buildSettingsUrl(), 'Настройки применены; Browser Source обновлён.');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  async function sendCommand(command) {
    if (!state.controlId) throw new Error('У источника ещё нет ID управления.');
    await api('/api/control/command', { method: 'POST', body: { controlId: state.controlId, command } });
  }

  async function refreshObsStatus() {
    try {
      const status = await api('/api/obs/status');
      if (status.connected !== state.connected) {
        setObsConnected(status.connected);
        if (status.connected) await refreshSources();
      }
      if (!status.connected && status.state === 'error' && status.error) setMessage(byId('obs-message'), status.error, 'error');
    } catch (_) {
      setObsConnected(false, 'Локальная панель недоступна. Запустите npm run obs-panel.');
    }
  }

  addThemeOptions();
  byId('duration').addEventListener('input', () => {
    byId('duration-output').textContent = `${byId('duration').value} с`;
  });
  byId('obs-connect').addEventListener('click', async () => {
    const button = byId('obs-connect');
    button.disabled = true;
    setPill(byId('obs-state-pill'), 'connecting', 'Подключаемся…');
    setMessage(byId('obs-message'), 'Устанавливаем соединение с OBS WebSocket…', '');
    try {
      const result = await api('/api/obs/connect', {
        method: 'POST',
        body: { port: Number(byId('obs-port').value) || 4455, password: byId('obs-password').value },
      });
      byId('obs-password').value = '';
      setObsConnected(true);
      const version = result.obsVersion ? ` · OBS ${result.obsVersion}` : '';
      setMessage(byId('obs-message'), `Подключено к OBS WebSocket${version}. Пароль не сохранён.`, 'success');
      await refreshSources();
    } catch (error) {
      setObsConnected(false, error.message);
    } finally {
      button.disabled = false;
    }
  });
  byId('obs-disconnect').addEventListener('click', async () => {
    try { await api('/api/obs/disconnect', { method: 'POST', body: {} }); } catch (_) {}
    setObsConnected(false);
    setMessage(byId('obs-message'), 'Подключение к OBS закрыто.', '');
  });
  byId('overlay-source').addEventListener('change', () => loadSource(byId('overlay-source').value));
  byId('refresh-sources').addEventListener('click', () => refreshSources());
  byId('apply-settings').addEventListener('click', applySettings);
  byId('test-buttons').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-test-kind]');
    if (!button) return;
    try {
      await sendCommand({ type: 'test', kind: button.dataset.testKind });
      setMessage(byId('settings-message'), `Тест «${EVENT_LABELS[button.dataset.testKind] || button.dataset.testKind}» отправлен в оверлей.`, 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });
  byId('reconnect-overlay').addEventListener('click', async () => {
    try {
      await sendCommand({ type: 'reconnect' });
      setMessage(byId('settings-message'), 'Команда переподключения отправлена.', 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });
  byId('clear-queue').addEventListener('click', async () => {
    try {
      await sendCommand({ type: 'clear' });
      setMessage(byId('settings-message'), 'Команда очистки очереди отправлена.', 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });

  if (!hostIsLocal) {
    byId('obs-connect').disabled = true;
    byId('obs-port').disabled = true;
    byId('obs-password').disabled = true;
    setMessage(byId('obs-message'), 'Предпросмотр не может подключиться к твоему OBS. Запусти npm run obs-panel на компьютере с OBS и открой локальный Dock URL.', 'error');
  } else {
    refreshObsStatus();
    setInterval(refreshObsStatus, 2500);
  }
})();
