// QuantVault offline shell. Caches ONLY the app shell; the seed is never
// networked, so nothing secret can enter this cache. Bump VERSION per build
// (keep in step with the index.html footer build stamp).
const VERSION='quantvault-2027-01-02-window-controls-overlay';
const SHELL=['./','index.html','scrypt-worker.js','manifest.webmanifest','assets/icon-192.png','assets/icon-512.png','assets/icon-maskable-512.png','assets/apple-touch-icon.png'];
const SHELL_PATHS=new Set(SHELL.map(s=>new URL(s,self.registration.scope).pathname));
self.addEventListener('install',e=>{
  // cache:'reload' bypasses the HTTP cache: otherwise a fresh VERSION cache
  // can be populated with the OLD index and the bump changes nothing.
  e.waitUntil(caches.open(VERSION)
    .then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'}))))
    .then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{
  // Cache Storage is origin-wide: delete only our own old versions, never a
  // sibling project's cache on the same origin.
  e.waitUntil(caches.keys()
    .then(ks=>Promise.all(ks.filter(k=>k.startsWith('quantvault-')&&k!==VERSION)
      .map(k=>caches.delete(k))))
    .then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==self.location.origin)return; // RPC POSTs go straight to network
  const shellCache=()=>caches.open(VERSION);
  if(e.request.mode==='navigate'){
    // Network-first for navigations so a deploy reaches users even if the
    // VERSION bump was forgotten; cache is the offline fallback. Query-string
    // navigations are never written back (no query poisoning of the shell).
    e.respondWith(fetch(e.request).then(r=>{
      if(r.ok&&SHELL_PATHS.has(u.pathname)&&!u.search){
        const c=r.clone();
        e.waitUntil(shellCache().then(cc=>cc.put(u.origin+u.pathname,c)))}
      return r;
    }).catch(()=>SHELL_PATHS.has(u.pathname)
      ?shellCache().then(c=>c.match('index.html',{ignoreSearch:true}))
        .then(hit=>hit||Response.error())
      // Deep paths 404 online; serving the shell there offline broke its
      // relative manifest/icon/worker references silently (DL-3).
      :Response.error()));
    return}
  e.respondWith(shellCache()
    .then(c=>c.match(e.request,{ignoreSearch:true}))
    .then(hit=>hit||fetch(e.request).then(r=>{
      // Runtime-cache exact shell paths only, under the canonical query-free
      // URL. Suffix matches froze fakeindex.html / any directory cache-first.
      if(r.ok&&SHELL_PATHS.has(u.pathname)){
        const c=r.clone();
        e.waitUntil(shellCache().then(cc=>cc.put(u.origin+u.pathname,c)))}
      return r;
    }).catch(()=>Response.error()))); // non-navigation failures stay failures, never 200 HTML
});
