// Busca a versão nova na internet; sem internet, usa a última guardada.
const C = 'agenda', ARQ = ['./', 'index.html', 'app.css', 'core.js', 'nuvem.js', 'web.js', 'app.js', 'archivo.woff2', 'manifest.json', 'icone-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(ARQ.map(u => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /\.(apk|pdf)$|baixar/.test(u.pathname)) return; // instalador sempre direto da internet
  e.respondWith((async () => { const c = await caches.open(C); try { const r = await Promise.race([fetch(new Request(e.request.url, { cache: 'no-cache' })), new Promise((_, j) => setTimeout(j, 5000))]); if (r.ok) await c.put(e.request.url.split(/[?#]/)[0], r.clone()); return r; } catch { return (await c.match(e.request.url.split(/[?#]/)[0])) || (e.request.mode === 'navigate' ? c.match('index.html') : Response.error()); } })());
});
