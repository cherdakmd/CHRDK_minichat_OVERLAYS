const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../assets/engine.js');
const GoalPresets = require('../assets/goal-presets.js');

const themes = [
  { id: 'Neon', accentColor: '#FF3EF0', backgroundColor: '#080C1E', textColor: '#F7F8FC' },
];
const fields = [
  { param: 'goalDesign', config: 'fundraiserDesign' },
  { param: 'goalLayout', config: 'fundraiserLayout' },
  { param: 'goalCardBorder', config: 'fundraiserCardBorder', type: 'checkbox' },
  { param: 'goalCardBorderWidth', config: 'fundraiserCardBorderWidth' },
  { param: 'goalCardBorderColor', config: 'fundraiserCardBorderColor' },
  { param: 'goalFillColor', config: 'fundraiserFillColor' },
  { param: 'goalDeadline', config: 'fundraiserDeadline', type: 'timestamp' },
];
const settings = {
  goalDesign: 'custom',
  goalLayout: 'vertical',
  goalCardBorder: '1',
  goalCardBorderWidth: '2',
  goalCardBorderColor: '#ff9a08',
  goalFillColor: '#d15b00',
  goalDeadline: '0',
};

test('normalizes imported design values, clamps unsafe fields and drops unknown keys', () => {
  const normalized = GoalPresets.normalizeSettings({
    goalDesign: 'invalid',
    goalLayout: 'diagonal',
    goalCardBorder: '0',
    goalCardBorderWidth: 100,
    goalCardBorderColor: 'red;display:none',
    goalFillColor: '#abcdef',
    unexpected: 'ignored',
  }, fields, Engine, themes);

  assert.equal(normalized.goalDesign, 'theme');
  assert.equal(normalized.goalLayout, 'horizontal');
  assert.equal(normalized.goalCardBorder, '0');
  assert.equal(normalized.goalCardBorderWidth, '10');
  assert.equal(normalized.goalCardBorderColor, '#FF3EF0');
  assert.equal(normalized.goalFillColor, '#abcdef');
  assert.equal(normalized.goalDeadline, '0');
  assert.equal(Object.hasOwn(normalized, 'unexpected'), false);
});

test('normalizes saved records and keeps their IDs unique', () => {
  const normalized = GoalPresets.normalizeList([
    { id: 'saved-keep', name: '  Forest   Goal ', settings },
    { id: 'saved-keep', name: 'Second', settings },
    { id: 'broken', name: '', settings },
    { id: 'saved-empty', name: 'No settings', settings: { html: '<script>' } },
    { id: 'saved-number', name: 123, settings },
  ], fields, Engine, themes);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].id, 'saved-keep');
  assert.equal(normalized[0].name, 'Forest Goal');
  assert.notEqual(normalized[1].id, 'saved-keep');
  assert.ok(normalized.every((preset) => preset.id.startsWith('saved-')));
});

test('generates collision-free copy names without exceeding the name limit', () => {
  const existing = [{ id: 'saved-a', name: 'Neon Goal' }, { id: 'saved-b', name: 'Neon Goal (копия)' }];
  const name = GoalPresets.uniqueName('Neon Goal', existing, 'копия');
  assert.equal(name, 'Neon Goal (копия 2)');
  assert.ok(name.length <= 40);
});

test('merges imports without overwriting local presets and sanitizes imported settings', () => {
  const existing = [{ id: 'saved-local', name: 'Forest Goal', settings }];
  const result = GoalPresets.mergeImport({
    format: GoalPresets.FORMAT,
    version: GoalPresets.VERSION,
    presets: [
      { name: 'Forest Goal', settings: { ...settings, goalLayout: 'vertical' } },
      { name: 'Unsafe', settings: { goalCardBorderColor: 'url(javascript:alert(1))' } },
      null,
    ],
  }, existing, fields, Engine, themes);

  assert.equal(result.importedCount, 2);
  assert.equal(result.invalidCount, 1);
  assert.equal(result.fullCount, 0);
  assert.equal(result.presets.length, 3);
  assert.equal(result.presets[0].id, 'saved-local');
  assert.equal(result.presets[0].settings.goalLayout, 'vertical');
  assert.equal(result.presets[1].name, 'Forest Goal (импорт)');
  assert.equal(result.presets[2].name, 'Unsafe');
  assert.equal(result.presets[2].settings.goalCardBorderColor, '#FF3EF0');
});

test('limits imported presets and rejects unknown formats or oversized lists', () => {
  assert.throws(() => GoalPresets.mergeImport({ format: 'other', presets: [] }, [], fields, Engine, themes), /другого формата/);
  assert.throws(() => GoalPresets.mergeImport({ format: '', presets: [] }, [], fields, Engine, themes), /другого формата/);
  assert.throws(() => GoalPresets.mergeImport({ format: GoalPresets.FORMAT, version: 2, presets: [] }, [], fields, Engine, themes), /Версия/);
  assert.throws(() => GoalPresets.decodeImport(Array.from({ length: GoalPresets.MAX_IMPORT_ITEMS + 1 }, () => ({}))), /не более/);

  const full = Array.from({ length: GoalPresets.LIMIT }, (_, index) => ({
    id: `saved-${index}`,
    name: `Preset ${index}`,
    settings,
  }));
  const result = GoalPresets.mergeImport([{ name: 'New one', settings }], full, fields, Engine, themes);
  assert.equal(result.importedCount, 0);
  assert.equal(result.fullCount, 1);
  assert.equal(result.presets.length, GoalPresets.LIMIT);
});

test('exports portable versioned JSON data without source-specific IDs', () => {
  const payload = GoalPresets.exportPayload([{ id: 'saved-1', name: 'Night Forest', settings }], new Date('2026-01-01T00:00:00.000Z'));
  assert.equal(payload.format, GoalPresets.FORMAT);
  assert.equal(payload.version, 1);
  assert.equal(payload.exportedAt, '2026-01-01T00:00:00.000Z');
  assert.deepEqual(payload.presets, [{ name: 'Night Forest', settings }]);
});
