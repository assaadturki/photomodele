// PhotoModèle : fonctionnement hors ligne
const APP = 'photomodele-app-3', LOURD = 'photomodele-modeles-1';
const BASE = ['./', 'index.html', 'app.js', 'analyse.js', 'langues.js', 'manifest.webmanifest',
              'icones/180.png', 'icones/192.png', 'icones/512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(BASE.map(u => new Request(u, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('photomodele-') && k !== APP && k !== LOURD)
      .map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/(lib|modeles)\//.test(u.pathname)) e.respondWith(lourd(e.request));
  else e.respondWith(leger(e.request));
});
// gros fichiers : une seule fois, puis toujours depuis l'appareil
async function lourd(req) {
  const c = await caches.open(LOURD);
  const vu = await c.match(req.url);
  if (vu) return vu;
  const r = await fetch(req);
  if (r.status === 200) c.put(req.url, r.clone()).catch(() => {});
  return r;
}
// application : version en ligne si le réseau répond vite, sinon la copie locale
async function leger(req) {
  const c = await caches.open(APP);
  const local = await c.match(req, {ignoreSearch: true}) ||
    (req.mode === 'navigate' ? await c.match('./') : null);
  const reseau = fetch(req, {cache: 'no-cache'}).then(r => {
    if (r.status === 200) c.put(req, r.clone()).catch(() => {});
    return r;
  });
  if (!local) return reseau;
  reseau.catch(() => {});
  return Promise.race([reseau.catch(() => local),
                       new Promise(ok => setTimeout(() => ok(local), 2500))]);
}
