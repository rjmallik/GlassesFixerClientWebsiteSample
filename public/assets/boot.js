// Runs before first paint: mark JS on, restore language, stop the browser restoring scroll.
(function () {
  var d = document.documentElement;
  d.className += ' js';
  try { var l = localStorage.getItem('aaer.lang'); if (l === 'es') d.lang = 'es'; } catch (e) {}
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
})();
