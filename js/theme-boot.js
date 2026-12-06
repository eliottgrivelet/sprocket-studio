// Runs before the first paint (classic script in <head>) so the page never flashes
// the wrong theme. Saved choice wins; otherwise follow the device setting.
(function () {
  var t = 'dark';
  try {
    var saved = localStorage.getItem('sprocket.theme');
    t = saved === 'light' || saved === 'dark' ? saved
      : (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  } catch (e) { /* storage blocked: keep dark */ }
  document.documentElement.setAttribute('data-theme', t);
})();
