// Offline app-shell cache. Data itself never needs this: pages live in
// localStorage (own notes) or, later, IndexedDB (imported reference
// project), both already available with zero network. What was missing was
// index.html/css/js loading at all with no network route -- this fixes that.
//
// Deployed assets other than index.html are cache-busted with a `?v=<sha>`
// query param (see deploy-pages.yml / cache-bust-imports.mjs) and are
// therefore immutable for that URL forever: safe to cache-first. index.html
// itself is not versioned, so it's network-first with a cache fallback,
// keeping normal online use always on the latest build while still working
// offline from whatever was last cached. build-info.json is deliberately
// left uncached (app.ts fetches it with cache: 'no-store' to show the truly
// current build) and just falls through to the network as-is, failing
// harmlessly offline (already handled by app.ts).
const CACHE_PREFIX = 'scrapbox-tycoon-';
const CACHE_NAME = CACHE_PREFIX + 'shell-v1';

// gosyujin.com shares one origin (and one Cache Storage) with other apps, so
// this worker may only touch caches with its own prefix, and may only store
// files this app actually ships. Cache-first on an arbitrary `?v=` URL would
// otherwise let the cache grow without bound, and pin a bogus entry (e.g. a
// planted js/app.js?v=<sha>) until the next deploy.
const SCOPE_PATH = new URL(self.registration.scope).pathname; // e.g. /scrapbox-tycoon/
const VERSION_RE = /^([0-9a-f]{4,40}|dev)$/; // cache-bust-imports.mjs: git short sha, or 'dev'

// The only `?v=`-versioned files: css/style.css and every js/**/*.js (incl. cm-editor.js).
function isVersionedAsset(url) {
  const v = url.searchParams.get('v');
  if (v === null || !VERSION_RE.test(v) || url.search !== '?v=' + v) return false; // `?v=<sha>` のみ。他のクエリは許さない
  if (!url.pathname.startsWith(SCOPE_PATH)) return false;
  const rel = url.pathname.slice(SCOPE_PATH.length);
  if (rel.includes('..')) return false;
  return rel === 'css/style.css' || (rel.startsWith('js/') && rel.endsWith('.js'));
}

// caches.match() would search every cache on the shared origin, other apps' too.
const fromOwnCache = (req) => caches.open(CACHE_NAME).then((cache) => cache.match(req));

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // leave the GitHub API etc. alone
  if (!url.pathname.startsWith(SCOPE_PATH)) return; // other apps' paths on this origin are not ours
  if (url.pathname.endsWith('build-info.json')) return; // always wants a live network answer

  // A background cache write started here but not passed to waitUntil() can
  // be killed mid-write once respondWith()'s promise settles -- the browser
  // is free to shut the worker down right after it has its response.
  const cachePut = (res) => {
    if (res.ok) {
      const copy = res.clone();
      event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)));
    }
    return res;
  };

  if (url.searchParams.has('v')) {
    if (!isVersionedAsset(url)) return; // unknown ?v= URL: straight to the network, never cached
    event.respondWith(fromOwnCache(req).then((cached) => cached || fetch(req).then(cachePut)));
    return;
  }

  event.respondWith(
    fetch(req)
      .then(cachePut)
      .catch(() => fromOwnCache(req))
  );
});
