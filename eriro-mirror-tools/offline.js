/*
 * Offline runtime for the eriro landing page copy.
 * Loaded as the very first script of index.html. It:
 *  0. starts the app on the #/en/ route,
 *  1. tells the Nuxt bundle where its files live (works from file:// and from any web server),
 *  2. answers the app's build-manifest requests from inline data instead of the network,
 *  3. sends links to the other pages of the site to the live website.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var root = new URL('..', script ? script.src : document.baseURI).href;  // folder that holds index.html
  var LIVE = 'https://www.eriro.at';
  var SELF_PATHS = ['/en/', '/en'];

  // ---- 0. the app routes on the URL hash: a page opened from disk cannot change its path
  if (location.hash !== '#/en/') history.replaceState(history.state, '', '#/en/');

  // ---- 1. where the files are --------------------------------------------------------------
  window.__offlineRoot = root;
  window.__offlineNuxtURL = root + '_nuxt/__ENTRY__';
  window.__offlineIpxBase = root + '_ipx';

  // ---- 2. build manifest + TYPO3 initial data served from memory --------------------------
  var DATA = __DATA__;
  var nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    var m = /\/_nuxt\/builds\/(latest\.json|meta\/[^/?#]+\.json)/.exec(url);
    var key = DATA[url] ? url : (m && DATA[m[1]] ? m[1] : null);
    if (key) {
      return Promise.resolve(new Response(JSON.stringify(DATA[key]), {
        status: 200, headers: { 'content-type': 'application/json' }
      }));
    }
    return nativeFetch.apply(this, arguments);
  };

  // ---- 3. links to the other pages of the site open the live website -----------------------
  function livePath(href) {
    if (!href || href.charAt(0) === '#') return null;
    if (/^(mailto:|tel:|javascript:|data:)/i.test(href)) return null;
    var path;
    if (href.indexOf(LIVE + '/') === 0) path = href.slice(LIVE.length);
    else if (href.charAt(0) === '/' && href.charAt(1) !== '/') path = href;
    else return null;
    if (/^\/(_nuxt|_ipx|_ext|offline)\//.test(path)) return null;
    return path;
  }
  window.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var path = livePath(a.getAttribute('href'));
    if (path === null) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (SELF_PATHS.indexOf(path.split(/[?#]/)[0]) !== -1) {   // link to this very page
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (a.target === '_blank') window.open(LIVE + path, '_blank', 'noopener');
    else window.location.href = LIVE + path;
  }, true);
})();
