(function () {
  'use strict';

  var preference = 'system';
  try {
    var stored = localStorage.getItem('tripilot.theme');
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      preference = stored;
    }
  } catch (_err) {
    // Ignore storage access errors in restricted browsing modes.
  }

  var resolved =
    preference === 'system'
      ? window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : preference;

  document.documentElement.dataset.theme = resolved;

  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.content = resolved === 'dark' ? '#121721' : '#162136';
  }
})();
