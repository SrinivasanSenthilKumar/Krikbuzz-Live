const cache='krik-1'
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(['/','/style.css','/app.js','/stadium.svg','/manifest.json','/icon.svg'])))
self.onfetch=e=>{
 if(new URL(e.request.url).pathname.startsWith('/api/'))return
 e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))
}
