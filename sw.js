const prefix='shift:'+self.registration.scope+':'
const cacheName=prefix+'1'
const files=['./','index.html','app.js','calculations.js','styles.css','menu.json','manifest.webmanifest','192.png','512.png','apple-touch-icon.png']
self.addEventListener('install',e=>e.waitUntil(
  caches.open(cacheName).then(cache=>cache.addAll(files.map(f=>new Request(f,{cache:'reload'}))))
))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys()) if(k.startsWith(prefix)&&k!==cacheName) await caches.delete(k)
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope)) return
  e.respondWith(caches.open(cacheName).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))
})
