/* Keeps a copy of the page itself, so the dashboard opens without internet. Never touches the data or api.github.com. */
const C = 'wd-2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('wd-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => { const c = await caches.open(C), hit = await c.match(e.request, {ignoreSearch:true});
    const net = fetch(e.request, {cache:'no-cache'}).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net; e.waitUntil(net.catch(() => {}));
    return Promise.race([net.catch(() => hit), new Promise(r => setTimeout(r, 2500, hit))]); })()); });
