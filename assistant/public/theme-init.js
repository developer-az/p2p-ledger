// Pre-paint appearance: runs before first paint so there is no flash.
// Keep the keys, value lists and defaults in sync with src/web/app/theme.ts
// (THEME_KEY, theme-color values), density.ts and appearance.ts.
try {
  var root = document.documentElement;
  var read = function (key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  };
  var pick = function (key, list, fallback) {
    var value = read(key);
    return list.indexOf(value) === -1 ? fallback : value;
  };

  var theme = read('settle-theme');
  if (theme === 'light' || theme === 'dark') {
    root.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      meta.setAttribute('content', theme === 'light' ? '#f2efe7' : '#0a0a0b');
    });
  }

  root.dataset.density = pick('settle-density', ['comfortable', 'compact'], 'comfortable');
  root.dataset.palette = pick('settle-palette', ['chrome', 'acid', 'blood', 'bullion'], 'chrome');
  root.dataset.shape = pick('settle-shape', ['sharp', 'soft', 'round'], 'soft');
  root.dataset.surface = pick('settle-surface', ['matte', 'glass', 'outline'], 'matte');
} catch (e) {
  // Keep the defaults when storage or the DOM is unavailable.
}
