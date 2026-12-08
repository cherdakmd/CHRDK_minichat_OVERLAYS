/* Safe, dependency-free storage and JSON helpers for the fundraiser designer. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MinichatGoalPresets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FORMAT = 'minichat-fundraiser-design-presets';
  const VERSION = 1;
  const LIMIT = 16;
  const MAX_IMPORT_ITEMS = 100;

  function normalizeName(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  function makeId(presets) {
    const existing = new Set((presets || []).map((preset) => preset && preset.id).filter(Boolean));
    let id = '';
    do {
      id = `saved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    } while (existing.has(id));
    return id;
  }

  function normalizeSettings(settings, fields, Engine, themes) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return null;
    const knownFields = fields.filter((field) => Object.prototype.hasOwnProperty.call(settings, field.param));
    if (!knownFields.length) return null;
    const params = new URLSearchParams();
    knownFields.forEach((field) => params.set(field.param, String(settings[field.param])));
    const config = Engine.readConfig(params, themes);
    return Object.fromEntries(fields.map((field) => {
      const value = config[field.config];
      return [field.param, field.type === 'checkbox' ? (value ? '1' : '0') : String(value)];
    }));
  }

  function normalizeList(values, fields, Engine, themes) {
    if (!Array.isArray(values)) return [];
    const saved = [];
    values.slice(0, LIMIT).forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const name = normalizeName(item.name);
      const settings = normalizeSettings(item.settings, fields, Engine, themes);
      if (!name || !settings) return;
      const suppliedId = typeof item.id === 'string' && /^saved-[A-Za-z0-9_-]{1,80}$/.test(item.id) ? item.id : '';
      const id = suppliedId && !saved.some((preset) => preset.id === suppliedId) ? suppliedId : makeId(saved);
      saved.push({ id, name, settings });
    });
    return saved;
  }

  function nameExists(name, presets, exceptId) {
    const key = normalizeName(name).toLowerCase();
    return (presets || []).some((preset) => preset.id !== exceptId && normalizeName(preset.name).toLowerCase() === key);
  }

  function uniqueName(baseName, presets, copyLabel) {
    const base = normalizeName(baseName) || 'Мой дизайн сбора';
    const label = normalizeName(copyLabel) || 'копия';
    let candidate = base;
    let suffixIndex = 1;
    while (nameExists(candidate, presets)) {
      const suffix = suffixIndex === 1 ? ` (${label})` : ` (${label} ${suffixIndex})`;
      candidate = `${base.slice(0, Math.max(1, 40 - suffix.length)).trimEnd()}${suffix}`;
      suffixIndex += 1;
    }
    return candidate;
  }

  function decodeImport(data) {
    if (!Array.isArray(data) && (!data || typeof data !== 'object' || !Array.isArray(data.presets))) {
      throw new Error('В JSON не найден список пресетов.');
    }
    if (!Array.isArray(data) && data.format !== undefined && data.format !== FORMAT) {
      throw new Error('Это JSON другого формата, не экспорт MiniChat Goal Designer.');
    }
    if (!Array.isArray(data) && data.version !== undefined && Number(data.version) !== VERSION) {
      throw new Error('Версия файла пресетов не поддерживается.');
    }
    const presets = Array.isArray(data) ? data : data.presets;
    if (presets.length > MAX_IMPORT_ITEMS) {
      throw new Error(`В одном файле можно импортировать не более ${MAX_IMPORT_ITEMS} пресетов.`);
    }
    return presets;
  }

  function mergeImport(data, existing, fields, Engine, themes) {
    const raw = decodeImport(data);
    const valid = raw.map((item) => {
      if (!item || typeof item !== 'object') return null;
      const name = normalizeName(item.name);
      const settings = normalizeSettings(item.settings, fields, Engine, themes);
      return name && settings ? { name, settings } : null;
    }).filter(Boolean);
    if (!valid.length) throw new Error('В файле не найдено корректных пользовательских пресетов.');

    const next = normalizeList(existing, fields, Engine, themes);
    let importedCount = 0;
    valid.forEach((preset) => {
      if (next.length >= LIMIT) return;
      next.push({
        id: makeId(next),
        name: uniqueName(preset.name, next, 'импорт'),
        settings: preset.settings,
      });
      importedCount += 1;
    });
    return {
      presets: next,
      importedCount,
      invalidCount: raw.length - valid.length,
      fullCount: valid.length - importedCount,
    };
  }

  function exportPayload(presets, date) {
    const exportedAt = date || new Date();
    return {
      format: FORMAT,
      version: VERSION,
      exportedAt: exportedAt.toISOString(),
      presets: (presets || []).map((preset) => ({ name: preset.name, settings: { ...preset.settings } })),
    };
  }

  return Object.freeze({ FORMAT, VERSION, LIMIT, MAX_IMPORT_ITEMS, normalizeName, makeId, normalizeSettings, normalizeList, nameExists, uniqueName, decodeImport, mergeImport, exportPayload });
});
