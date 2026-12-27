/* Keeps the app itself on the device, so it opens at once and without internet. Never touches the data or api.github.com.
   Made by stamp.py: FILES holds each file's fingerprint, so any change makes a new version. A new version is taken only
   when every file has arrived whole; the page then moves to it by itself (see freshCode in app.js). */
const FILES = {"index.html": "3444bf44f249e588", "app.js": "a6e8f1b4ddeeed1d", "store.js": "fcb3fab7bcc8f11e", "style.css": "5697e9297cadfb38", "font.css": "1c43f785ad444158", "manifest.webmanifest": "911651fab853d7d9", "icon-180.png": "b43d7a5ef7775da3", "icon-192.png": "581925edfd6789fa"}, C = 'wd-app-ef1b4e3cf5', X = 'wd-more', HERE = new URL('./', location).pathname;
const hash = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
const take = async (c, f) => { const r = await fetch(`${f}?v=${FILES[f]}`, {cache:'reload'}), b = await r.clone().arrayBuffer(); if (!r.ok || await hash(b) !== FILES[f]) throw Error('not the new file yet: ' + f);
  await c.put(HERE + f, new Response(b, {headers:{'Content-Type':r.headers.get('Content-Type') || ''}})); };
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil((async () => { const c = await caches.open(C), had = new Set((await c.keys()).map(r => new URL(r.url).pathname)); await Promise.all(Object.keys(FILES).filter(f => !had.has(HERE + f)).map(f => take(c, f))); })()); });
self.addEventListener('activate', e => e.waitUntil((async () => { const l = await caches.keys(), old = l.some(k => /^wd-\d+$/.test(k));
  await Promise.all(l.filter(k => k.startsWith('wd-') && k !== C && k !== X).map(k => caches.delete(k))); await self.clients.claim();
  /* pages from before this scheme cannot move by themselves */
  if (old) setTimeout(async () => { for (const w of await self.clients.matchAll({type:'window'})) w.navigate(w.url).catch(() => {}); }, 200); })()));
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(HERE)) return;
  const f = u.pathname.slice(HERE.length) || 'index.html';
  e.respondWith((async () => { if (FILES[f]) return await (await caches.open(C)).match(HERE + f) || fetch(e.request);
    const c = await caches.open(X); try { const r = await fetch(e.request, {cache:'no-cache'}); if (r.ok) c.put(e.request, r.clone()); return r; } catch (x) { const hit = await c.match(e.request, {ignoreSearch:true}); if (hit) return hit; throw x; } })()); });
