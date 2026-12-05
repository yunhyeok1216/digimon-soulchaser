const prefix = 'soulchaser-raid-';
const cacheName = prefix + '__RELEASE__';
const files = __FILE_LIST__;
const shell = new URL('index.html',self.registration.scope);
const assets = new Set(files.map(file=>new URL(file,self.registration.scope).href));

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    await cache.addAll(files.map(file=>new Request(new URL(file,self.registration.scope),{cache:'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key!==cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch',event=>{
  if (event.request.method!=='GET') return;
  const url=new URL(event.request.url);
  const root=new URL(self.registration.scope);
  if (event.request.mode==='navigate' && (url.pathname===root.pathname || url.pathname===shell.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache=>cache.match(shell)).then(hit=>hit??fetch(event.request)));
  } else if (assets.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(cache=>cache.match(url.href)).then(hit=>hit??fetch(event.request)));
  }
});
