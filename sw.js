const V='kl-v3';
const SHELL=['/','/manifest.webmanifest','/data.json','/icons/icon-192.png','/icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
async function netFirst(req,key){
  const c=await caches.open(V);
  try{const r=await fetch(req);if(r.ok)c.put(key||req,r.clone());return r}
  catch(e){const hit=await c.match(key||req);if(hit)return hit;throw e}
}
async function swr(req){
  const c=await caches.open(V),hit=await c.match(req);
  const net=fetch(req).then(r=>{if(r.ok)c.put(req,r.clone());return r}).catch(()=>hit);
  return hit||net;
}
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const u=new URL(req.url);
  if(u.origin!==location.origin){if(/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))e.respondWith(swr(req));return}
  if(req.mode==='navigate'){if(u.pathname==='/'||u.pathname==='/index.html')e.respondWith(netFirst(req,'/'));return}
  if(u.pathname.startsWith('/api/')){e.respondWith(netFirst(req));return}
  e.respondWith(swr(req));
});
