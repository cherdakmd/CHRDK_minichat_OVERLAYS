(function () {
  'use strict';

  const Engine = window.MinichatOverlayEngine;
  const AnimationDesigner = window.MinichatAlertAnimationDesigner;
  const GoalPresetStore = window.MinichatGoalPresets;
  const themes = Array.isArray(window.MINICHAT_OVERLAY_THEMES) ? window.MINICHAT_OVERLAY_THEMES : [];
  const EVENT_LABELS = {
    donation: 'Донат', subscription: 'Подписка', giftSubscription: 'Подарок',
    follow: 'Фоллоу', raid: 'Рейд', reward: 'Награда', other: 'Другие Live-события',
  };
  const PROVIDER_NAMES = {
    donationalerts: 'DonationAlerts', donatepay: 'DonatePay', twitch: 'Twitch', vklive: 'VK Video Live',
  };
  const GOAL_DESIGN_FIELDS = [
    { id: 'goal-design', param: 'goalDesign', config: 'fundraiserDesign' },
    { id: 'goal-layout', param: 'goalLayout', config: 'fundraiserLayout' },
    { id: 'goal-width', param: 'goalWidth', config: 'fundraiserWidth' },
    { id: 'goal-title-position', param: 'goalTitlePosition', config: 'fundraiserTitlePosition' },
    { id: 'goal-title-align', param: 'goalTitleAlign', config: 'fundraiserTitleAlign' },
    { id: 'goal-progress-position', param: 'goalProgressPosition', config: 'fundraiserProgressPosition' },
    { id: 'goal-value-format', param: 'goalValueFormat', config: 'fundraiserValueFormat' },
    { id: 'goal-countdown-mode', param: 'goalCountdownMode', config: 'fundraiserCountdownMode' },
    { id: 'goal-deadline', param: 'goalDeadline', config: 'fundraiserDeadline', type: 'timestamp' },
    { id: 'goal-card-border', param: 'goalCardBorder', config: 'fundraiserCardBorder', type: 'checkbox' },
    { id: 'goal-card-border-width', param: 'goalCardBorderWidth', config: 'fundraiserCardBorderWidth' },
    { id: 'goal-card-border-color', param: 'goalCardBorderColor', config: 'fundraiserCardBorderColor' },
    { id: 'goal-card-radius', param: 'goalCardRadius', config: 'fundraiserCardRadius' },
    { id: 'goal-panel-enabled', param: 'goalPanel', config: 'fundraiserPanel', type: 'checkbox' },
    { id: 'goal-panel-color', param: 'goalPanelColor', config: 'fundraiserPanelColor' },
    { id: 'goal-panel-opacity', param: 'goalPanelOpacity', config: 'fundraiserPanelOpacity' },
    { id: 'goal-indicator-height', param: 'goalIndicatorHeight', config: 'fundraiserIndicatorHeight' },
    { id: 'goal-indicator-radius', param: 'goalIndicatorRadius', config: 'fundraiserIndicatorRadius' },
    { id: 'goal-indicator-border', param: 'goalIndicatorBorder', config: 'fundraiserIndicatorBorder', type: 'checkbox' },
    { id: 'goal-indicator-border-width', param: 'goalIndicatorBorderWidth', config: 'fundraiserIndicatorBorderWidth' },
    { id: 'goal-indicator-border-color', param: 'goalIndicatorBorderColor', config: 'fundraiserIndicatorBorderColor' },
    { id: 'goal-track-color', param: 'goalTrackColor', config: 'fundraiserTrackColor' },
    { id: 'goal-track-opacity', param: 'goalTrackOpacity', config: 'fundraiserTrackOpacity' },
    { id: 'goal-gradient-enabled', param: 'goalGradient', config: 'fundraiserGradient', type: 'checkbox' },
    { id: 'goal-fill-color', param: 'goalFillColor', config: 'fundraiserFillColor' },
    { id: 'goal-fill-color-end', param: 'goalFillEndColor', config: 'fundraiserFillEndColor' },
    { id: 'goal-gradient-angle', param: 'goalGradientAngle', config: 'fundraiserGradientAngle' },
    { id: 'goal-title-font', param: 'goalTitleFont', config: 'fundraiserTitleFont' },
    { id: 'goal-title-size', param: 'goalTitleSize', config: 'fundraiserTitleSize' },
    { id: 'goal-title-weight', param: 'goalTitleWeight', config: 'fundraiserTitleWeight' },
    { id: 'goal-title-color', param: 'goalTitleColor', config: 'fundraiserTitleColor' },
    { id: 'goal-value-font', param: 'goalValueFont', config: 'fundraiserValueFont' },
    { id: 'goal-value-size', param: 'goalValueSize', config: 'fundraiserValueSize' },
    { id: 'goal-value-weight', param: 'goalValueWeight', config: 'fundraiserValueWeight' },
    { id: 'goal-value-color', param: 'goalValueColor', config: 'fundraiserValueColor' },
    { id: 'goal-show-note', param: 'goalShowNote', config: 'fundraiserShowNote', type: 'checkbox' },
  ];
  const GOAL_CUSTOM_FIELD_IDS = new Set([
    'goal-card-border', 'goal-card-border-width', 'goal-card-border-color', 'goal-card-radius', 'goal-panel-enabled',
    'goal-panel-color', 'goal-panel-opacity', 'goal-indicator-height', 'goal-indicator-radius', 'goal-indicator-border',
    'goal-indicator-border-width', 'goal-indicator-border-color', 'goal-track-color', 'goal-track-opacity',
    'goal-gradient-enabled', 'goal-fill-color', 'goal-fill-color-end', 'goal-gradient-angle', 'goal-title-font',
    'goal-title-size', 'goal-title-weight', 'goal-title-color', 'goal-value-font', 'goal-value-size',
    'goal-value-weight', 'goal-value-color',
  ]);
  const GOAL_PRESET_LIMIT = GoalPresetStore.LIMIT;
  const MAX_GOAL_PRESET_IMPORT_BYTES = 256 * 1024;

  function builtInGoalPreset(id, name, layout, overrides) {
    const settings = {
      goalDesign: 'custom', goalLayout: layout, goalWidth: layout === 'horizontal' ? 760 : 400,
      goalTitlePosition: 'top', goalTitleAlign: 'center', goalProgressPosition: 'below',
      goalValueFormat: 'amount-target', goalCountdownMode: 'hidden', goalDeadline: 0,
      goalCardBorder: 1, goalCardBorderWidth: 1, goalCardBorderColor: '#ff9a08', goalCardRadius: 16,
      goalPanel: 1, goalPanelColor: '#11151d', goalPanelOpacity: 94,
      goalIndicatorHeight: 16, goalIndicatorRadius: 12, goalIndicatorBorder: 1,
      goalIndicatorBorderWidth: 1, goalIndicatorBorderColor: '#ffffff', goalTrackColor: '#20242d', goalTrackOpacity: 100,
      goalGradient: 1, goalFillColor: '#ff9a08', goalFillEndColor: '#ffcf66', goalGradientAngle: 0,
      goalTitleFont: 'theme', goalTitleSize: layout === 'horizontal' ? 32 : 28, goalTitleWeight: 800, goalTitleColor: '#ffffff',
      goalValueFont: 'system', goalValueSize: 18, goalValueWeight: 800, goalValueColor: '#ffffff', goalShowNote: 1,
    };
    return { id, name, layout, settings: { ...settings, ...(overrides || {}) } };
  }

  const GOAL_PRESETS = [
    { id: 'ember-wide', name: 'Янтарь · горизонтальный', layout: 'horizontal', settings: { goalDesign: 'custom', goalLayout: 'horizontal', goalWidth: 760, goalTitlePosition: 'top', goalTitleAlign: 'center', goalProgressPosition: 'inside', goalValueFormat: 'amount-target', goalCountdownMode: 'hidden', goalCardBorder: 1, goalCardBorderWidth: 1, goalCardBorderColor: '#ff9a08', goalCardRadius: 18, goalPanel: 1, goalPanelColor: '#17130f', goalPanelOpacity: 94, goalIndicatorHeight: 18, goalIndicatorRadius: 14, goalIndicatorBorder: 1, goalIndicatorBorderWidth: 1, goalIndicatorBorderColor: '#ffbb55', goalTrackColor: '#28221c', goalTrackOpacity: 100, goalGradient: 1, goalFillColor: '#d15b00', goalFillEndColor: '#ffb800', goalGradientAngle: 0, goalTitleFont: 'theme', goalTitleSize: 34, goalTitleWeight: 800, goalTitleColor: '#fff5e8', goalValueFont: 'system', goalValueSize: 18, goalValueWeight: 800, goalValueColor: '#ffffff', goalShowNote: 1 } },
    { id: 'neon-wide', name: 'Неон · горизонтальный', layout: 'horizontal', settings: { goalDesign: 'custom', goalLayout: 'horizontal', goalWidth: 820, goalTitlePosition: 'top', goalTitleAlign: 'left', goalProgressPosition: 'inside', goalValueFormat: 'amount-target-percent', goalCountdownMode: 'hidden', goalCardBorder: 1, goalCardBorderWidth: 2, goalCardBorderColor: '#00e5ff', goalCardRadius: 8, goalPanel: 1, goalPanelColor: '#07131d', goalPanelOpacity: 94, goalIndicatorHeight: 20, goalIndicatorRadius: 4, goalIndicatorBorder: 1, goalIndicatorBorderWidth: 1, goalIndicatorBorderColor: '#31eaff', goalTrackColor: '#08101a', goalTrackOpacity: 100, goalGradient: 1, goalFillColor: '#00b7ff', goalFillEndColor: '#f52fbd', goalGradientAngle: 0, goalTitleFont: 'mono', goalTitleSize: 30, goalTitleWeight: 800, goalTitleColor: '#e8fbff', goalValueFont: 'mono', goalValueSize: 16, goalValueWeight: 800, goalValueColor: '#ffffff', goalShowNote: 0 } },
    { id: 'paper-wide', name: 'Бумага · горизонтальный', layout: 'horizontal', settings: { goalDesign: 'custom', goalLayout: 'horizontal', goalWidth: 700, goalTitlePosition: 'top', goalTitleAlign: 'left', goalProgressPosition: 'below', goalValueFormat: 'amount-target', goalCountdownMode: 'hidden', goalCardBorder: 1, goalCardBorderWidth: 1, goalCardBorderColor: '#273447', goalCardRadius: 4, goalPanel: 1, goalPanelColor: '#f3eee2', goalPanelOpacity: 100, goalIndicatorHeight: 16, goalIndicatorRadius: 2, goalIndicatorBorder: 1, goalIndicatorBorderWidth: 1, goalIndicatorBorderColor: '#6b7280', goalTrackColor: '#d8d3c8', goalTrackOpacity: 100, goalGradient: 0, goalFillColor: '#4879aa', goalFillEndColor: '#8ab5db', goalGradientAngle: 0, goalTitleFont: 'georgia', goalTitleSize: 32, goalTitleWeight: 700, goalTitleColor: '#1d2937', goalValueFont: 'georgia', goalValueSize: 20, goalValueWeight: 700, goalValueColor: '#243449', goalShowNote: 0 } },
    { id: 'mint-vertical', name: 'Мята · вертикальный', layout: 'vertical', settings: { goalDesign: 'custom', goalLayout: 'vertical', goalWidth: 390, goalTitlePosition: 'top', goalTitleAlign: 'center', goalProgressPosition: 'inside', goalValueFormat: 'percent', goalCountdownMode: 'hidden', goalCardBorder: 1, goalCardBorderWidth: 2, goalCardBorderColor: '#a4ffd7', goalCardRadius: 24, goalPanel: 1, goalPanelColor: '#10261f', goalPanelOpacity: 96, goalIndicatorHeight: 22, goalIndicatorRadius: 18, goalIndicatorBorder: 1, goalIndicatorBorderWidth: 1, goalIndicatorBorderColor: '#a4ffd7', goalTrackColor: '#071510', goalTrackOpacity: 100, goalGradient: 1, goalFillColor: '#33bb82', goalFillEndColor: '#a4ffd7', goalGradientAngle: 0, goalTitleFont: 'system', goalTitleSize: 30, goalTitleWeight: 800, goalTitleColor: '#eafff4', goalValueFont: 'system', goalValueSize: 18, goalValueWeight: 800, goalValueColor: '#ffffff', goalShowNote: 1 } },
    { id: 'violet-vertical', name: 'Орхидея · вертикальный', layout: 'vertical', settings: { goalDesign: 'custom', goalLayout: 'vertical', goalWidth: 420, goalTitlePosition: 'top', goalTitleAlign: 'center', goalProgressPosition: 'below', goalValueFormat: 'amount-target-percent', goalCountdownMode: 'hidden', goalCardBorder: 1, goalCardBorderWidth: 1, goalCardBorderColor: '#d49bff', goalCardRadius: 28, goalPanel: 1, goalPanelColor: '#1a1028', goalPanelOpacity: 95, goalIndicatorHeight: 20, goalIndicatorRadius: 15, goalIndicatorBorder: 1, goalIndicatorBorderWidth: 1, goalIndicatorBorderColor: '#e6c5ff', goalTrackColor: '#10091a', goalTrackOpacity: 100, goalGradient: 1, goalFillColor: '#8b4dff', goalFillEndColor: '#ff6bc5', goalGradientAngle: 0, goalTitleFont: 'trebuchet', goalTitleSize: 31, goalTitleWeight: 800, goalTitleColor: '#ffffff', goalValueFont: 'system', goalValueSize: 16, goalValueWeight: 750, goalValueColor: '#f8eaff', goalShowNote: 1 } },
    { id: 'ocean-vertical', name: 'Океан · вертикальный', layout: 'vertical', settings: { goalDesign: 'custom', goalLayout: 'vertical', goalWidth: 400, goalTitlePosition: 'bottom', goalTitleAlign: 'center', goalProgressPosition: 'inside', goalValueFormat: 'amount-target', goalCountdownMode: 'hidden', goalCardBorder: 1, goalCardBorderWidth: 1, goalCardBorderColor: '#85dfff', goalCardRadius: 10, goalPanel: 1, goalPanelColor: '#071b2b', goalPanelOpacity: 96, goalIndicatorHeight: 24, goalIndicatorRadius: 3, goalIndicatorBorder: 1, goalIndicatorBorderWidth: 1, goalIndicatorBorderColor: '#85dfff', goalTrackColor: '#06121e', goalTrackOpacity: 100, goalGradient: 1, goalFillColor: '#0a9ac2', goalFillEndColor: '#68e0da', goalGradientAngle: 0, goalTitleFont: 'georgia', goalTitleSize: 28, goalTitleWeight: 700, goalTitleColor: '#e8fbff', goalValueFont: 'mono', goalValueSize: 15, goalValueWeight: 700, goalValueColor: '#ffffff', goalShowNote: 0 } },
    builtInGoalPreset('sunset-wide', 'Закат · горизонтальный', 'horizontal', {
      goalWidth: 790, goalProgressPosition: 'inside', goalValueFormat: 'amount-target-percent',
      goalCardBorderColor: '#ff7b91', goalCardRadius: 24, goalPanelColor: '#25111d', goalPanelOpacity: 95,
      goalIndicatorHeight: 20, goalIndicatorRadius: 16, goalIndicatorBorderColor: '#ffd5bb', goalTrackColor: '#321624',
      goalFillColor: '#ff653e', goalFillEndColor: '#ff53aa', goalTitleFont: 'trebuchet', goalTitleSize: 33,
      goalTitleColor: '#fff1e8', goalValueSize: 20, goalShowNote: 1,
    }),
    builtInGoalPreset('cyber-wide', 'Кибер · горизонтальный', 'horizontal', {
      goalWidth: 850, goalTitleAlign: 'left', goalProgressPosition: 'inside', goalValueFormat: 'amount-target-percent',
      goalCardBorderWidth: 2, goalCardBorderColor: '#5af59a', goalCardRadius: 2, goalPanelColor: '#07130f', goalPanelOpacity: 97,
      goalIndicatorHeight: 17, goalIndicatorRadius: 1, goalIndicatorBorderColor: '#8aff64', goalTrackColor: '#101b16',
      goalFillColor: '#b7ff39', goalFillEndColor: '#20d9c5', goalTitleFont: 'mono', goalTitleSize: 30,
      goalTitleColor: '#e4ffe8', goalValueFont: 'mono', goalValueSize: 16, goalShowNote: 0,
    }),
    builtInGoalPreset('gold-wide', 'Золото · горизонтальный', 'horizontal', {
      goalWidth: 760, goalValueFormat: 'amount-target-percent', goalCardBorderColor: '#d7b86a', goalCardRadius: 12,
      goalPanelColor: '#1f1910', goalPanelOpacity: 96, goalIndicatorHeight: 16, goalIndicatorRadius: 999,
      goalIndicatorBorderColor: '#e4ca83', goalTrackColor: '#3a3020', goalFillColor: '#b67c2d', goalFillEndColor: '#f6dd91',
      goalGradientAngle: 90, goalTitleFont: 'georgia', goalTitleSize: 32, goalTitleWeight: 700,
      goalTitleColor: '#fff1cb', goalValueFont: 'georgia', goalValueSize: 20, goalValueWeight: 700, goalShowNote: 1,
    }),
    builtInGoalPreset('ice-wide', 'Лёд · горизонтальный', 'horizontal', {
      goalWidth: 760, goalValueFormat: 'amount-target-percent', goalCardBorderColor: '#98ddff', goalCardRadius: 20,
      goalPanelColor: '#0d1d2b', goalPanelOpacity: 93, goalIndicatorHeight: 18, goalIndicatorRadius: 14,
      goalIndicatorBorderColor: '#d6f8ff', goalTrackColor: '#122939', goalFillColor: '#36b8e8', goalFillEndColor: '#d8fbff',
      goalTitleFont: 'system', goalTitleSize: 31, goalTitleColor: '#eefbff', goalValueSize: 18, goalValueColor: '#ffffff', goalShowNote: 0,
    }),
    builtInGoalPreset('candy-wide', 'Карамель · горизонтальный', 'horizontal', {
      goalWidth: 800, goalProgressPosition: 'inside', goalValueFormat: 'percent', goalCardBorderColor: '#ffb8dc',
      goalCardRadius: 30, goalPanelColor: '#2b1429', goalPanelOpacity: 95, goalIndicatorHeight: 22,
      goalIndicatorRadius: 18, goalIndicatorBorderColor: '#ffe0f0', goalTrackColor: '#3a1d34',
      goalFillColor: '#ff55a9', goalFillEndColor: '#ffc45a', goalTitleFont: 'trebuchet', goalTitleSize: 34,
      goalTitleColor: '#fff0f8', goalValueSize: 20, goalValueColor: '#ffffff', goalShowNote: 1,
    }),
    builtInGoalPreset('minimal-wide', 'Минимал · горизонтальный', 'horizontal', {
      goalWidth: 720, goalTitleAlign: 'left', goalValueFormat: 'amount-target', goalCardBorder: 0,
      goalCardRadius: 4, goalPanelColor: '#101216', goalPanelOpacity: 88, goalIndicatorHeight: 12,
      goalIndicatorRadius: 999, goalIndicatorBorder: 0, goalTrackColor: '#262a30',
      goalGradient: 0, goalFillColor: '#d9e0e8', goalFillEndColor: '#d9e0e8', goalTitleFont: 'system',
      goalTitleSize: 28, goalTitleWeight: 700, goalTitleColor: '#f1f3f5', goalValueFont: 'mono',
      goalValueSize: 16, goalValueWeight: 700, goalValueColor: '#d1d5db', goalShowNote: 0,
    }),
    builtInGoalPreset('ruby-vertical', 'Рубин · вертикальный', 'vertical', {
      goalWidth: 390, goalProgressPosition: 'inside', goalValueFormat: 'percent', goalCardBorderColor: '#ff4757',
      goalCardRadius: 10, goalPanelColor: '#190a10', goalPanelOpacity: 96, goalIndicatorHeight: 22,
      goalIndicatorRadius: 6, goalIndicatorBorderColor: '#ff8c96', goalTrackColor: '#2b1118',
      goalFillColor: '#c1121f', goalFillEndColor: '#ff6b6b', goalGradientAngle: 90, goalTitleFont: 'arial',
      goalTitleSize: 29, goalTitleColor: '#fff4f4', goalValueFont: 'system', goalValueSize: 18, goalShowNote: 1,
    }),
    builtInGoalPreset('gold-vertical', 'Золото · вертикальный', 'vertical', {
      goalWidth: 390, goalValueFormat: 'amount-target', goalCardBorderColor: '#f6d37d', goalCardRadius: 18,
      goalPanelColor: '#211a0b', goalPanelOpacity: 97, goalIndicatorHeight: 24, goalIndicatorRadius: 16,
      goalIndicatorBorderColor: '#ffdf8a', goalTrackColor: '#362b12', goalFillColor: '#b77e23',
      goalFillEndColor: '#fff0a8', goalGradientAngle: 90, goalTitleFont: 'georgia', goalTitleSize: 29,
      goalTitleWeight: 700, goalTitleColor: '#fff4d0', goalValueFont: 'georgia', goalValueSize: 18, goalValueWeight: 700,
    }),
    builtInGoalPreset('terminal-vertical', 'Терминал · вертикальный', 'vertical', {
      goalWidth: 350, goalProgressPosition: 'inside', goalValueFormat: 'percent', goalCardBorderColor: '#39ff74',
      goalCardRadius: 0, goalPanelColor: '#020b04', goalPanelOpacity: 97, goalIndicatorHeight: 18,
      goalIndicatorRadius: 0, goalIndicatorBorderColor: '#2bdc61', goalTrackColor: '#06120a',
      goalFillColor: '#08a03a', goalFillEndColor: '#6dff8c', goalTitleFont: 'mono', goalTitleSize: 27,
      goalTitleColor: '#c7ffd2', goalValueFont: 'mono', goalValueSize: 16, goalShowNote: 0,
    }),
    builtInGoalPreset('rose-vertical', 'Роза · вертикальный', 'vertical', {
      goalWidth: 410, goalValueFormat: 'amount-target-percent', goalCardBorderColor: '#e8a2b3',
      goalCardRadius: 24, goalPanelColor: '#27151f', goalPanelOpacity: 95, goalIndicatorHeight: 20,
      goalIndicatorRadius: 20, goalIndicatorBorderColor: '#f0bdcb', goalTrackColor: '#3a202d',
      goalFillColor: '#bc6688', goalFillEndColor: '#ffd0dc', goalTitleFont: 'trebuchet', goalTitleSize: 29,
      goalTitleColor: '#fff2f5', goalValueSize: 17, goalShowNote: 1,
    }),
    builtInGoalPreset('arcade-vertical', 'Аркада · вертикальный', 'vertical', {
      goalWidth: 370, goalProgressPosition: 'inside', goalValueFormat: 'percent', goalCardBorderWidth: 3,
      goalCardBorderColor: '#f9dc55', goalCardRadius: 0, goalPanelColor: '#15102a', goalPanelOpacity: 98,
      goalIndicatorHeight: 23, goalIndicatorRadius: 0, goalIndicatorBorder: 0, goalTrackColor: '#2b2450',
      goalFillColor: '#ff8e3c', goalFillEndColor: '#ffe05c', goalTitleFont: 'mono', goalTitleSize: 27,
      goalTitleColor: '#fff5c9', goalValueFont: 'mono', goalValueSize: 15, goalShowNote: 0,
    }),
    builtInGoalPreset('lilac-vertical', 'Лаванда · вертикальный', 'vertical', {
      goalWidth: 390, goalTitlePosition: 'bottom', goalValueFormat: 'amount-target', goalCardBorderColor: '#b8a2ff',
      goalCardRadius: 20, goalPanelColor: '#18132b', goalPanelOpacity: 95, goalIndicatorHeight: 21,
      goalIndicatorRadius: 18, goalIndicatorBorderColor: '#d9ceff', goalTrackColor: '#241e3e',
      goalFillColor: '#7653ff', goalFillEndColor: '#ed74ff', goalTitleFont: 'georgia', goalTitleSize: 28,
      goalTitleWeight: 700, goalTitleColor: '#f4eeff', goalValueSize: 17, goalValueColor: '#fffaff', goalShowNote: 1,
    }),
  ];
  const byId = (id) => document.getElementById(id);
  const MODULES = Object.freeze({
    alerts: { id: 'alerts', label: 'Уведомления', type: 'alerts', description: 'Настройки этого Browser Source для уведомлений.' },
    fundraiser: { id: 'fundraiser', label: 'Сбор средств', type: 'fundraiser', description: 'Настройки этого Browser Source для сбора средств.' },
    'top-donors': { id: 'top-donors', label: 'Топ донатеров', type: 'top-donors', description: 'Рейтинг донатов DonationAlerts и DonatePay на этом Browser Source.' },
    'recent-donations': { id: 'recent-donations', label: 'Последние донаты', type: 'recent-donations', description: 'Компактный список последних донатов MiniChat, DonationAlerts и DonatePay.' },
  });
  const MODULE_IDS = Object.keys(MODULES);
  const SETUP_WIZARD_EXPANDED_KEY = 'minichat-setup-wizard-expanded';
  const SETUP_WIZARD_COPIED_KEY = 'minichat-setup-obs-url-copied';
  function readLocalFlag(key, fallback) {
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value === '1';
    } catch (_) {
      return fallback;
    }
  }
  function writeLocalFlag(key, value) {
    try { window.localStorage.setItem(key, value ? '1' : '0'); } catch (_) {}
  }
  const desktopApp = new URLSearchParams(window.location.search).get('desktop') === '1';
  if (desktopApp) document.body.dataset.desktopApp = 'true';
  const state = {
    connected: false,
    connectedProviders: [],
    setupWizardExpanded: readLocalFlag(SETUP_WIZARD_EXPANDED_KEY, true),
    obsUrlCopied: readLocalFlag(SETUP_WIZARD_COPIED_KEY, false),
    activeModule: 'alerts',
    controlTab: 'settings',
    moduleBindings: Object.fromEntries(MODULE_IDS.map((moduleId) => [
      moduleId,
      { sourceName: '', sourceUrl: '', controlId: '', status: null },
    ])),
    sourceName: '', sourceUrl: '', controlId: '', pollTimer: null, providerPollTimer: null,
    providerApiAvailable: false, providerEventLogSignature: '', sourceLoadSequence: 0, sourceRefreshSequence: 0, sources: [], moduleStatus: null,
    goalPreviewTimer: null, goalPresetFilter: 'all', activeGoalPreset: 'current', savedGoalPresets: [],
  };
  const hostIsLocal = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname.replace(/^\[|\]$/g, '').toLowerCase());
  const designPreviewMode = new URLSearchParams(window.location.search).get('designPreview') === '1';

  function sourceSelect(moduleId = state.activeModule) {
    return byId(`overlay-source-${moduleId}`);
  }

  function activeModuleConfig() {
    return MODULES[state.activeModule] || MODULES.alerts;
  }

  function saveActiveModuleBinding() {
    const binding = state.moduleBindings[state.activeModule];
    if (!binding) return;
    if (!state.connected && !state.sourceName && !state.sourceUrl && !state.controlId && !state.moduleStatus) return;
    Object.assign(binding, {
      sourceName: state.sourceName,
      sourceUrl: state.sourceUrl,
      controlId: state.controlId,
      status: state.moduleStatus,
    });
  }

  function defaultModuleUrl(moduleId) {
    if (!hostIsLocal || designPreviewMode) return '';
    const url = new URL('/overlay.html', window.location.origin);
    url.searchParams.set('type', MODULES[moduleId].type);
    return url.href;
  }

  function renderModuleAddress(moduleId = state.activeModule) {
    const binding = state.moduleBindings[moduleId];
    const input = byId(`module-url-${moduleId}`);
    if (!input) return;
    input.value = binding && binding.sourceUrl || defaultModuleUrl(moduleId);
    byId(`copy-module-url-${moduleId}`).disabled = !input.value || designPreviewMode;
    const topCopyButton = byId('copy-obs-url');
    const wizardCopyButton = byId('wizard-copy-obs-url');
    if (topCopyButton) topCopyButton.disabled = !input.value || designPreviewMode;
    if (wizardCopyButton) wizardCopyButton.disabled = !input.value || designPreviewMode;
  }

  function renderModuleNavigation() {
    MODULE_IDS.forEach((moduleId) => {
      const active = moduleId === state.activeModule;
      const button = byId(`module-tab-${moduleId}`);
      const panel = byId(`module-panel-${moduleId}`);
      if (button) {
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
        button.tabIndex = active ? 0 : -1;
      }
      if (panel) panel.hidden = !active;
      if (sourceSelect(moduleId)) sourceSelect(moduleId).value = state.moduleBindings[moduleId].sourceName || '';
      renderModuleAddress(moduleId);
    });
    const module = activeModuleConfig();
    byId('module-heading').textContent = module.label;
    byId('settings-heading').textContent = `Настройки · ${module.label.toLowerCase()}`;
    byId('active-module-description').textContent = module.description;
    byId('overlay-mode').value = module.type;
    updateOverlayMode();
    selectControlTab(state.controlTab);
    byId('widget-preview-caption').textContent = `Предпросмотр · ${module.label}`;
    scheduleGoalPreview();
    renderSetupWizard();
  }

  function isSourceAssignedElsewhere(sourceName, moduleId) {
    return MODULE_IDS.some((otherId) => otherId !== moduleId && state.moduleBindings[otherId].sourceName === sourceName);
  }

  async function switchModule(moduleId) {
    if (!MODULES[moduleId] || moduleId === state.activeModule) return;
    saveActiveModuleBinding();
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = null;
    state.sourceLoadSequence += 1;
    state.activeModule = moduleId;
    const binding = state.moduleBindings[moduleId];
    state.sourceName = binding.sourceName;
    state.sourceUrl = binding.sourceUrl;
    state.controlId = binding.controlId;
    state.moduleStatus = binding.status;
    renderModuleNavigation();
    if (state.connected && binding.sourceName) {
      await loadSource(binding.sourceName);
      return;
    }
    state.sourceName = '';
    state.sourceUrl = '';
    state.controlId = '';
    state.moduleStatus = null;
    byId('overlay-controls').hidden = true;
    setPill(byId('module-state-pill'), 'offline', binding.sourceName ? 'Источник не загружен' : 'Источник не выбран');
    setMessage(byId('module-detail'), `Выбери отдельный Browser Source для раздела «${MODULES[moduleId].label}».`, '');
    renderModuleAddress(moduleId);
  }

  async function copyModuleUrl(moduleId = state.activeModule) {
    const input = byId(`module-url-${moduleId}`);
    if (!input || !input.value || designPreviewMode) return false;
    let copied = false;
    try {
      await navigator.clipboard.writeText(input.value);
      copied = true;
    } catch (_) {
      input.focus();
      input.select();
      copied = Boolean(document.execCommand && document.execCommand('copy'));
    }
    if (copied) {
      state.obsUrlCopied = true;
      writeLocalFlag(SETUP_WIZARD_COPIED_KEY, true);
      setMessage(byId('module-detail'), `Ссылка «${MODULES[moduleId].label}» скопирована.`, 'success');
      setMessage(byId('setup-wizard-message'), `Ссылка активного модуля «${MODULES[moduleId].label}» скопирована. Добавь её как Browser Source в OBS.`, 'success');
    } else {
      setMessage(byId('module-detail'), 'Не удалось скопировать автоматически. Выдели ссылку и скопируй её вручную.', '');
      setMessage(byId('setup-wizard-message'), 'Автокопирование недоступно. Выдели ссылку в поле активного модуля и скопируй её вручную.', '');
    }
    renderSetupWizard();
    return copied;
  }

  function renderSetupWizard() {
    const wizard = byId('setup-wizard');
    if (!wizard) return;
    wizard.hidden = !state.setupWizardExpanded;
    const toggle = byId('setup-wizard-toggle');
    toggle.textContent = state.setupWizardExpanded ? 'Свернуть мастер' : 'Мастер настройки';
    toggle.setAttribute('aria-expanded', state.setupWizardExpanded ? 'true' : 'false');

    const providerConnected = state.connectedProviders.length > 0;
    const completed = [state.connected, providerConnected, state.obsUrlCopied].filter(Boolean).length;
    setPill(byId('setup-wizard-progress'), completed === 3 ? 'connected' : 'disconnected', `${completed} из 3 шагов`);
    byId('setup-step-obs').dataset.complete = String(state.connected);
    byId('setup-step-provider').dataset.complete = String(providerConnected);
    byId('setup-step-url').dataset.complete = String(state.obsUrlCopied);
    byId('wizard-open-obs').textContent = state.connected ? 'Настройки OBS' : 'Перейти к OBS';
    byId('wizard-open-providers').textContent = providerConnected ? 'Настроить сервисы' : 'Открыть сервисы';
    byId('wizard-copy-obs-url').disabled = !byId(`module-url-${state.activeModule}`).value || designPreviewMode;
  }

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

  const providerStatusLabels = {
    disconnected: ['offline', 'Не подключено'],
    connecting: ['connecting', 'Подключается…'],
    connected: ['connected', 'Подключено'],
    reconnecting: ['reconnecting', 'Переподключение…'],
    error: ['error', 'Ошибка подключения'],
  };

  function setProviderButtonStates(provider, status) {
    const active = status && ['connected', 'connecting', 'reconnecting'].includes(status.state);
    byId(`connect-${provider}`).disabled = !state.providerApiAvailable || Boolean(active);
    byId(`disconnect-${provider}`).hidden = !active && !(status && status.state === 'error');
    byId(`disconnect-${provider}`).disabled = !state.providerApiAvailable;
  }

  function formatProviderEventTime(timestamp) {
    const date = new Date(Number(timestamp));
    if (!Number.isFinite(date.getTime())) return '';
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function formatProviderEventDetail(event) {
    if (event.kind === 'donation' && ['donationalerts', 'donatepay'].includes(event.provider)) {
      const amount = Number(event.amount);
      const currency = String(event.currency || '').trim().slice(0, 8);
      if (Number.isFinite(amount) && amount > 0 && currency) {
        const formatted = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(amount);
        return `${formatted} ${currency}`;
      }
    }
    const count = Number(event.count);
    if (Number.isFinite(count) && count > 0 && event.kind === 'raid') return `${Math.round(count)} зрителей`;
    if (Number.isFinite(count) && count > 0 && event.kind === 'giftSubscription') return `${Math.round(count)} подарков`;
    return '';
  }

  function createProviderEventRow(event) {
    const row = document.createElement('li');
    const kind = Object.hasOwn(EVENT_LABELS, event.kind) ? event.kind : 'other';
    const provider = Object.hasOwn(PROVIDER_NAMES, event.provider) ? PROVIDER_NAMES[event.provider] : 'Сервис';
    row.className = 'provider-event-row';
    row.dataset.kind = kind;

    const meta = document.createElement('div');
    meta.className = 'provider-event-meta';
    const origin = document.createElement('span');
    origin.className = 'provider-event-origin';
    origin.textContent = `${provider} · ${EVENT_LABELS[kind]}`;
    meta.append(origin);

    const timestamp = Number(event.receivedAt);
    const time = document.createElement('time');
    time.className = 'provider-event-time';
    time.textContent = formatProviderEventTime(timestamp) || 'сейчас';
    if (Number.isFinite(timestamp) && timestamp > 0) time.dateTime = new Date(timestamp).toISOString();
    meta.append(time);

    const main = document.createElement('div');
    main.className = 'provider-event-main';
    const name = document.createElement('strong');
    name.className = 'provider-event-name';
    name.textContent = String(event.name || 'Аноним').slice(0, 100);
    main.append(name);
    const detailText = formatProviderEventDetail(event);
    if (detailText) {
      const detail = document.createElement('span');
      detail.className = 'provider-event-detail';
      detail.textContent = detailText;
      main.append(detail);
    }

    row.append(meta, main);
    const noteParts = [event.customLabel, event.recipient ? `Получатель: ${event.recipient}` : '', event.message]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .slice(0, 3);
    if (noteParts.length) {
      const note = document.createElement('p');
      note.className = 'provider-event-note';
      note.textContent = noteParts.join(' · ').slice(0, 240);
      row.append(note);
    }
    return row;
  }

  function providerEventCountLabel(count) {
    const lastTwoDigits = count % 100;
    const lastDigit = count % 10;
    const noun = lastDigit === 1 && lastTwoDigits !== 11
      ? 'событие'
      : lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14)
        ? 'события'
        : 'событий';
    return `${count} ${noun}`;
  }

  function renderProviderEventLog(events) {
    const entries = Array.isArray(events)
      ? events.filter((event) => event && typeof event === 'object' && !Array.isArray(event)).slice(0, 30)
      : [];
    const signature = entries.map((event) => `${String(event.id || '')}:${Number(event.receivedAt) || 0}`).join('|');
    if (signature === state.providerEventLogSignature) return;
    state.providerEventLogSignature = signature;

    const list = byId('provider-event-list');
    const empty = byId('provider-event-empty');
    byId('provider-event-count').textContent = providerEventCountLabel(entries.length);
    empty.hidden = entries.length > 0;
    list.hidden = entries.length === 0;
    list.replaceChildren(...entries.map(createProviderEventRow));
  }

  function renderDonationProviderStatus(result) {
    const providers = result && result.providers || {};
    const providerIds = ['donationalerts', 'donatepay', 'twitch', 'vklive'];
    renderProviderEventLog(result && result.recentEvents);
    const defaultDetails = {
      donationalerts: 'Для OAuth нужны Client ID и Client Secret приложения.',
      donatepay: 'Нужен API-токен из кабинета DonatePay, не пароль аккаунта.',
      twitch: 'OAuth подключает события фоллоу, подписок, подарков, рейдов и наград.',
      vklive: 'Экспериментальный WebHook-путь требует публичного web-push URL; PubSub может отдавать доступные Live/points-события.',
    };
    const entries = providerIds.map((provider) => {
      const status = providers[provider] || { state: 'disconnected', detail: '' };
      const [stateName, label] = providerStatusLabels[status.state] || providerStatusLabels.disconnected;
      setPill(byId(`${provider}-state-pill`), stateName, label);
      let detail = status.detail || defaultDetails[provider];
      if (provider === 'vklive') {
        detail += status.webhookConfigured
          ? ' Ключ подписи WebHook сохранён в памяти; проверь публичный URL и список событий в настройках приложения.'
          : ' Для WebHook-приёма сохрани App signature key; текущий контракт VK ещё не подтверждён.';
      }
      setMessage(byId(`${provider}-detail`), detail, status.state === 'error' ? 'error' : status.state === 'connected' ? 'success' : '');
      setProviderButtonStates(provider, status);
      return status;
    });
    const active = entries.filter((entry) => entry.state === 'connected').length;
    state.connectedProviders = providerIds.filter((provider) => providers[provider] && providers[provider].state === 'connected');
    byId('setup-provider-detail').textContent = state.connectedProviders.length
      ? `Подключено: ${state.connectedProviders.map((provider) => PROVIDER_NAMES[provider]).join(', ')}. Для денежных донатов VK Video Live не предоставляет отдельный тип события.`
      : 'Доступны DonationAlerts, DonatePay, Twitch и VK Video Live. VK channel points — награды, не денежные донаты; подключение сервисов необязательно.';
    const transitional = entries.some((entry) => ['connecting', 'reconnecting'].includes(entry.state));
    const failed = entries.some((entry) => entry.state === 'error');
    const globalState = active ? 'connected' : transitional ? 'connecting' : failed ? 'error' : 'offline';
    const globalLabel = active === 4 ? '4 подключены' : active === 3 ? '3 подключены' : active === 2 ? '2 подключены' : active === 1 ? '1 подключён' : transitional ? 'Подключаются…' : failed ? 'Нужна проверка' : 'Не подключено';
    setPill(byId('providers-state-pill'), globalState, globalLabel);
    renderSetupWizard();
  }

  async function pollDonationProviderStatus() {
    if (!hostIsLocal || designPreviewMode) return;
    try {
      const result = await api('/api/donations/status');
      state.providerApiAvailable = true;
      renderDonationProviderStatus(result);
      if (!state.providerPollTimer) state.providerPollTimer = window.setInterval(pollDonationProviderStatus, 3000);
    } catch (_) {
      state.providerApiAvailable = false;
      state.connectedProviders = [];
      byId('setup-provider-detail').textContent = 'DonationAlerts и DonatePay подключаются напрямую, без MiniChat; Twitch и экспериментальный VK Video Live дают отдельные Live-события.';
      setPill(byId('providers-state-pill'), 'offline', 'Локальный мост не найден');
      ['donationalerts', 'donatepay', 'twitch', 'vklive'].forEach((provider) => {
        setProviderButtonStates(provider, { state: 'disconnected' });
      });
      setMessage(byId('donation-providers-message'), 'Для подключения сервисов запусти локальный OBS Dock. Секреты не вводи в демо/предпросмотр.', 'error');
      renderSetupWizard();
      if (!state.providerPollTimer) state.providerPollTimer = window.setInterval(pollDonationProviderStatus, 5000);
    }
  }

  async function connectDonationAlerts() {
    const clientId = byId('da-client-id').value.trim();
    const clientSecret = byId('da-client-secret').value;
    if (!clientId || !clientSecret) {
      byId('donationalerts-advanced').open = true;
      setMessage(byId('donation-providers-message'), 'Для первого подключения открой расширенные настройки и введи Client ID и Client Secret OAuth-приложения DonationAlerts.', 'error');
      byId(clientId ? 'da-client-secret' : 'da-client-id').focus({ preventScroll: true });
      return;
    }
    const popup = window.open('about:blank', 'donationalerts-oauth', 'popup,width=660,height=760');
    if (!popup) {
      setMessage(byId('donation-providers-message'), 'Разреши всплывающее окно для авторизации DonationAlerts и повтори попытку.', 'error');
      return;
    }
    try { popup.opener = null; } catch (_) {}
    try {
      const result = await api('/api/donations/donationalerts/authorize', {
        method: 'POST',
        body: { clientId, clientSecret },
      });
      const loginUrl = new URL(result.authorizationUrl);
      const authorizeUrl = new URL(loginUrl.searchParams.get('redirectTo') || '');
      const callbackUrl = new URL(result.redirectUri);
      if (loginUrl.origin !== 'https://www.donationalerts.com' || loginUrl.pathname !== '/auth/login'
        || authorizeUrl.origin !== 'https://www.donationalerts.com' || authorizeUrl.pathname !== '/oauth/authorize'
        || callbackUrl.origin !== window.location.origin || callbackUrl.pathname !== '/api/donations/donationalerts/callback'
        || authorizeUrl.searchParams.get('redirect_uri') !== result.redirectUri) {
        throw new Error('Получена некорректная ссылка авторизации.');
      }
      byId('da-redirect-uri').textContent = result.redirectUri;
      byId('da-client-id').value = '';
      byId('da-client-secret').value = '';
      popup.location.href = authorizeUrl.href;
      setMessage(byId('donation-providers-message'), 'Открой окно DonationAlerts и подтверди доступ. Dock обновит статус после возврата.', 'success');
      pollDonationProviderStatus();
    } catch (error) {
      popup.close();
      byId('da-client-secret').value = '';
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось начать авторизацию DonationAlerts.', 'error');
    }
  }

  async function connectDonatePay() {
    const tokenInput = byId('donatepay-api-token');
    const apiToken = tokenInput.value.trim();
    if (!apiToken) {
      byId('donatepay-advanced').open = true;
      setMessage(byId('donation-providers-message'), 'Введи API-токен в расширенных настройках. Не используй пароль от аккаунта.', 'error');
      tokenInput.focus({ preventScroll: true });
      return;
    }
    byId('connect-donatepay').disabled = true;
    try {
      await api('/api/donations/donatepay/connect', { method: 'POST', body: { apiToken } });
      setMessage(byId('donation-providers-message'), 'DonatePay проверяет соединение. Секрет остаётся только в памяти локального моста.', 'success');
    } catch (error) {
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось подключить DonatePay.', 'error');
    } finally {
      tokenInput.value = '';
      if (state.providerApiAvailable) await pollDonationProviderStatus();
    }
  }

  async function disconnectDonationProvider(provider) {
    try {
      await api(`/api/donations/${provider}/disconnect`, { method: 'POST', body: {} });
      setMessage(byId('donation-providers-message'), `${provider === 'donationalerts' ? 'DonationAlerts' : 'DonatePay'} отключён.`, '');
      await pollDonationProviderStatus();
    } catch (error) {
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось отключить сервис.', 'error');
    }
  }

  async function connectTwitch() {
    const clientId = byId('twitch-client-id').value.trim();
    const clientSecret = byId('twitch-client-secret').value;
    const channelLogin = byId('twitch-channel-login').value.trim();
    if (!clientId || !clientSecret || !channelLogin) {
      byId('twitch-advanced').open = true;
      const missing = !clientId ? 'twitch-client-id' : !clientSecret ? 'twitch-client-secret' : 'twitch-channel-login';
      setMessage(byId('donation-providers-message'), 'Открой расширенные настройки Twitch и укажи Client ID, Client Secret и логин канала.', 'error');
      byId(missing).focus({ preventScroll: true });
      return;
    }
    const popup = window.open('about:blank', 'twitch-oauth', 'popup,width=660,height=760');
    if (!popup) {
      setMessage(byId('donation-providers-message'), 'Разреши всплывающее окно для авторизации Twitch и повтори попытку.', 'error');
      return;
    }
    try { popup.opener = null; } catch (_) {}
    try {
      const result = await api('/api/providers/twitch/authorize', {
        method: 'POST',
        body: { clientId, clientSecret, channelLogin },
      });
      const authorizeUrl = new URL(result.authorizationUrl);
      if (authorizeUrl.origin !== 'https://id.twitch.tv' || authorizeUrl.pathname !== '/oauth2/authorize') {
        throw new Error('Получена некорректная ссылка авторизации Twitch.');
      }
      byId('twitch-redirect-uri').textContent = result.redirectUri;
      byId('twitch-client-id').value = '';
      byId('twitch-client-secret').value = '';
      popup.location.href = authorizeUrl.href;
      setMessage(byId('donation-providers-message'), 'Подтверди права Twitch в браузере. Dock подключит канал после возврата OAuth.', 'success');
      await pollDonationProviderStatus();
    } catch (error) {
      popup.close();
      byId('twitch-client-secret').value = '';
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось начать авторизацию Twitch.', 'error');
    }
  }

  async function disconnectTwitch() {
    try {
      await api('/api/providers/twitch/disconnect', { method: 'POST', body: {} });
      setMessage(byId('donation-providers-message'), 'Twitch отключён.', '');
      await pollDonationProviderStatus();
    } catch (error) {
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось отключить Twitch.', 'error');
    }
  }

  async function connectVkLive() {
    const clientId = byId('vklive-client-id').value.trim();
    const clientSecret = byId('vklive-client-secret').value;
    if (!clientId || !clientSecret) {
      byId('vklive-advanced').open = true;
      setMessage(byId('donation-providers-message'), 'Открой настройки VK Video Live и укажи Client ID и Client Secret приложения.', 'error');
      byId(clientId ? 'vklive-client-secret' : 'vklive-client-id').focus({ preventScroll: true });
      return;
    }
    const popup = window.open('about:blank', 'vklive-oauth', 'popup,width=660,height=760');
    if (!popup) {
      setMessage(byId('donation-providers-message'), 'Разреши всплывающее окно для авторизации VK Video Live и повтори попытку.', 'error');
      return;
    }
    try { popup.opener = null; } catch (_) {}
    try {
      const result = await api('/api/providers/vklive/authorize', {
        method: 'POST',
        body: { clientId, clientSecret },
      });
      const authorizeUrl = new URL(result.authorizationUrl);
      if (authorizeUrl.origin !== 'https://auth.live.vkvideo.ru' || authorizeUrl.pathname !== '/app/oauth2/authorize') {
        throw new Error('Получена некорректная ссылка авторизации VK Video Live.');
      }
      byId('vklive-redirect-uri').textContent = result.redirectUri;
      byId('vklive-client-id').value = '';
      byId('vklive-client-secret').value = '';
      popup.location.href = authorizeUrl.href;
      setMessage(byId('donation-providers-message'), 'Подтверди доступ к VK Video Live в браузере. Dock подключит PubSub после возврата OAuth.', 'success');
      await pollDonationProviderStatus();
    } catch (error) {
      popup.close();
      byId('vklive-client-secret').value = '';
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось начать авторизацию VK Video Live.', 'error');
    }
  }

  async function saveVkLiveWebhookKey() {
    const input = byId('vklive-webhook-key');
    const signatureKey = input.value.trim();
    try {
      const result = await api('/api/providers/vklive/webhook/configure', { method: 'POST', body: { signatureKey } });
      input.value = '';
      const configured = Boolean(result.status && result.status.webhookConfigured);
      setMessage(byId('donation-providers-message'), configured
        ? 'Ключ подписи VK WebHook сохранён только в памяти локального моста. Проверь публичный web-push URL и выбранные события в DevAPI.'
        : 'Ключ подписи VK WebHook удалён из памяти локального моста.', configured ? 'success' : '');
      await pollDonationProviderStatus();
    } catch (error) {
      input.value = '';
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось настроить подпись VK WebHook.', 'error');
    }
  }

  async function disconnectVkLive() {
    try {
      await api('/api/providers/vklive/disconnect', { method: 'POST', body: {} });
      setMessage(byId('donation-providers-message'), 'VK Video Live отключён.', '');
      await pollDonationProviderStatus();
    } catch (error) {
      setMessage(byId('donation-providers-message'), error.message || 'Не удалось отключить VK Video Live.', 'error');
    }
  }

  function setObsConnected(connected, detail) {
    state.connected = Boolean(connected);
    const pill = byId('obs-state-pill');
    setPill(pill, state.connected ? 'connected' : (detail ? 'error' : 'disconnected'), state.connected ? 'OBS подключён' : 'Не подключено');
    byId('obs-connect').hidden = state.connected;
    byId('obs-disconnect').hidden = !state.connected;
    MODULE_IDS.forEach((moduleId) => { sourceSelect(moduleId).disabled = !state.connected; });
    byId('refresh-sources').disabled = !state.connected;
    if (!state.connected) {
      saveActiveModuleBinding();
      state.sourceLoadSequence += 1;
      state.sourceRefreshSequence += 1;
      byId('overlay-controls').hidden = true;
      if (state.pollTimer) clearInterval(state.pollTimer);
      state.pollTimer = null;
      MODULE_IDS.forEach((moduleId) => {
        const select = sourceSelect(moduleId);
        select.replaceChildren(new Option('Сначала подключите OBS', ''));
        state.moduleBindings[moduleId].status = null;
      });
      state.sourceName = '';
      state.sourceUrl = '';
      state.controlId = '';
      state.sources = [];
      state.moduleStatus = null;
      MODULE_IDS.forEach(renderModuleAddress);
      setPill(byId('module-state-pill'), 'offline', 'Нет источника');
      setMessage(byId('module-detail'), 'Подключите OBS и привяжите отдельный Browser Source к каждой вкладке.', '');
    }
    if (detail) setMessage(byId('obs-message'), detail, 'error');
    renderSetupWizard();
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

  function getSourceControlId(sourceName, suggested) {
    const storageKey = `minichat-overlay-control:${encodeURIComponent(sourceName)}`;
    const valid = (value) => /^[A-Za-z0-9_-]{8,64}$/.test(String(value || ''));
    const isUsedByAnotherSource = (controlId) => state.sources.some((source) => {
      if (!source || source.inputName === sourceName) return false;
      try { return new URL(source.url).searchParams.get('controlId') === controlId; }
      catch (_) { return false; }
    });
    let stored = '';
    try { stored = window.localStorage.getItem(storageKey) || ''; } catch (_) {}
    const candidates = [suggested, stored].filter((value) => valid(value));
    let controlId = candidates.find((value) => !isUsedByAnotherSource(value)) || '';
    for (let attempt = 0; !controlId && attempt < 8; attempt += 1) {
      const candidate = makeControlId();
      if (!isUsedByAnotherSource(candidate)) controlId = candidate;
    }
    if (!controlId) controlId = makeControlId();
    try { window.localStorage.setItem(storageKey, controlId); } catch (_) {}
    return controlId;
  }

  function booleanParam(params, name, fallback) {
    if (!params.has(name)) return fallback;
    return !['0', 'false', 'off', 'no'].includes(String(params.get(name)).toLowerCase());
  }

  function selectControlTab(tabName) {
    const selected = tabName === 'design' ? 'design' : 'settings';
    state.controlTab = selected;
    document.querySelectorAll('[data-control-tab]').forEach((button) => {
      const active = button.dataset.controlTab === selected;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('[data-control-view]').forEach((panel) => {
      panel.hidden = panel.dataset.controlView !== selected;
    });
    if (selected === 'design') scheduleGoalPreview();
  }

  function updateOverlayMode() {
    const widgetType = activeModuleConfig().type;
    const eventSourceMode = widgetType === 'top-donors' ? 'providers' : byId('event-source-mode').value;
    const providerOnly = eventSourceMode === 'providers';
    byId('overlay-mode').value = widgetType;
    byId('alerts-settings').hidden = widgetType !== 'alerts';
    byId('fundraiser-settings').hidden = widgetType !== 'fundraiser';
    byId('top-donors-settings').hidden = widgetType !== 'top-donors';
    byId('recent-donations-settings').hidden = widgetType !== 'recent-donations';
    byId('event-source-settings').hidden = widgetType === 'top-donors';
    byId('minichat-ws-field').hidden = widgetType === 'top-donors' || providerOnly;
    byId('ignore-minichat-donations-row').hidden = widgetType === 'top-donors' || eventSourceMode !== 'both';
    byId('event-source-mode-hint').textContent = eventSourceMode === 'providers'
      ? 'MiniChat отключён для этого Browser Source. Подключи DonationAlerts или DonatePay в блоке «Сервисы событий» выше; MiniChat WebSocket этому виджету не нужен.'
      : eventSourceMode === 'minichat'
        ? 'Принимаются только события MiniChat. Прямые события подключённых платформ для этого Browser Source игнорируются.'
        : 'Принимаются события MiniChat и подключённых платформ. Если один донат приходит двумя путями, включи фильтр ниже или выбери один источник.';
    byId('overlay-reconnect-row').hidden = widgetType === 'top-donors';
    byId('status-setting-row').hidden = widgetType === 'top-donors';
    byId('demo-setting-row').hidden = widgetType === 'top-donors';
  }

  function formatFundraiserValue(value, currency) {
    const amount = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Math.max(0, Number(value) || 0));
    const rawCurrency = byId('goal-currency') ? byId('goal-currency').value.trim() : '';
    const visibleCurrency = byId('goal-currency-display') && byId('goal-currency-display').value === 'code' && /^[a-z]{3}$/i.test(rawCurrency)
      ? rawCurrency.toUpperCase()
      : currency || '₽';
    return `${amount} ${visibleCurrency}`;
  }

  function updateGoalCurrencySuffix() {
    const raw = byId('goal-currency').value.trim().slice(0, 8) || '₽';
    const currency = Engine.readConfig(new URLSearchParams({ goalCurrency: raw }), themes).fundraiserCurrency;
    document.querySelectorAll('.goal-currency-suffix').forEach((suffix) => { suffix.textContent = currency; });
  }

  function timestampToInput(timestamp) {
    const value = Number(timestamp);
    if (!Number.isFinite(value) || value <= 0) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function goalFieldValue(field) {
    const input = byId(field.id);
    if (field.type === 'checkbox') return input.checked ? '1' : '0';
    if (field.type === 'timestamp') {
      const timestamp = input.value ? new Date(input.value).getTime() : 0;
      return String(Number.isFinite(timestamp) ? timestamp : 0);
    }
    return input.value;
  }

  function readGoalDesignSettings() {
    return Object.fromEntries(GOAL_DESIGN_FIELDS.map((field) => [field.param, goalFieldValue(field)]));
  }

  function applyGoalDesignSettings(settings, activePreset) {
    const values = settings || {};
    GOAL_DESIGN_FIELDS.forEach((field) => {
      if (!Object.prototype.hasOwnProperty.call(values, field.param)) return;
      const input = byId(field.id);
      const value = values[field.param];
      if (field.type === 'checkbox') input.checked = value === true || ['1', 'true', 'on'].includes(String(value).toLowerCase());
      else if (field.type === 'timestamp') input.value = timestampToInput(value);
      else input.value = String(value);
    });
    if (activePreset) state.activeGoalPreset = activePreset;
    refreshGoalOutputs();
    updateGoalCurrencySuffix();
    renderGoalPresets();
    scheduleGoalPreview();
  }

  function refreshGoalOutputs() {
    const outputs = {
      'goal-width-output': `${byId('goal-width').value} px`,
      'goal-panel-opacity-output': `${byId('goal-panel-opacity').value}%`,
      'goal-card-border-width-output': `${byId('goal-card-border-width').value} px`,
      'goal-card-radius-output': `${byId('goal-card-radius').value} px`,
      'goal-indicator-height-output': `${byId('goal-indicator-height').value} px`,
      'goal-indicator-radius-output': `${byId('goal-indicator-radius').value} px`,
      'goal-indicator-border-width-output': `${byId('goal-indicator-border-width').value} px`,
      'goal-track-opacity-output': `${byId('goal-track-opacity').value}%`,
      'goal-gradient-angle-output': `${byId('goal-gradient-angle').value}°`,
      'goal-title-size-output': `${byId('goal-title-size').value} px`,
      'goal-title-weight-output': String(byId('goal-title-weight').value),
      'goal-value-size-output': `${byId('goal-value-size').value} px`,
      'goal-value-weight-output': String(byId('goal-value-weight').value),
    };
    Object.entries(outputs).forEach(([id, value]) => { byId(id).textContent = value; });
  }

  function goalPresetStorageKey() {
    return `minichat-fundraiser-designs:${state.controlId || 'unbound'}`;
  }

  function normalizeGoalPresetName(value) {
    return GoalPresetStore.normalizeName(value);
  }

  function makeGoalPresetId(presets) {
    return GoalPresetStore.makeId(presets);
  }

  function normalizeSavedGoalPresets(values) {
    return GoalPresetStore.normalizeList(values, GOAL_DESIGN_FIELDS, Engine, themes);
  }

  function loadSavedGoalPresets() {
    try {
      const values = JSON.parse(window.localStorage.getItem(goalPresetStorageKey()) || '[]');
      return normalizeSavedGoalPresets(values);
    } catch (_) {
      return [];
    }
  }

  function storeSavedGoalPresets(presets) {
    const next = normalizeSavedGoalPresets(presets).slice(0, GOAL_PRESET_LIMIT);
    try {
      window.localStorage.setItem(goalPresetStorageKey(), JSON.stringify(next));
    } catch (_) {
      setMessage(byId('settings-message'), 'Не удалось сохранить пресеты в локальном хранилище браузера.', 'error');
      return false;
    }
    state.savedGoalPresets = next;
    renderGoalPresets();
    return true;
  }

  function presetNameExists(name, presets, exceptId) {
    return GoalPresetStore.nameExists(name, presets, exceptId);
  }

  function uniqueGoalPresetName(baseName, presets, copyLabel) {
    return GoalPresetStore.uniqueName(baseName, presets, copyLabel);
  }

  function safePresetColor(value, fallback) {
    return Engine.validColor(value) || fallback;
  }

  function colorWithAlpha(value, opacity) {
    const color = safePresetColor(value, '#111111').slice(1);
    const full = color.length === 3 ? color.split('').map((digit) => digit + digit).join('') : color;
    const rgb = [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(100, Number(opacity) || 0)) / 100})`;
  }

  function renderGoalPresets() {
    const list = byId('goal-preset-list');
    if (!list) return;
    const exportButton = byId('export-goal-presets');
    if (exportButton) exportButton.disabled = state.savedGoalPresets.length === 0;
    const currentSettings = readGoalDesignSettings();
    const items = [
      { id: 'current', name: 'Ваши настройки', layout: byId('goal-layout').value, settings: currentSettings },
      ...GOAL_PRESETS,
      ...state.savedGoalPresets.map((preset) => ({ ...preset, layout: preset.settings.goalLayout || 'horizontal', saved: true })),
    ];
    const filtered = items.filter((preset) => state.goalPresetFilter === 'all' || preset.layout === state.goalPresetFilter);
    list.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'goal-preset__empty';
      empty.textContent = 'Для этого расположения пока нет сохранённых пресетов.';
      list.append(empty);
      return;
    }
    filtered.forEach((preset) => {
      const item = document.createElement('div');
      item.className = 'goal-preset-wrap';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'goal-preset';
      button.dataset.presetId = preset.id;
      button.setAttribute('aria-pressed', state.activeGoalPreset === preset.id ? 'true' : 'false');
      button.setAttribute('aria-label', `Применить пресет «${preset.name}»`);
      const label = document.createElement('span');
      label.className = 'goal-preset__label';
      label.textContent = preset.name;
      const mock = document.createElement('span');
      mock.className = 'goal-preset__mock';
      mock.dataset.layout = preset.layout || 'horizontal';
      const panelColor = safePresetColor(preset.settings.goalPanelColor, '#11151d');
      const panelOpacity = Number(preset.settings.goalPanelOpacity ?? 94);
      mock.style.background = preset.settings.goalPanel === false || ['0', 'false'].includes(String(preset.settings.goalPanel).toLowerCase())
        ? 'transparent'
        : colorWithAlpha(panelColor, panelOpacity);
      mock.style.borderColor = safePresetColor(preset.settings.goalCardBorderColor, '#ff9a08');
      mock.style.borderWidth = preset.settings.goalCardBorder === false || ['0', 'false'].includes(String(preset.settings.goalCardBorder).toLowerCase())
        ? '0'
        : `${Math.max(0, Math.min(10, Number(preset.settings.goalCardBorderWidth) || 1))}px`;
      mock.style.borderRadius = `${Math.max(0, Math.min(64, Number(preset.settings.goalCardRadius) || 0))}px`;
      const title = document.createElement('span');
      title.className = 'goal-preset__mock-title';
      title.textContent = byId('goal-title').value.trim() || 'ЦЕЛЬ СТРИМА';
      title.style.color = safePresetColor(preset.settings.goalTitleColor, '#ffffff');
      title.style.textAlign = ['left', 'center', 'right'].includes(preset.settings.goalTitleAlign) ? preset.settings.goalTitleAlign : 'center';
      const track = document.createElement('span');
      track.className = 'goal-preset__mock-track';
      track.style.height = `${Math.max(4, Math.min(32, Number(preset.settings.goalIndicatorHeight) || 14))}px`;
      track.style.borderRadius = `${Math.max(0, Math.min(48, Number(preset.settings.goalIndicatorRadius) || 0))}px`;
      track.style.background = colorWithAlpha(safePresetColor(preset.settings.goalTrackColor, '#151820'), Number(preset.settings.goalTrackOpacity ?? 100));
      track.style.borderColor = safePresetColor(preset.settings.goalIndicatorBorderColor, '#ffffff');
      track.style.borderWidth = preset.settings.goalIndicatorBorder === false || ['0', 'false'].includes(String(preset.settings.goalIndicatorBorder).toLowerCase())
        ? '0'
        : `${Math.max(0, Math.min(10, Number(preset.settings.goalIndicatorBorderWidth) || 1))}px`;
      const fill = document.createElement('span');
      fill.className = 'goal-preset__mock-fill';
      const fillStart = safePresetColor(preset.settings.goalFillColor, '#ff9000');
      const fillEnd = safePresetColor(preset.settings.goalFillEndColor, fillStart);
      fill.style.background = preset.settings.goalGradient === false || ['0', 'false'].includes(String(preset.settings.goalGradient).toLowerCase())
        ? fillStart
        : `linear-gradient(${Math.max(0, Math.min(360, Number(preset.settings.goalGradientAngle) || 0))}deg, ${fillStart}, ${fillEnd})`;
      track.append(fill);
      const value = document.createElement('span');
      value.className = 'goal-preset__mock-value';
      value.textContent = '2 800 / 5 600 RUB';
      value.style.color = safePresetColor(preset.settings.goalValueColor, '#ffffff');
      mock.append(title, track, value);
      button.append(label, mock);
      button.addEventListener('click', () => {
        if (preset.id === 'current') {
          state.activeGoalPreset = 'current';
          renderGoalPresets();
          return;
        }
        applyGoalDesignSettings(preset.settings, preset.id);
        if (preset.saved) byId('goal-design').value = 'custom';
      });
      item.append(button);
      if (preset.saved) {
        const actions = document.createElement('div');
        actions.className = 'goal-preset__actions';
        const addAction = (text, name, modifier, handler) => {
          const action = document.createElement('button');
          action.type = 'button';
          action.className = `goal-preset__action${modifier ? ` goal-preset__action--${modifier}` : ''}`;
          action.textContent = text;
          action.title = name;
          action.setAttribute('aria-label', `${name}: ${preset.name}`);
          action.addEventListener('click', handler);
          actions.append(action);
        };
        addAction('Переим.', 'Переименовать пресет', '', () => renameGoalPreset(preset.id));
        addAction('Дубль', 'Дублировать пресет', '', () => duplicateGoalPreset(preset.id));
        addAction('Удалить', 'Удалить пресет', 'delete', () => deleteGoalPreset(preset.id));
        item.append(actions);
      }
      list.append(item);
    });
  }

  function updateGoalPreview() {
    const frame = byId('goal-preview-frame');
    if (!frame) return;
    const url = new URL('overlay.html', window.location.href);
    const params = url.searchParams;
    const widgetType = activeModuleConfig().type;
    params.set('type', widgetType);
    params.set('theme', byId('theme-select').value || 'Neon');
    params.set('demo', '1');
    params.set('preview', '1');
    params.set('status', '0');
    params.set('debug', '0');
    params.set('sourceMode', 'providers');
    params.set('sound', '0');
    params.set('confetti', '0');
    params.set('fx', '0');
    params.set('alertScale', String(Math.max(50, Math.min(150, Number(byId('alert-scale').value) || 100))));
    params.set('alertPosition', byId('alert-position').value);
    params.set('alertAlign', byId('alert-align').value);
    if (widgetType === 'alerts') {
      params.set('min', String(Math.max(0, Number(byId('minimum').value) || 0)));
      params.set('duration', String(Math.max(2, Math.min(30, Number(byId('duration').value) || 6))));
      params.set('types', Array.from(document.querySelectorAll('.event-grid input[type="checkbox"]:checked')).map((input) => input.value).join(','));
      params.set('alertLayout', byId('alert-layout').value);
      params.set('alertWidth', String(Math.max(380, Math.min(960, Number(byId('alert-width').value) || 640))));
      params.set('alertSurface', byId('alert-surface').value);
      if (byId('alert-radius-auto').getAttribute('aria-pressed') !== 'true') params.set('alertRadius', String(byId('alert-radius').value));
      else params.delete('alertRadius');
      if (byId('alert-padding-auto').getAttribute('aria-pressed') !== 'true') params.set('alertPadding', String(byId('alert-padding').value));
      else params.delete('alertPadding');
      params.set('showAlertMessage', byId('alert-show-message').checked ? '1' : '0');
      params.set('showAlertAmount', byId('alert-show-amount').checked ? '1' : '0');
      params.set('showAlertBadge', byId('alert-show-badge').checked ? '1' : '0');
      params.set('showAlertFooter', byId('alert-show-footer').checked ? '1' : '0');
      params.set('showAlertBrand', byId('alert-show-brand').checked ? '1' : '0');
      params.set('showAlertEyebrow', byId('alert-show-eyebrow').checked ? '1' : '0');
      if (AnimationDesigner) AnimationDesigner.writeParams(params, byId('alert-animation-settings'));
    } else if (widgetType === 'fundraiser') {
      params.set('goalTitle', byId('goal-title').value.trim().slice(0, 80) || 'Цель стрима');
      params.set('goalTarget', String(Math.max(1, Math.min(1000000000, Number(byId('goal-target').value) || 10000))));
      params.set('goalCurrent', String(Math.max(0, Math.min(1000000000, Number(byId('goal-current').value) || 0))));
      params.set('goalCurrency', byId('goal-currency').value.trim().slice(0, 8) || '₽');
      params.set('goalCurrencyDisplay', byId('goal-currency-display').value);
      params.set('goalAuto', '0');
      Object.entries(readGoalDesignSettings()).forEach(([key, value]) => params.set(key, value));
    } else if (widgetType === 'top-donors') {
      params.set('topPeriod', byId('top-donors-period').value);
      params.set('topLimit', byId('top-donors-limit').value);
      params.set('topCurrency', byId('top-donors-currency').value.trim().slice(0, 8) || '₽');
      params.set('topTitle', byId('top-donors-title').value.trim().slice(0, 80) || 'Топ донатеров');
      params.set('topMetric', byId('top-donors-metric').value);
      params.set('topLayout', byId('top-donors-layout').value);
      params.set('topRank', byId('top-donors-show-rank').checked ? '1' : '0');
      params.set('topCount', byId('top-donors-show-count').checked ? '1' : '0');
    } else if (widgetType === 'recent-donations') {
      params.set('recentLimit', byId('recent-donations-limit').value);
      params.set('recentTitle', byId('recent-donations-title').value.trim().slice(0, 80) || 'Последние донаты');
      params.set('recentLayout', byId('recent-donations-layout').value);
    }
    if (frame.src !== url.href) frame.src = url.href;
  }

  function scheduleGoalPreview() {
    if (!byId('goal-preview-frame')) return;
    if (state.goalPreviewTimer) window.clearTimeout(state.goalPreviewTimer);
    state.goalPreviewTimer = window.setTimeout(updateGoalPreview, 180);
  }

  function setGoalPreviewGameBackground(enabled, persist) {
    const stage = byId('goal-preview-stage');
    if (!stage) return;
    const visible = Boolean(enabled);
    stage.dataset.gameBackground = visible ? 'on' : 'off';
    const toggle = byId('goal-preview-game-background');
    if (toggle && toggle.checked !== visible) toggle.checked = visible;
    if (persist !== false) {
      try { window.localStorage.setItem('minichat-goal-preview-game-background', visible ? '1' : '0'); } catch (_) {}
    }
  }

  function saveCurrentGoalPreset() {
    const enteredName = window.prompt('Название пресета:', 'Мой дизайн сбора');
    const name = normalizeGoalPresetName(enteredName);
    if (!name) return;
    const saved = loadSavedGoalPresets();
    const existing = saved.find((preset) => preset.name.toLowerCase() === name.toLowerCase());
    const settings = readGoalDesignSettings();
    if (existing) {
      if (!window.confirm(`Пресет «${existing.name}» уже есть. Перезаписать его текущими настройками?`)) return;
      const next = saved.map((preset) => preset.id === existing.id ? { ...preset, name, settings } : preset);
      if (!storeSavedGoalPresets(next)) return;
      state.activeGoalPreset = existing.id;
      renderGoalPresets();
      setMessage(byId('settings-message'), `Пресет «${name}» обновлён.`, 'success');
      return;
    }
    if (saved.length >= GOAL_PRESET_LIMIT) {
      setMessage(byId('settings-message'), `Достигнут лимит: не более ${GOAL_PRESET_LIMIT} пользовательских пресетов. Удали ненужный или экспортируй его.`, 'error');
      return;
    }
    const preset = { id: makeGoalPresetId(saved), name, settings };
    if (!storeSavedGoalPresets([preset, ...saved])) return;
    state.activeGoalPreset = preset.id;
    renderGoalPresets();
    setMessage(byId('settings-message'), `Пресет «${preset.name}» сохранён в этом OBS Dock.`, 'success');
  }

  function renameGoalPreset(presetId) {
    const preset = state.savedGoalPresets.find((item) => item.id === presetId);
    if (!preset) return;
    const enteredName = window.prompt('Новое название пресета:', preset.name);
    const name = normalizeGoalPresetName(enteredName);
    if (!name || name === preset.name) return;
    if (presetNameExists(name, state.savedGoalPresets, preset.id)) {
      setMessage(byId('settings-message'), 'Пресет с таким названием уже существует.', 'error');
      return;
    }
    const next = state.savedGoalPresets.map((item) => item.id === preset.id ? { ...item, name } : item);
    if (!storeSavedGoalPresets(next)) return;
    setMessage(byId('settings-message'), `Пресет переименован в «${name}».`, 'success');
  }

  function duplicateGoalPreset(presetId) {
    const preset = state.savedGoalPresets.find((item) => item.id === presetId);
    if (!preset) return;
    if (state.savedGoalPresets.length >= GOAL_PRESET_LIMIT) {
      setMessage(byId('settings-message'), `Достигнут лимит: не более ${GOAL_PRESET_LIMIT} пользовательских пресетов.`, 'error');
      return;
    }
    const copy = {
      id: makeGoalPresetId(state.savedGoalPresets),
      name: uniqueGoalPresetName(preset.name, state.savedGoalPresets, 'копия'),
      settings: { ...preset.settings },
    };
    if (!storeSavedGoalPresets([copy, ...state.savedGoalPresets])) return;
    setMessage(byId('settings-message'), `Создана копия «${copy.name}».`, 'success');
  }

  function deleteGoalPreset(presetId) {
    const preset = state.savedGoalPresets.find((item) => item.id === presetId);
    if (!preset || !window.confirm(`Удалить пресет «${preset.name}»?`)) return;
    const next = state.savedGoalPresets.filter((item) => item.id !== preset.id);
    if (!storeSavedGoalPresets(next)) return;
    if (state.activeGoalPreset === preset.id) state.activeGoalPreset = 'current';
    renderGoalPresets();
    setMessage(byId('settings-message'), `Пресет «${preset.name}» удалён.`, 'success');
  }

  function exportGoalPresets() {
    if (!state.savedGoalPresets.length) {
      setMessage(byId('settings-message'), 'Нет пользовательских пресетов для экспорта.', 'error');
      return;
    }
    try {
      const payload = GoalPresetStore.exportPayload(state.savedGoalPresets);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `minichat-goal-presets-${new Date().toISOString().slice(0, 10)}.json`;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
      setMessage(byId('settings-message'), `Экспортировано пресетов: ${state.savedGoalPresets.length}.`, 'success');
    } catch (_) {
      setMessage(byId('settings-message'), 'Не удалось подготовить JSON-файл для скачивания.', 'error');
    }
  }

  async function importGoalPresetFile(file) {
    const input = byId('goal-preset-file');
    if (!file) return;
    try {
      if (Number(file.size) > MAX_GOAL_PRESET_IMPORT_BYTES) {
        throw new Error('Файл слишком большой. Максимальный размер — 256 КБ.');
      }
      const parsed = JSON.parse(await file.text());
      const result = GoalPresetStore.mergeImport(parsed, state.savedGoalPresets, GOAL_DESIGN_FIELDS, Engine, themes);
      if (!result.importedCount) {
        throw new Error(`Уже сохранено максимальное число пресетов (${GOAL_PRESET_LIMIT}). Удали несколько перед импортом.`);
      }
      if (!storeSavedGoalPresets(result.presets)) return;
      const invalidCount = result.invalidCount;
      const fullCount = result.fullCount;
      const details = [
        invalidCount ? `некорректных: ${invalidCount}` : '',
        fullCount ? `не поместилось из-за лимита: ${fullCount}` : '',
      ].filter(Boolean).join('; ');
      setMessage(byId('settings-message'), `Импортировано пресетов: ${result.importedCount}${details ? ` · пропущено ${details}` : ''}.`, 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message || 'Не удалось прочитать файл пресетов.', 'error');
    } finally {
      if (input) input.value = '';
    }
  }

  function handleTabListKeydown(event, selector, onSelect) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabList = event.currentTarget.closest('[role="tablist"]');
    if (!tabList) return;
    const tabs = Array.from(tabList.querySelectorAll(selector)).filter((tab) => !tab.disabled);
    const currentIndex = tabs.indexOf(event.currentTarget);
    if (currentIndex < 0 || tabs.length < 2) return;
    event.preventDefault();
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? tabs.length - 1
        : event.key === 'ArrowRight' ? (currentIndex + 1) % tabs.length
          : (currentIndex - 1 + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    nextTab.focus();
    onSelect(nextTab);
  }

  function selectGoalTab(name) {
    document.querySelectorAll('[data-goal-tab]').forEach((button) => {
      const active = button.dataset.goalTab === name;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('[data-goal-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.goalPanel !== name;
    });
  }

  function renderFundraiserStatus(status) {
    const live = byId('goal-live-status');
    if (!live) return;
    if (status && status.fundraiser && Date.now() - Number(status.updatedAt) <= 10000) {
      const currency = state.sourceUrl ? Engine.readConfig(new URL(state.sourceUrl).search, themes).fundraiserCurrency : '₽';
      const percent = Math.min(100, status.fundraiser.current / Math.max(1, status.fundraiser.target) * 100);
      live.textContent = `В источнике: ${formatFundraiserValue(status.fundraiser.current, currency)} из ${formatFundraiserValue(status.fundraiser.target, currency)} (${Math.round(percent)}%).`;
    } else if (state.activeModule === 'fundraiser') {
      live.textContent = 'Ожидаем состояние виджета. Убедитесь, что Browser Source включён и подключён к Dock.';
    } else {
      live.textContent = '';
    }
  }

  function fundraiserSettingsApplied() {
    if (!state.sourceUrl) return false;
    const params = new URL(state.sourceUrl).searchParams;
    if (params.get('type') !== 'fundraiser') return false;
    const applied = Engine.readConfig(params, themes);
    const title = byId('goal-title').value.trim().slice(0, 80) || 'Цель стрима';
    const target = Number(byId('goal-target').value);
    const currency = byId('goal-currency').value.trim().slice(0, 8) || '₽';
    const requestedCurrency = Engine.readConfig(new URLSearchParams({ goalCurrency: currency }), themes).fundraiserCurrency;
    return applied.fundraiserTitle === title
      && applied.fundraiserTarget === target
      && applied.fundraiserCurrency === requestedCurrency
      && applied.fundraiserAuto === byId('goal-auto').checked;
  }

  function fundraiserWidgetReady() {
    if (!fundraiserSettingsApplied()) return false;
    const status = state.moduleStatus;
    const age = status ? Date.now() - Number(status.updatedAt) : Number.NaN;
    if (!status || !status.fundraiser || !Number.isFinite(age) || age > 10000) return false;
    const expected = Engine.readConfig(new URL(state.sourceUrl).search, themes);
    const live = status.fundraiser;
    return Number(live.target) === expected.fundraiserTarget
      && Number(live.seed) === expected.fundraiserCurrent
      && live.currency === expected.fundraiserCurrency
      && live.auto === expected.fundraiserAuto;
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

  function renderAlertAnimationSettings() {
    const host = byId('alert-animation-settings');
    if (AnimationDesigner && host) AnimationDesigner.render(host);
  }

  function fillSettings(urlValue) {
    const url = new URL(urlValue);
    const params = url.searchParams;
    const overlayConfig = Engine.readConfig(params, themes);
    if (AnimationDesigner) AnimationDesigner.applyConfig(byId('alert-animation-settings'), overlayConfig);
    byId('event-source-mode').value = overlayConfig.eventSourceMode;
    byId('overlay-mode').value = activeModuleConfig().type;
    updateOverlayMode();
    const selectedTheme = themes.some((theme) => theme.id === params.get('theme')) ? params.get('theme') : (themes[0] && themes[0].id) || 'Neon';
    byId('theme-select').value = selectedTheme;
    byId('overlay-ws-url').value = params.get('ws') || Engine.DEFAULT_WS;
    byId('ignore-minichat-donations').checked = booleanParam(params, 'ignoreMinichatDonations', false);
    byId('top-donors-period').value = overlayConfig.topDonorsPeriod;
    byId('top-donors-limit').value = String(overlayConfig.topDonorsLimit);
    byId('top-donors-currency').value = overlayConfig.topDonorsCurrency;
    byId('top-donors-title').value = overlayConfig.topDonorsTitle;
    byId('top-donors-metric').value = overlayConfig.topDonorsMetric;
    byId('top-donors-layout').value = overlayConfig.topDonorsLayout;
    byId('top-donors-show-rank').checked = overlayConfig.topDonorsShowRank;
    byId('top-donors-show-count').checked = overlayConfig.topDonorsShowCount;
    byId('recent-donations-limit').value = String(overlayConfig.recentDonationsLimit);
    byId('recent-donations-title').value = overlayConfig.recentDonationsTitle;
    byId('recent-donations-layout').value = overlayConfig.recentDonationsLayout;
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
    const volume = params.has('volume') ? Math.max(0, Math.min(100, Number(params.get('volume')) || 0)) : 70;
    byId('sound-volume').value = String(volume);
    byId('sound-volume-output').textContent = `${volume}%`;
    byId('sound-scheme').value = ['classic', 'retro', 'bubble', 'crystal', 'spooky'].includes(params.get('soundScheme')) ? params.get('soundScheme') : 'classic';
    const alertScale = Math.max(50, Math.min(150, Number(params.get('alertScale')) || 100));
    byId('alert-scale').value = String(alertScale);
    byId('alert-scale-output').textContent = `${alertScale}%`;
    byId('alert-position').value = ['top', 'center', 'bottom'].includes(params.get('alertPosition')) ? params.get('alertPosition') : 'bottom';
    byId('alert-align').value = ['left', 'center', 'right'].includes(params.get('alertAlign')) ? params.get('alertAlign') : 'center';
    byId('alert-layout').value = overlayConfig.alertLayout;
    byId('alert-surface').value = overlayConfig.alertSurface;
    byId('alert-width').value = String(overlayConfig.alertWidth);
    byId('alert-width-output').textContent = `${overlayConfig.alertWidth} px`;
    byId('alert-radius').value = String(overlayConfig.alertRadius === null ? 14 : overlayConfig.alertRadius);
    byId('alert-radius-auto').setAttribute('aria-pressed', overlayConfig.alertRadius === null ? 'true' : 'false');
    byId('alert-radius-output').textContent = overlayConfig.alertRadius === null ? 'По макету' : `${overlayConfig.alertRadius} px`;
    byId('alert-padding').value = String(overlayConfig.alertPadding === null ? 22 : overlayConfig.alertPadding);
    byId('alert-padding-auto').setAttribute('aria-pressed', overlayConfig.alertPadding === null ? 'true' : 'false');
    byId('alert-padding-output').textContent = overlayConfig.alertPadding === null ? 'По макету' : `${overlayConfig.alertPadding} px`;
    byId('alert-show-message').checked = overlayConfig.alertShowMessage;
    byId('alert-show-amount').checked = overlayConfig.alertShowAmount;
    byId('alert-show-badge').checked = overlayConfig.alertShowBadge;
    byId('alert-show-footer').checked = overlayConfig.alertShowFooter;
    byId('alert-show-brand').checked = overlayConfig.alertShowBrand;
    byId('alert-show-eyebrow').checked = overlayConfig.alertShowEyebrow;
    byId('confetti-enabled').checked = booleanParam(params, 'confetti', true);
    byId('ambient-enabled').checked = booleanParam(params, 'fx', false);
    byId('status-enabled').checked = booleanParam(params, 'status', booleanParam(params, 'debug', true));
    byId('demo-enabled').checked = booleanParam(params, 'demo', false);
    byId('goal-title').value = overlayConfig.fundraiserTitle;
    byId('goal-target').value = String(overlayConfig.fundraiserTarget);
    byId('goal-current').value = String(overlayConfig.fundraiserCurrent);
    byId('goal-currency').value = overlayConfig.fundraiserCurrencyInput;
    byId('goal-currency-display').value = overlayConfig.fundraiserCurrencyDisplay;
    updateGoalCurrencySuffix();
    byId('goal-auto').checked = overlayConfig.fundraiserAuto;
    const goalDesignSettings = Object.fromEntries(GOAL_DESIGN_FIELDS.map((field) => [field.param, overlayConfig[field.config]]));
    state.activeGoalPreset = 'current';
    state.savedGoalPresets = loadSavedGoalPresets();
    applyGoalDesignSettings(goalDesignSettings, 'current');
  }

  function renderModuleStatus(result) {
    const now = Date.now();
    const status = result && result.status;
    state.moduleStatus = status || null;
    saveActiveModuleBinding();
    renderFundraiserStatus(status);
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
      'provider-only': ['connected', 'Прямые платформы · без MiniChat'],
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
    const controlId = state.controlId;
    if (!controlId || !state.connected) return;
    try {
      const result = await api(`/api/control/status?controlId=${encodeURIComponent(controlId)}`);
      if (controlId !== state.controlId) return;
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

  async function applyUrl(urlValue, successMessage, targetName) {
    const moduleId = state.activeModule;
    const inputName = targetName || state.sourceName;
    if (!inputName) throw new Error('Сначала выберите Browser Source в текущем разделе.');
    const body = { inputName, url: urlValue };
    const width = Number(byId('source-width').value);
    const height = Number(byId('source-height').value);
    if (!Number.isInteger(width) || width < 320 || width > 7680 || !Number.isInteger(height) || height < 180 || height > 4320) {
      throw new Error('Размер Browser Source должен быть целым числом: 320–7680 × 180–4320 px.');
    }
    body.width = width;
    body.height = height;
    const result = await api('/api/obs/source/apply', {
      method: 'POST',
      body,
    });
    const selectedSource = state.sources.find((source) => source.inputName === inputName);
    if (selectedSource) selectedSource.url = result.url;
    if (inputName === state.sourceName && moduleId === state.activeModule) {
      state.sourceUrl = result.url;
      saveActiveModuleBinding();
      renderModuleAddress(moduleId);
      setMessage(byId('settings-message'), successMessage || 'Настройки применены к Browser Source.', 'success');
      window.setTimeout(pollModuleStatus, 900);
    }
    return result;
  }

  async function loadSource(inputName) {
    const moduleId = state.activeModule;
    const binding = state.moduleBindings[moduleId];
    const sequence = ++state.sourceLoadSequence;
    if (inputName && isSourceAssignedElsewhere(inputName, moduleId)) {
      sourceSelect(moduleId).value = binding.sourceName || '';
      setMessage(byId('module-detail'), `Этот Browser Source уже назначен разделу «${MODULES[MODULE_IDS.find((id) => state.moduleBindings[id].sourceName === inputName)].label}». Выбери другой источник.`, 'error');
      return;
    }
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = null;
    state.sourceName = '';
    state.sourceUrl = '';
    state.controlId = '';
    state.moduleStatus = null;
    binding.sourceName = inputName || '';
    binding.sourceUrl = '';
    binding.controlId = '';
    binding.status = null;
    populateModuleSourceSelects(state.sources);
    byId('overlay-controls').hidden = true;
    renderModuleAddress(moduleId);
    if (!inputName) {
      setPill(byId('module-state-pill'), 'offline', 'Источник не выбран');
      setMessage(byId('module-detail'), `Выбери отдельный Browser Source для раздела «${MODULES[moduleId].label}».`, '');
      return;
    }
    setPill(byId('module-state-pill'), 'connecting', 'Читаем источник…');
    try {
      const source = await api(`/api/obs/source?name=${encodeURIComponent(inputName)}`);
      if (sequence !== state.sourceLoadSequence || moduleId !== state.activeModule) return;
      byId('source-width').value = String(Math.round(Number(source.width) || 1920));
      byId('source-height').value = String(Math.round(Number(source.height) || 1080));
      state.sourceName = source.inputName;
      let url = new URL(source.url);
      const originalType = url.searchParams.get('type');
      const moduleType = MODULES[moduleId].type;
      const originalControlId = url.searchParams.get('controlId');
      const controlId = getSourceControlId(source.inputName, originalControlId);
      const localControlUrl = window.location.origin;
      const needsBridgeUpdate = originalType !== moduleType
        || originalControlId !== controlId
        || url.searchParams.get('controlUrl') !== localControlUrl
        || (!url.searchParams.has('status') && !url.searchParams.has('debug'));
      url.searchParams.set('type', moduleType);
      url.searchParams.set('controlId', controlId);
      if (needsBridgeUpdate) {
        url.searchParams.set('controlUrl', localControlUrl);
        if (!url.searchParams.has('status') && !url.searchParams.has('debug')) url.searchParams.set('status', '1');
        const applied = await applyUrl(url.href, 'Оверлей привязан к разделу Dock.', source.inputName);
        url = new URL(applied.url);
      }
      if (sequence !== state.sourceLoadSequence || moduleId !== state.activeModule) return;
      state.sourceUrl = url.href;
      state.controlId = controlId;
      saveActiveModuleBinding();
      renderModuleAddress(moduleId);
      fillSettings(state.sourceUrl);
      byId('overlay-controls').hidden = false;
      setMessage(byId('settings-message'), 'Изменения сохраняются только в активном разделе. Нажми «Применить в OBS» после редактирования.', '');
      setPill(byId('module-state-pill'), 'connecting', 'Ждём ответ оверлея…');
      setMessage(byId('module-detail'), `Источник «${state.sourceName}» закреплён за разделом «${MODULES[moduleId].label}».`, '');
      startModulePolling();
      renderModuleNavigation();
    } catch (error) {
      if (sequence !== state.sourceLoadSequence || moduleId !== state.activeModule) return;
      state.sourceName = '';
      state.sourceUrl = '';
      state.controlId = '';
      state.moduleStatus = null;
      binding.sourceName = '';
      binding.sourceUrl = '';
      binding.controlId = '';
      binding.status = null;
      populateModuleSourceSelects(state.sources);
      byId('overlay-controls').hidden = true;
      renderModuleAddress(moduleId);
      setPill(byId('module-state-pill'), 'error', 'Не удалось открыть источник');
      setMessage(byId('module-detail'), error.message, 'error');
    }
  }

  function moduleFromUrl(value) {
    try {
      const type = new URL(value).searchParams.get('type');
      return MODULES[type] ? type : '';
    } catch (_) {
      return '';
    }
  }

  function populateModuleSourceSelects(sources) {
    MODULE_IDS.forEach((moduleId) => {
      const select = sourceSelect(moduleId);
      select.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = sources.length ? 'Выбери Browser Source…' : 'Оверлеи не найдены';
      select.append(placeholder);
      sources.forEach((source) => {
        const option = document.createElement('option');
        option.value = source.inputName;
        option.textContent = source.inputName;
        option.disabled = isSourceAssignedElsewhere(source.inputName, moduleId);
        select.append(option);
      });
      select.disabled = !state.connected;
      select.value = state.moduleBindings[moduleId].sourceName || '';
    });
  }

  async function refreshSources(preferredName) {
    if (!state.connected) return;
    saveActiveModuleBinding();
    const activeId = state.activeModule;
    const loadSequence = state.sourceLoadSequence;
    const refreshSequence = ++state.sourceRefreshSequence;
    const preferred = preferredName || sourceSelect(activeId).value || state.moduleBindings[activeId].sourceName;
    try {
      const result = await api('/api/obs/sources');
      if (refreshSequence !== state.sourceRefreshSequence) return;
      const sources = Array.isArray(result.sources) ? result.sources : [];
      if (activeId !== state.activeModule || loadSequence !== state.sourceLoadSequence) {
        state.sources = sources;
        populateModuleSourceSelects(sources);
        return;
      }
      state.sources = sources;
      const sourceNames = new Set(sources.map((source) => source.inputName));
      const claimed = new Set();
      MODULE_IDS.forEach((moduleId) => {
        const binding = state.moduleBindings[moduleId];
        if (!sourceNames.has(binding.sourceName) || claimed.has(binding.sourceName)) {
          binding.sourceName = '';
          binding.sourceUrl = '';
          binding.controlId = '';
          binding.status = null;
        } else if (binding.sourceName) {
          claimed.add(binding.sourceName);
        }
      });
      if (preferred && sourceNames.has(preferred) && !MODULE_IDS.some((id) => id !== activeId && state.moduleBindings[id].sourceName === preferred)) {
        const activeBinding = state.moduleBindings[activeId];
        if (activeBinding.sourceName && activeBinding.sourceName !== preferred) claimed.delete(activeBinding.sourceName);
        activeBinding.sourceName = preferred;
        claimed.add(preferred);
      }
      MODULE_IDS.forEach((moduleId) => {
        const binding = state.moduleBindings[moduleId];
        if (binding.sourceName) return;
        const candidate = sources.find((source) => !claimed.has(source.inputName) && moduleFromUrl(source.url) === moduleId);
        if (candidate) {
          binding.sourceName = candidate.inputName;
          binding.sourceUrl = candidate.url;
          claimed.add(candidate.inputName);
        }
      });
      populateModuleSourceSelects(sources);
      byId('refresh-sources').disabled = false;
      if (!sources.length) {
        MODULE_IDS.forEach((moduleId) => {
          state.moduleBindings[moduleId] = { sourceName: '', sourceUrl: '', controlId: '', status: null };
        });
        state.sourceLoadSequence += 1;
        state.sourceName = '';
        state.sourceUrl = '';
        state.controlId = '';
        state.moduleStatus = null;
        byId('overlay-controls').hidden = true;
        if (state.pollTimer) clearInterval(state.pollTimer);
        state.pollTimer = null;
        setPill(byId('module-state-pill'), 'offline', 'Нет источника');
        setMessage(byId('module-detail'), 'Не найден Browser Source с overlay.html. Добавь отдельные источники для уведомлений и сбора, затем обнови список.', '');
        MODULE_IDS.forEach(renderModuleAddress);
        populateModuleSourceSelects(sources);
        return;
      }
      const selected = state.moduleBindings[activeId].sourceName;
      sourceSelect(activeId).value = selected || '';
      await loadSource(selected || '');
      MODULE_IDS.forEach(renderModuleAddress);
    } catch (error) {
      setMessage(byId('obs-message'), error.message, 'error');
    }
  }

  function buildSettingsUrl() {
    if (!state.sourceUrl || !state.controlId) throw new Error('Сначала выберите Browser Source.');
    const widgetType = activeModuleConfig().type;
    const eventSourceMode = widgetType === 'top-donors'
      ? 'providers'
      : ['both', 'providers', 'minichat'].includes(byId('event-source-mode').value)
        ? byId('event-source-mode').value
        : 'both';
    const usesMiniChat = widgetType !== 'top-donors' && eventSourceMode !== 'providers';
    if (usesMiniChat && !validateSocketUrl(byId('overlay-ws-url').value)) throw new Error('Укажите корректный ws:// или wss:// адрес MiniChat.');
    const url = new URL(state.sourceUrl);
    const params = url.searchParams;
    const min = Math.max(0, Math.min(1000000000, Number(byId('minimum').value) || 0));
    const duration = Math.max(2, Math.min(30, Number(byId('duration').value) || 6));
    params.set('type', widgetType);
    params.set('theme', byId('theme-select').value || 'Neon');
    params.set('sourceMode', eventSourceMode);
    if (usesMiniChat) params.set('ws', byId('overlay-ws-url').value.trim());
    else params.delete('ws');
    params.set('ignoreMinichatDonations', eventSourceMode === 'both' && byId('ignore-minichat-donations').checked ? '1' : '0');
    params.set('min', String(min));
    params.set('duration', String(duration));
    params.set('types', Array.from(document.querySelectorAll('.event-grid input[type="checkbox"]:checked')).map((input) => input.value).join(','));
    if (widgetType === 'alerts' && AnimationDesigner) AnimationDesigner.writeParams(params, byId('alert-animation-settings'));
    params.set('sound', byId('sound-enabled').checked ? '1' : '0');
    params.set('volume', String(Math.max(0, Math.min(100, Number(byId('sound-volume').value) || 0))));
    params.set('soundScheme', byId('sound-scheme').value);
    params.set('alertScale', String(Math.max(50, Math.min(150, Number(byId('alert-scale').value) || 100))));
    params.set('alertPosition', byId('alert-position').value);
    params.set('alertAlign', byId('alert-align').value);
    if (widgetType === 'alerts') {
      params.set('alertLayout', byId('alert-layout').value);
      params.set('alertWidth', String(Math.max(380, Math.min(960, Number(byId('alert-width').value) || 640))));
      params.set('alertSurface', byId('alert-surface').value);
      if (byId('alert-radius-auto').getAttribute('aria-pressed') !== 'true') {
        params.set('alertRadius', String(Math.max(0, Math.min(40, Number(byId('alert-radius').value) || 0))));
      } else {
        params.delete('alertRadius');
      }
      if (byId('alert-padding-auto').getAttribute('aria-pressed') !== 'true') {
        params.set('alertPadding', String(Math.max(10, Math.min(48, Number(byId('alert-padding').value) || 22))));
      } else {
        params.delete('alertPadding');
      }
      params.set('showAlertMessage', byId('alert-show-message').checked ? '1' : '0');
      params.set('showAlertAmount', byId('alert-show-amount').checked ? '1' : '0');
      params.set('showAlertBadge', byId('alert-show-badge').checked ? '1' : '0');
      params.set('showAlertFooter', byId('alert-show-footer').checked ? '1' : '0');
      params.set('showAlertBrand', byId('alert-show-brand').checked ? '1' : '0');
      params.set('showAlertEyebrow', byId('alert-show-eyebrow').checked ? '1' : '0');
    }
    if (widgetType === 'fundraiser') {
      const target = Number(byId('goal-target').value);
      const current = Number(byId('goal-current').value);
      if (!Number.isFinite(target) || target < 1 || target > 1000000000) throw new Error('Цель сбора должна быть от 1 до 1 000 000 000.');
      if (!Number.isFinite(current) || current < 0 || current > 1000000000) throw new Error('Стартовая сумма должна быть от 0 до 1 000 000 000.');
      params.set('goalTitle', byId('goal-title').value.trim().slice(0, 80) || 'Цель стрима');
      params.set('goalTarget', String(target));
      params.set('goalCurrent', String(current));
      params.set('goalCurrency', byId('goal-currency').value.trim().slice(0, 8) || '₽');
      params.set('goalCurrencyDisplay', byId('goal-currency-display').value);
      params.set('goalAuto', byId('goal-auto').checked ? '1' : '0');
      const goalDesignSettings = readGoalDesignSettings();
      if (byId('goal-countdown-mode').value === 'deadline' && Number(goalDesignSettings.goalDeadline) <= Date.now()) {
        throw new Error('Укажи дату окончания сбора в будущем или отключи таймер.');
      }
      Object.entries(goalDesignSettings).forEach(([key, value]) => params.set(key, value));
    } else if (widgetType === 'top-donors') {
      const period = ['day', 'week', 'month', 'all'].includes(byId('top-donors-period').value) ? byId('top-donors-period').value : 'week';
      const limit = [3, 5, 10].includes(Number(byId('top-donors-limit').value)) ? Number(byId('top-donors-limit').value) : 3;
      const currency = byId('top-donors-currency').value.trim().slice(0, 8) || '₽';
      params.set('topPeriod', period);
      params.set('topLimit', String(limit));
      params.set('topCurrency', currency);
      params.set('topTitle', byId('top-donors-title').value.trim().slice(0, 80) || 'Топ донатеров');
      params.set('topMetric', ['amount', 'count'].includes(byId('top-donors-metric').value) ? byId('top-donors-metric').value : 'amount');
      params.set('topLayout', ['compact', 'cards', 'minimal'].includes(byId('top-donors-layout').value) ? byId('top-donors-layout').value : 'compact');
      params.set('topRank', byId('top-donors-show-rank').checked ? '1' : '0');
      params.set('topCount', byId('top-donors-show-count').checked ? '1' : '0');
    } else if (widgetType === 'recent-donations') {
      const limit = [3, 5, 10].includes(Number(byId('recent-donations-limit').value)) ? Number(byId('recent-donations-limit').value) : 5;
      params.set('recentLimit', String(limit));
      params.set('recentTitle', byId('recent-donations-title').value.trim().slice(0, 80) || 'Последние донаты');
      params.set('recentLayout', ['compact', 'cards', 'minimal'].includes(byId('recent-donations-layout').value) ? byId('recent-donations-layout').value : 'compact');
    }
    params.set('confetti', byId('confetti-enabled').checked ? '1' : '0');
    params.set('fx', byId('ambient-enabled').checked ? '1' : '0');
    params.set('status', byId('status-enabled').checked ? '1' : '0');
    params.delete('debug');
    params.set('demo', widgetType === 'top-donors' ? '0' : (byId('demo-enabled').checked ? '1' : '0'));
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

  async function sendFundraiserCommand(type, amount, successMessage) {
    if (state.activeModule !== 'fundraiser' || !fundraiserWidgetReady()) {
      throw new Error('Примени настройки сбора и дождись свежего статуса виджета в Dock перед корректировкой.');
    }
    const command = { type };
    if (amount !== undefined) command.amount = amount;
    await sendCommand(command);
    setMessage(byId('settings-message'), successMessage, 'success');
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
  document.querySelectorAll('#overlay-controls input:not([type="file"]), #overlay-controls select').forEach((input) => {
    input.addEventListener('input', scheduleGoalPreview);
    input.addEventListener('change', scheduleGoalPreview);
  });
  byId('goal-currency').addEventListener('input', () => {
    updateGoalCurrencySuffix();
    scheduleGoalPreview();
  });
  ['goal-title', 'goal-target', 'goal-current', 'goal-currency-display'].forEach((id) => {
    byId(id).addEventListener('input', scheduleGoalPreview);
    byId(id).addEventListener('change', scheduleGoalPreview);
  });
  GOAL_DESIGN_FIELDS.forEach((field) => {
    const input = byId(field.id);
    const handleDesignChange = () => {
      if (GOAL_CUSTOM_FIELD_IDS.has(field.id)) byId('goal-design').value = 'custom';
      refreshGoalOutputs();
      state.activeGoalPreset = 'current';
      renderGoalPresets();
      scheduleGoalPreview();
    };
    input.addEventListener('input', handleDesignChange);
    input.addEventListener('change', handleDesignChange);
  });
  selectGoalTab('elements');
  document.querySelectorAll('[data-goal-tab]').forEach((button) => {
    button.addEventListener('click', () => selectGoalTab(button.dataset.goalTab));
    button.addEventListener('keydown', (event) => handleTabListKeydown(
      event,
      '[data-goal-tab]',
      (tab) => selectGoalTab(tab.dataset.goalTab),
    ));
  });
  document.querySelectorAll('[data-goal-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      state.goalPresetFilter = button.dataset.goalFilter;
      document.querySelectorAll('[data-goal-filter]').forEach((filter) => filter.classList.toggle('is-active', filter === button));
      renderGoalPresets();
    });
  });
  byId('save-goal-preset').addEventListener('click', saveCurrentGoalPreset);
  byId('export-goal-presets').addEventListener('click', exportGoalPresets);
  byId('import-goal-presets').addEventListener('click', () => byId('goal-preset-file').click());
  byId('goal-preset-file').addEventListener('change', (event) => {
    const file = event.currentTarget.files && event.currentTarget.files[0];
    importGoalPresetFile(file);
  });
  byId('reset-goal-design').addEventListener('click', () => {
    byId('goal-design').value = 'theme';
    state.activeGoalPreset = 'current';
    renderGoalPresets();
    scheduleGoalPreview();
  });
  byId('theme-select').addEventListener('change', scheduleGoalPreview);
  const savedGoalPreviewBackground = (() => {
    try { return window.localStorage.getItem('minichat-goal-preview-game-background'); } catch (_) { return null; }
  })();
  setGoalPreviewGameBackground(savedGoalPreviewBackground === null ? true : savedGoalPreviewBackground === '1', false);
  byId('goal-preview-game-background').addEventListener('change', (event) => {
    setGoalPreviewGameBackground(event.currentTarget.checked);
  });
  refreshGoalOutputs();
  state.savedGoalPresets = loadSavedGoalPresets();
  renderGoalPresets();
  scheduleGoalPreview();
  renderAlertAnimationSettings();
  renderModuleNavigation();
  updateGoalCurrencySuffix();
  renderSetupWizard();
  byId('setup-wizard-toggle').addEventListener('click', () => {
    state.setupWizardExpanded = !state.setupWizardExpanded;
    writeLocalFlag(SETUP_WIZARD_EXPANDED_KEY, state.setupWizardExpanded);
    renderSetupWizard();
    if (state.setupWizardExpanded) byId('setup-wizard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  byId('wizard-open-obs').addEventListener('click', () => {
    byId('obs-heading').scrollIntoView({ behavior: 'smooth', block: 'center' });
    byId('obs-password').focus({ preventScroll: true });
  });
  byId('wizard-open-providers').addEventListener('click', () => {
    byId('donationalerts-advanced').open = true;
    byId('donation-sources-heading').scrollIntoView({ behavior: 'smooth', block: 'center' });
    byId('da-client-id').focus({ preventScroll: true });
  });
  byId('copy-obs-url').addEventListener('click', () => copyModuleUrl(state.activeModule));
  byId('wizard-copy-obs-url').addEventListener('click', () => copyModuleUrl(state.activeModule));
  byId('da-redirect-uri').textContent = new URL('/api/donations/donationalerts/callback', window.location.origin).href;
  byId('twitch-redirect-uri').textContent = new URL('/api/providers/twitch/callback', window.location.origin).href;
  byId('vklive-redirect-uri').textContent = new URL('/api/providers/vklive/callback', window.location.origin).href;
  byId('vklive-webhook-target').textContent = new URL('/api/providers/vklive/webhook', window.location.origin).href;
  byId('connect-donationalerts').addEventListener('click', connectDonationAlerts);
  byId('disconnect-donationalerts').addEventListener('click', () => disconnectDonationProvider('donationalerts'));
  byId('connect-donatepay').addEventListener('click', connectDonatePay);
  byId('disconnect-donatepay').addEventListener('click', () => disconnectDonationProvider('donatepay'));
  byId('connect-twitch').addEventListener('click', connectTwitch);
  byId('disconnect-twitch').addEventListener('click', disconnectTwitch);
  byId('connect-vklive').addEventListener('click', connectVkLive);
  byId('disconnect-vklive').addEventListener('click', disconnectVkLive);
  byId('save-vklive-webhook-key').addEventListener('click', saveVkLiveWebhookKey);
  byId('duration').addEventListener('input', () => {
    byId('duration-output').textContent = `${byId('duration').value} с`;
  });
  byId('sound-volume').addEventListener('input', () => {
    byId('sound-volume-output').textContent = `${byId('sound-volume').value}%`;
  });
  byId('alert-scale').addEventListener('input', () => {
    byId('alert-scale-output').textContent = `${byId('alert-scale').value}%`;
  });
  byId('alert-width').addEventListener('input', () => {
    byId('alert-width-output').textContent = `${byId('alert-width').value} px`;
  });
  byId('alert-radius').addEventListener('input', () => {
    byId('alert-radius-auto').setAttribute('aria-pressed', 'false');
    byId('alert-radius-output').textContent = `${byId('alert-radius').value} px`;
  });
  byId('alert-padding').addEventListener('input', () => {
    byId('alert-padding-auto').setAttribute('aria-pressed', 'false');
    byId('alert-padding-output').textContent = `${byId('alert-padding').value} px`;
  });
  byId('alert-radius-auto').addEventListener('click', () => {
    byId('alert-radius-auto').setAttribute('aria-pressed', 'true');
    byId('alert-radius-output').textContent = 'По макету';
  });
  byId('alert-padding-auto').addEventListener('click', () => {
    byId('alert-padding-auto').setAttribute('aria-pressed', 'true');
    byId('alert-padding-output').textContent = 'По макету';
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
  document.querySelectorAll('[data-module-tab]').forEach((button) => {
    button.addEventListener('click', () => switchModule(button.dataset.moduleTab));
    button.addEventListener('keydown', (event) => handleTabListKeydown(
      event,
      '[data-module-tab]',
      (tab) => switchModule(tab.dataset.moduleTab),
    ));
  });
  document.querySelectorAll('[data-control-tab]').forEach((button) => {
    button.addEventListener('click', () => selectControlTab(button.dataset.controlTab));
    button.addEventListener('keydown', (event) => handleTabListKeydown(
      event,
      '[data-control-tab]',
      (tab) => selectControlTab(tab.dataset.controlTab),
    ));
  });
  MODULE_IDS.forEach((moduleId) => {
    sourceSelect(moduleId).addEventListener('change', () => loadSource(sourceSelect(moduleId).value));
    byId(`copy-module-url-${moduleId}`).addEventListener('click', () => copyModuleUrl(moduleId));
  });
  byId('refresh-sources').addEventListener('click', () => refreshSources());
  byId('event-source-mode').addEventListener('change', () => {
    updateOverlayMode();
    setMessage(byId('settings-message'), 'Источник событий изменён для текущего Browser Source. Нажми «Применить в OBS», чтобы сохранить режим.', '');
  });
  byId('apply-settings').addEventListener('click', applySettings);
  byId('ignore-minichat-donations').addEventListener('change', () => {
    setMessage(byId('settings-message'), `Фильтр изменён только для раздела «${MODULES[state.activeModule].label}». Нажми «Применить в OBS», чтобы сохранить его в этом источнике.`, '');
  });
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
  byId('test-sound').addEventListener('click', async () => {
    const volume = Number(byId('sound-volume').value);
    if (!byId('sound-enabled').checked || volume <= 0) {
      setMessage(byId('settings-message'), 'Включи звук и установи громкость больше нуля.', 'error');
      return;
    }
    const params = state.sourceUrl ? new URL(state.sourceUrl).searchParams : null;
    const appliedVolume = params && params.has('volume') ? Number(params.get('volume')) : 70;
    const appliedScheme = params && params.get('soundScheme') || 'classic';
    if (!params || !booleanParam(params, 'sound', true) || appliedVolume !== volume || appliedScheme !== byId('sound-scheme').value) {
      setMessage(byId('settings-message'), 'Сначала примени текущие настройки звука в OBS.', 'error');
      return;
    }
    try {
      await sendCommand({ type: 'testSound' });
      setMessage(byId('settings-message'), 'Тестовый звук отправлен. Если тишина — проверь уровень Browser Source в микшере OBS.', 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });
  byId('top-donors-test').addEventListener('click', async () => {
    try {
      await sendCommand({ type: 'top-donors-test' });
      setMessage(byId('settings-message'), 'Тестовый донат добавлен в рейтинг.', 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });
  byId('top-donors-reset').addEventListener('click', async () => {
    if (!window.confirm('Очистить локальную историю топ-донатеров этого Browser Source?')) return;
    try {
      await sendCommand({ type: 'top-donors-reset' });
      setMessage(byId('settings-message'), 'История рейтинга очищена.', 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });
  byId('recent-donations-test').addEventListener('click', async () => {
    try {
      await sendCommand({ type: 'recent-donations-test' });
      setMessage(byId('settings-message'), 'Тестовый донат добавлен в список.', 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });
  byId('recent-donations-reset').addEventListener('click', async () => {
    if (!window.confirm('Очистить локальный список донатов этого Browser Source?')) return;
    try {
      await sendCommand({ type: 'recent-donations-reset' });
      setMessage(byId('settings-message'), 'Список последних донатов очищен.', 'success');
    } catch (error) {
      setMessage(byId('settings-message'), error.message, 'error');
    }
  });
  byId('goal-add').addEventListener('click', async () => {
    const amount = Number(byId('goal-adjust').value);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
      setMessage(byId('settings-message'), 'Укажи положительную сумму корректировки.', 'error');
      return;
    }
    try { await sendFundraiserCommand('fundraiser-adjust', amount, 'Сумма добавлена в сбор.'); }
    catch (error) { setMessage(byId('settings-message'), error.message, 'error'); }
  });
  byId('goal-subtract').addEventListener('click', async () => {
    const amount = Number(byId('goal-adjust').value);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
      setMessage(byId('settings-message'), 'Укажи положительную сумму корректировки.', 'error');
      return;
    }
    try { await sendFundraiserCommand('fundraiser-adjust', -amount, 'Сумма вычтена из сбора.'); }
    catch (error) { setMessage(byId('settings-message'), error.message, 'error'); }
  });
  byId('goal-set').addEventListener('click', async () => {
    const rawAmount = byId('goal-current').value.trim();
    const amount = Number(rawAmount);
    if (!rawAmount || !Number.isFinite(amount) || amount < 0 || amount > 1000000000) {
      setMessage(byId('settings-message'), 'Укажи сумму от 0 до 1 000 000 000.', 'error');
      return;
    }
    try { await sendFundraiserCommand('fundraiser-set', amount, 'Текущая сумма сбора обновлена.'); }
    catch (error) { setMessage(byId('settings-message'), error.message, 'error'); }
  });
  byId('goal-reset').addEventListener('click', async () => {
    try { await sendFundraiserCommand('fundraiser-reset', undefined, 'Сбор сброшен к стартовой сумме.'); }
    catch (error) { setMessage(byId('settings-message'), error.message, 'error'); }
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

  if (designPreviewMode) {
    state.activeModule = 'fundraiser';
    selectControlTab('design');
    renderModuleNavigation();
    document.querySelectorAll('[data-module-tab]').forEach((button) => { button.disabled = true; });
    const sampleUrl = new URL('overlay.html', window.location.href);
    sampleUrl.searchParams.set('type', 'fundraiser');
    sampleUrl.searchParams.set('theme', 'Neon');
    sampleUrl.searchParams.set('demo', '1');
    sampleUrl.searchParams.set('goalTitle', 'КОРМ КОТАМ');
    sampleUrl.searchParams.set('goalTarget', '5600');
    sampleUrl.searchParams.set('goalCurrent', '2800');
    sampleUrl.searchParams.set('goalCurrency', 'RUB');
    sampleUrl.searchParams.set('goalCurrencyDisplay', 'code');
    sampleUrl.searchParams.set('goalAuto', '0');
    fillSettings(sampleUrl.href);
    byId('goal-title').value = 'КОРМ КОТАМ';
    byId('goal-target').value = '5600';
    byId('goal-current').value = '2800';
    byId('goal-currency').value = 'RUB';
    byId('goal-currency-display').value = 'code';
    byId('goal-auto').checked = false;
    applyGoalDesignSettings(GOAL_PRESETS[0].settings, GOAL_PRESETS[0].id);
    byId('overlay-controls').hidden = false;
    byId('obs-connect').disabled = true;
    byId('obs-port').disabled = true;
    byId('obs-password').disabled = true;
    MODULE_IDS.forEach((moduleId) => { sourceSelect(moduleId).disabled = true; });
    byId('refresh-sources').disabled = true;
    byId('apply-settings').disabled = true;
    ['da-client-id', 'da-client-secret', 'connect-donationalerts', 'disconnect-donationalerts', 'donatepay-api-token', 'connect-donatepay', 'disconnect-donatepay', 'twitch-client-id', 'twitch-client-secret', 'twitch-channel-login', 'connect-twitch', 'disconnect-twitch', 'vklive-client-id', 'vklive-client-secret', 'connect-vklive', 'disconnect-vklive', 'vklive-webhook-key', 'save-vklive-webhook-key'].forEach((id) => { byId(id).disabled = true; });
    setPill(byId('providers-state-pill'), 'offline', 'Только в локальном Dock');
    setMessage(byId('donation-providers-message'), 'Демо-предпросмотр не подключается к сервисам и не принимает реальные донаты.', '');
    ['goal-add', 'goal-subtract', 'goal-set', 'goal-reset'].forEach((id) => { byId(id).disabled = true; });
    setMessage(byId('obs-message'), 'Режим предпросмотра дизайна: настройки можно менять и смотреть, но OBS не подключён.', 'success');
    setMessage(byId('settings-message'), 'Демо-редактор: изменения видны только в предпросмотре. Открой локальный Dock с OBS, чтобы применить их к Browser Source.', '');
  } else if (!hostIsLocal) {
    byId('obs-connect').disabled = true;
    byId('obs-port').disabled = true;
    byId('obs-password').disabled = true;
    ['da-client-id', 'da-client-secret', 'connect-donationalerts', 'disconnect-donationalerts', 'donatepay-api-token', 'connect-donatepay', 'disconnect-donatepay', 'twitch-client-id', 'twitch-client-secret', 'twitch-channel-login', 'connect-twitch', 'disconnect-twitch', 'vklive-client-id', 'vklive-client-secret', 'connect-vklive', 'disconnect-vklive', 'vklive-webhook-key', 'save-vklive-webhook-key'].forEach((id) => { byId(id).disabled = true; });
    setPill(byId('providers-state-pill'), 'offline', 'Только в локальном Dock');
    setMessage(byId('donation-providers-message'), 'Предпросмотр не получает доступ к донатным сервисам. Открой локальный OBS Dock; не вводи сюда секреты.', 'error');
    setMessage(byId('obs-message'), 'Предпросмотр не может подключиться к твоему OBS. Запусти npm run obs-panel на компьютере с OBS и открой локальный Dock URL.', 'error');
  } else {
    pollDonationProviderStatus();
    refreshObsStatus();
    setInterval(refreshObsStatus, 2500);
  }
})();
