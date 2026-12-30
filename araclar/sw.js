// Derlemede vite.config.ts doldurur. Yeni sürüm, açık sekmeler kapanınca devreye girer: çalışan bir iş yarıda değişmez.
const AD = 'pcb-cnc-' + '__SURUM__', DOSYALAR = [/*__DOSYALAR__*/]
self.addEventListener('install', e => e.waitUntil(caches.open(AD).then(c => c.addAll(DOSYALAR.map(d => new Request(d, { cache: 'reload' }))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('pcb-cnc-') && x !== AD).map(x => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  e.respondWith(caches.open(AD).then(async c => (await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(e.request)))
})
