/* Copia offline: i link verso pagine non incluse nella copia aprono il sito originale (se online)
   invece di passare dal router Nuxt, che chiederebbe i dati al CMS. */
(function () {
  var LIVE = 'https://www.johannis.it', HERE = ['/it/', '/it', '/'];
  function notice() {
    var n = document.getElementById('offline-copy-notice');
    if (!n) {
      n = document.createElement('div'); n.id = 'offline-copy-notice';
      n.setAttribute('style', 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:#444c35;color:#fff;font:14px/1.4 sans-serif;padding:12px 18px;border-radius:4px;box-shadow:0 4px 16px rgba(0,0,0,.25);transition:opacity .3s');
      n.textContent = 'Questa pagina non fa parte della copia offline.';
      document.body.appendChild(n);
    }
    n.style.opacity = '1'; clearTimeout(n._t); n._t = setTimeout(function () { n.style.opacity = '0'; }, 2500);
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var u; try { u = new URL(a.getAttribute('href'), location.href); } catch (_) { return; }
    if (u.origin !== location.origin) return;                         // external links: untouched
    if (HERE.indexOf(u.pathname) !== -1) return;                       // this page / anchors: untouched
    e.preventDefault(); e.stopImmediatePropagation();
    if (navigator.onLine) window.open(LIVE + u.pathname + u.search + u.hash, '_blank', 'noopener');
    else notice();
  }, true);
})();
