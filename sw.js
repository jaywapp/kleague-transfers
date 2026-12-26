const V='kl-v4';
// 응답을 기다리는 시간(ms). index.html의 제한 시간보다 짧아야 저장본을 돌려줄 틈이 있다.
const WAIT=7000;
const SHELL=['/','/manifest.webmanifest','/data.json','/icons/icon-192.png','/icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
async function netFirst(e,key){
  const req=e.request;
  const c=await caches.open(V),k=key||req;
  const saved=async()=>{
    const hit=await c.match(k);if(!hit||key)return hit;
    // 저장해 둔 응답이라는 표시를 달아 화면이 안내 문구를 보여 주게 한다.
    const h=new Headers(hit.headers);h.set('x-kl-fallback','stale');
    return new Response(hit.body,{status:hit.status,headers:h});
  };
  try{
    const r=await fetch(req,key?undefined:{signal:AbortSignal.timeout(WAIT)});
    // 서버가 오류를 돌려줘도 마지막으로 성공한 응답이 있으면 그것을 먼저 쓴다.
    if(!r.ok)return (await saved())||r;
    if(!r.headers.has('x-kl-fallback'))e.waitUntil(c.put(k,r.clone()).catch(()=>{}));
    return r;
  }catch(err){const hit=await saved();if(hit)return hit;throw err}
}
async function swr(e){
  const req=e.request,c=await caches.open(V),hit=await c.match(req);
  const net=fetch(req);
  // 저장이 끝날 때까지 워커가 꺼지지 않게 waitUntil로 붙잡는다. 화면에는 저장을 기다리지 않고 바로 돌려준다.
  const copy=net.then(r=>r.clone());
  e.waitUntil(copy.then(r=>r.ok?c.put(req,r):undefined).catch(()=>{}));
  return hit||net;
}
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const u=new URL(req.url);
  if(u.origin!==location.origin){if(/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))e.respondWith(swr(e));return}
  if(req.mode==='navigate'){if(u.pathname==='/'||u.pathname==='/index.html')e.respondWith(netFirst(e,'/'));return}
  if(u.pathname.startsWith('/api/')){e.respondWith(netFirst(e));return}
  e.respondWith(swr(e));
});
