const test = require('node:test');
const assert = require('node:assert/strict');
const ThemeCatalog = require('../assets/theme-catalog.js');

const themes = [
  { id: 'Neon', name: 'Neon', description: 'неон и стекло' },
  { id: 'CRT', name: 'CRT ТВ', description: 'телетекст и тёплое свечение' },
  { id: 'Aurora', name: 'Северное сияние', description: 'Стиль из темы Minichat' },
];

test('empty search returns the whole catalog without mutating it', () => {
  const result = ThemeCatalog.search(themes, '   ');
  assert.deepEqual(result, themes);
  assert.notEqual(result, themes);
  assert.equal(themes.length, 3);
});

test('search matches theme IDs, Russian names and descriptions case-insensitively', () => {
  assert.deepEqual(ThemeCatalog.search(themes, 'neON').map((theme) => theme.id), ['Neon']);
  assert.deepEqual(ThemeCatalog.search(themes, 'СЕВЕРНОЕ').map((theme) => theme.id), ['Aurora']);
  assert.deepEqual(ThemeCatalog.search(themes, 'тёплое свечение').map((theme) => theme.id), ['CRT']);
});

test('search returns no results for an unknown query and handles bad input', () => {
  assert.deepEqual(ThemeCatalog.search(themes, 'not-a-theme'), []);
  assert.deepEqual(ThemeCatalog.search(null, 'Neon'), []);
});
