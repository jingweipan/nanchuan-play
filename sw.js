// Static media and content-addressed bundles only. The entry document must see
// new releases. Saves, imported JSON, other Pages projects and writes bypass us.
const ROOT=new URL(self.registration.scope);
const CACHE='nanchuan-play:media:2';
const LIMIT=240;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([
  self.clients.claim(),
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('nanchuan-play:')&&!k.endsWith(':2')).map(k=>caches.delete(k))))
])));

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
// Normal visits check the server first. After a slow or failed navigation,
// use the last playable shell only if both of its exact bundles are on disk.
const SHELL='nanchuan-play:entry:2';
const ENTRY=new URL('index.html',ROOT).href;
function isHome(u){
 return u.origin===ROOT.origin&&(u.pathname===ROOT.pathname||u.href.split(/[?#]/)[0]===ENTRY)
  &&[...u.searchParams.keys()].every(key=>key==='v')
}
async function describe(response){
 if(!valid(response,'text/html'))return;
 const text=await response.clone().text();
 if(text.length>40000)return;
 const version=text.match(/data-nc-edition="([\d.]+)"/)?.[1];
 const code=text.match(/id="ncGame"[^>]*src="(game-[a-f0-9]+\.js)"/)?.[1];
 const style=text.match(/id="ncStyle"[^>]*href="(screen-[a-f0-9]+\.css)"/)?.[1];
 if(version&&code&&style)return {version,files:[code,style]}
}
async function remember(response){
 if(!response||!await describe(response))return;
 const cache=await caches.open(SHELL);
 await cache.put(ENTRY,response)
}
async function lastGood(u){
 const saved=await (await caches.open(SHELL)).match(ENTRY);
 const info=await describe(saved);
 if(!info||u.searchParams.has('v')&&u.searchParams.get('v')!==info.version)return;
 const cache=await caches.open(CACHE);
 const files=await Promise.all(info.files.map(file=>cache.match(new URL(file,ROOT).href)));
 if(files.every(Boolean))return saved
}
function navigate(event,u){
 const network=fetch(event.request,{cache:'no-cache'}).catch(()=>null);
 // Keep checking for a new release even when the local copy won the race.
 const fresh=network.then(r=>{
  if(r?.ok)event.waitUntil(remember(r.clone()).catch(()=>{}));
  return r
 });
 event.waitUntil(fresh.then(()=>{}));
 return (async()=>{
  let timer;
  const limit=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),2500)});
  const result=await Promise.race([limit,fresh]);
  clearTimeout(timer);
  if(result&&result.status<500)return result;
  return await lastGood(u).catch(()=>null)||await fresh||Response.error()
 })()
}

self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.method!=='GET'||r.headers.has('range'))return;
 if(r.mode==='navigate'){
  const u=new URL(r.url);
  if(isHome(u))event.respondWith(navigate(event,u));
  return
 }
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
 if(event.source?.url){
  const u=new URL(event.source.url);
  if(isHome(u))event.waitUntil((async()=>{
   if(await (await caches.open(SHELL)).match(ENTRY))return;
   u.hash='';
   const response=await fetch(u.href,{mode:'same-origin',cache:'only-if-cached'});
   await remember(response)
  })().catch(()=>{}))
 }
 event.waitUntil(Promise.allSettled([...new Set(data.urls.slice(0,32))].map(async url=>{
  const type=kind(url);
  if(!type)return;
  const [cache,found]=await cached(url);
  if(!cache||found)return;
  const copy=await fetch(url,{mode:'same-origin',cache:'only-if-cached'});
  if(valid(copy,type))await store(cache,url,copy)
 })))
});
