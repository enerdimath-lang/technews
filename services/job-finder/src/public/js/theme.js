/* Loaded in <head> so the saved theme applies before the first paint. */
(function () {
  const root = document.documentElement;
  const read = () => { try { return localStorage.getItem('theme'); } catch { return null; } };
  const apply = (t) => { root.dataset.theme = t === 'dark' ? 'dark' : 'light'; };
  apply(read());

  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-theme-toggle]')) return;
    apply(root.dataset.theme === 'dark' ? 'light' : 'dark');
    try { localStorage.setItem('theme', root.dataset.theme); } catch { /* private mode: lasts for this page */ }
  });
  // Keep other open tabs in step.
  window.addEventListener('storage', (e) => { if (e.key === 'theme') apply(e.newValue); });
})();
