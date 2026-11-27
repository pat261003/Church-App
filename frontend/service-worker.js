/* Build injects a content-versioned asset list. Data lives separately in IndexedDB. */
const SHELL_CACHE = __SHELL_CACHE__;
const ASSETS = __SHELL_ASSETS__;
self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(SHELL_CACHE).then(cache => cache.addAll(ASSETS)),
    self.skipWaiting(),
  ]));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('fgft-shell-') && key !== SHELL_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) return response;
        throw new Error('Unavailable');
      } catch {
        // Serve the SPA shell for every route. React can then restore the last
        // saved library destination from local storage instead of forcing Songs.
        const cache = await caches.open(SHELL_CACHE);
        return await cache.match('/index.html') || Response.error();
      }
    })());
  } else if (ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(SHELL_CACHE).then(async cache => await cache.match(url.pathname, { ignoreVary: true }) || fetch(request)));
  }
});
