/* Small, dependency-free helpers for the searchable theme gallery. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MinichatOverlayThemeCatalog = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function normalizeSearch(value) {
    return String(value == null ? '' : value).normalize('NFKC').trim().toLocaleLowerCase();
  }

  function search(themes, query) {
    if (!Array.isArray(themes)) return [];
    const needle = normalizeSearch(query);
    if (!needle) return themes.slice();

    return themes.filter((theme) => {
      if (!theme || typeof theme !== 'object') return false;
      const searchable = normalizeSearch([theme.id, theme.name, theme.description].filter(Boolean).join(' '));
      return searchable.includes(needle);
    });
  }

  return Object.freeze({ search });
});
