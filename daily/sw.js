/* Keeps a copy of the game on the phone so it still opens with no signal. The newest version always comes first. */
const NAME = 'mriq-daily-3';
const FILES = ['./', 'index.html', 'style.css', 'logic.js', 'app.js', 'questions.json', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png',
  ...['chem', 'fatsat', 'flow', 'gibbs', 'metal', 'motion', 'wrap', 'zipper', 'seq-t1', 'seq-t2', 'seq-pd', 'seq-flair', 'seq-stir', 'seq-gre'].map(n => `img/${n}.jpg`)];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('mriq-daily-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // 'no-cache' asks the site if there is a newer file, instead of trusting the phone's own copy for 10 minutes.
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(NAME).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
