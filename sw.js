// Opens the app without a connection: the network first, the last copy otherwise. Never touches GitHub or OMDb calls.
const C='watchlist-30';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll([new Request('./',{cache:'reload'}),'app.js?v=30','parse.mjs?v=30','lookup.mjs?v=30','icon-192.png'])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(l=>Promise.all(l.filter(k=>k!=C&&k.startsWith('watchlist-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!='GET'||new URL(r.url).origin!=location.origin)return;
 // the page itself is always checked with the server: GitHub lets phones keep it for 10 minutes
 e.respondWith((r.mode=='navigate'?fetch(r.url,{cache:'no-cache'}):fetch(r)).then(x=>{if(x.ok){const y=x.clone();e.waitUntil(caches.open(C).then(c=>c.put(r,y)))}return x}).catch(()=>caches.match(r).then(x=>x||caches.match(r,{ignoreSearch:true})).then(x=>x||Response.error())))});
