// Keeps an offline copy. Online, it shows the newest version unless that takes over 5 seconds or fails.
const CACHE = 'stillness-1', EXTRAS = ['manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
const get = f => new Request(f, { cache: 'reload' });
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.add(get('./')).then(() => Promise.all(EXTRAS.map(f => c.add(get(f)).catch(() => {}))))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const kept = key => caches.open(CACHE).then(c => c.match(key)).catch(() => undefined);
async function newest(request, page, key) {
  const r = await fetch(request, { cache: 'no-cache' });
  // Errors, redirects and Wi-Fi sign-in pages never replace the saved copy. They are shown only if there isn't one.
  if (!r.ok || (page && !(await r.clone().text()).includes('<title>Stillness</title>'))) return (await kept(key)) || r;
  const copy = r.clone(); await caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}); // full or blocked storage is not a failure
  return r;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const page = e.request.mode === 'navigate', path = e.request.url.slice(self.registration.scope.length).split(/[?#]/)[0];
  if (page && path !== '' && path !== 'index.html') return; // only the app itself is kept
  const key = page ? './' : e.request, fresh = newest(e.request, page, key);
  const slow = new Promise((_, no) => setTimeout(() => no(new Error('slow')), 5000));
  e.respondWith(Promise.race([fresh, slow]).catch(() => kept(key).then(r => r || fresh)));
  e.waitUntil(fresh.catch(() => {}));
});
