// Serve a complete, versioned local shell immediately for returning visitors.
// API data is never cached here; user-initiated requests wake the backend.
const CACHE='habesha-shell-v30';
const SHELL=['/','/styles.css','/app.js','/match-clock.js','/fixture-order.js','/i18n.js','/chance-signal.js','/table.js','/player-ratings.js','/icon.svg','/manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  const responses=await Promise.all(SHELL.map(async path=>{const r=await fetch(path,{cache:'reload'});if(!r.ok||r.headers.get('X-Habesha-App')!=='1')throw Error('App not ready');return [path,r]}));
  await Promise.all(responses.map(([path,response])=>c.put(path,response)));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('habesha-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||u.pathname.startsWith('/api/'))return;
  if(e.request.mode==='navigate'||SHELL.includes(u.pathname)){e.respondWith((async()=>{const c=await caches.open(CACHE),r=await c.match(e.request.mode==='navigate'?'/':u.pathname);return r||fetch(e.request)})())}
});
