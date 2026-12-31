// QuantVault offline shell. Caches ONLY the app shell; seed/proof are never
// networked, so nothing secret can enter this cache. Bump VERSION per build.
const VERSION='quantvault-2026-12-31-guardian-rotation-v2';
const SHELL=['./','index.html','manifest.webmanifest','assets/icon-192.png','assets/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==self.location.origin)return; // RPC POSTs go straight to network
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(hit=>hit||fetch(e.request).then(r=>{
    if(r.ok&&SHELL.some(s=>u.pathname.endsWith(s.replace('./','/'))||u.pathname.endsWith('/'))){const c=r.clone();caches.open(VERSION).then(cc=>cc.put(e.request,c))}
    return r;
  }).catch(()=>caches.match('index.html'))));
});
