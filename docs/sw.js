/* Keeps the app itself on the phone and shows reminders. FILES and VERSION are filled in by the build. */
const VERSION = 'dv-cccc69bd386f', FILES = ["./","app-G7OKHU64.js","badge.png","c-34ZYV4A4.js","c-427Z5ASM.js","c-4W6CZEFV.js","c-6BJ4UWQX.js","c-RDPKLZDM.js","figtree.woff2","icon-192.png","icon-512.png","icon-maskable.png","manifest.webmanifest","pdf.worker.mjs","style-04caf261.css"];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('dv-') && x !== VERSION).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (e.request.mode === 'navigate') {
    // Newest page when online, saved page when not.
    e.respondWith(Promise.race([fetch(e.request).then((r) => { if (!r.ok) throw 0; return r; }), new Promise((_, no) => setTimeout(no, 2500))]).catch(() => caches.match('./', { ignoreSearch: true }).then((r) => r || fetch(e.request))));
    return;
  }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
function link() {
  return new Promise((ok) => {
    const r = indexedDB.open('vault', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files'); };
    r.onerror = () => ok(null);
    r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('link'); q.onsuccess = () => { ok(q.result); r.result.close(); }; q.onerror = () => ok(null); };
  });
}
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let list = [];
    try {
      const l = await link();
      const r = await fetch('https://script.google.com/macros/s/' + l.server + '/exec', { method: 'POST', body: JSON.stringify({ a: 'notices', d: l.id, s: l.secret }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit' });
      list = (await r.json()).list || [];
    } catch { /* show the plain message below */ }
    await self.registration.showNotification(list.length > 1 ? list.length + ' documents to renew' : 'Document Vault', { body: list.join('\n') || 'A document needs your attention. Open the vault to see it.', icon: 'icon-192.png', badge: 'badge.png', tag: 'vault-' + Date.now() });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((c) => (c[0] ? c[0].focus() : self.clients.openWindow('./'))));
});
