// Keeps an offline copy. Online, it always takes the newest version, waiting up to 5 seconds for it.
const CACHE = 'stillness-1', FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const fresh = caches.open(CACHE).then(c => fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) return c.put(e.request, r.clone()).then(() => r); throw new Error('unavailable'); }));
  const kept = () => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })), slow = new Promise((_, no) => setTimeout(() => no(new Error('slow')), 5000));
  e.respondWith(Promise.race([fresh, slow]).catch(() => kept().then(r => r || fresh)));
  e.waitUntil(fresh.catch(() => {}));
});
