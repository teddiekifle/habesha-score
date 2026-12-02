// Cache a complete, version-matched shell so no release mixes old and new JavaScript.
// API data always goes to the server.
const CACHE='habesha-shell-v52';
const SHELL=['/','/styles.css','/app.js','/match-clock.js','/wall-clock.js','/fixture-order.js','/i18n.js','/chance-signal.js','/table.js','/player-ratings.js','/player-directory.js','/club-colors.js','/icon.svg','/manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const responses=await Promise.all(SHELL.map(async path=>{
    const r=await fetch(path,{cache:'reload'});
    if(!r.ok||r.headers.get('X-Habesha-App')!=='1'||r.headers.get('X-Habesha-Release')!==CACHE)throw Error('App release not ready');
    return [path,r];
  }));
  const c=await caches.open(CACHE);
  await Promise.all(responses.map(([path,response])=>c.put(path,response)));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const old=(await caches.keys()).filter(k=>k.startsWith('habesha-shell-')&&k!==CACHE);
  await Promise.all(old.map(k=>caches.delete(k)));
  await self.clients.claim();
  // Legacy pages have no controllerchange listener. On an actual upgrade, navigate
  // controlled windows once, preserving the route. Do not await navigation inside
  // activation: their fetch events must be free to run after activation completes.
  if(old.length){
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:false});
    for(const client of windows){
      if(new URL(client.url).origin===self.location.origin)client.navigate(client.url).catch(()=>{});
    }
  }
})()));
let lastUpdate=0;
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
  if(e.request.mode==='navigate'&&Date.now()-lastUpdate>=60000){
    lastUpdate=Date.now();e.waitUntil(self.registration.update().catch(()=>{}));
  }
  if(e.request.mode==='navigate'||SHELL.includes(u.pathname)){
    e.respondWith((async()=>{
      const c=await caches.open(CACHE),r=await c.match(e.request.mode==='navigate'?'/':u.pathname);
      return r||fetch(e.request);
    })());
  }
});
