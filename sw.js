// Static media and content-addressed bundles only. The entry document must see
// new releases. Saves, imported JSON, other Pages projects and writes bypass us.
const ROOT=new URL(self.registration.scope);
const CACHE='nanchuan-play:media:1';
const LIMIT=240;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

function kind(url){
 const u=new URL(url);
 if(u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
 const path=u.pathname.slice(ROOT.pathname.length);
 if(/^art\/(?:[\w-]+\/)*[\w.-]+\.webp$/.test(path))return 'image/webp';
 if(/^paint-[a-f0-9]+\.json$/.test(path))return 'application/json';
 if(/^(game|mirror)-[0-9a-f]+\.js$/.test(path))return 'javascript';
 if(/^screen-[0-9a-f]+\.css$/.test(path))return 'text/css'
}
function valid(response,type){
 return response?.status===200 && !response.redirected &&
   (response.headers.get('content-type')||'').split(';')[0].toLowerCase().endsWith(type) &&
   !/no-store|private/i.test(response.headers.get('cache-control')||'')
}
async function store(cache,url,copy){
 try{
  await cache.put(url,copy);
  const keys=await cache.keys();
  if(keys.length>LIMIT)await Promise.all(keys.slice(0,keys.length-LIMIT).map(key=>cache.delete(key)))
 }catch{/* Storage full or disabled. The original network response is still usable. */}
}
async function cached(url){
 try{
  const cache=await caches.open(CACHE);
  return [cache,await cache.match(url)]
 }catch{return []}
}
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.method!=='GET'||r.mode==='navigate'||r.headers.has('range'))return;
 const type=kind(r.url);
 if(!type)return;
 event.respondWith((async()=>{
  const [cache,found]=await cached(r.url);
  if(found)return found;
  const response=await fetch(r);
  if(cache&&valid(response,type))event.waitUntil(store(cache,r.url,response.clone()));
  return response
 })())
});

// Import just the files the visitor has already received. An HTTP cache miss
// must never issue an extra download, even on a slow connection.
self.addEventListener('message',event=>{
 const data=event.data;
 if(data?.type!=='seed'||!Array.isArray(data.urls))return;
 event.waitUntil(Promise.allSettled([...new Set(data.urls.slice(0,32))].map(async url=>{
  const type=kind(url);
  if(!type)return;
  const [cache,found]=await cached(url);
  if(!cache||found)return;
  const copy=await fetch(url,{mode:'same-origin',cache:'only-if-cached'});
  if(valid(copy,type))await store(cache,url,copy)
 })))
});
