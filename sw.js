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
 if(/^(?:forms|natural(?:7|19|40))-[a-f0-9]+\.webp$/.test(path))return 'image/webp';
 if(path==='audio/chapter01.mp3'||path==='audio/home-day-5ac212f56304.mp3'||path==='audio/outing-9767527e1608.mp3')return 'audio/mpeg';
 if(/^paint-[a-f0-9]+\.json$/.test(path))return 'application/json';
 if(/^(game|mirror)-[0-9a-f]+\.js$/.test(path))return 'javascript';
 if(/^screen-[0-9a-f]+\.css$/.test(path))return 'text/css'
}
function valid(response,type){
 if(response?.status!==200||response.redirected||response.headers.has('content-range')||
    /no-store|private/i.test(response.headers.get('cache-control')||''))return false;
 const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(type==='javascript')return mime==='text/javascript'||mime==='application/javascript';
 return mime===type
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
const SHELL='nanchuan-play:entry:1';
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
// An update can fail between index.html and its two required bundles.
// Retain one complete predecessor until the next complete release replaces it.
const PREVIOUS=new URL('index.html?previous',ROOT).href;
async function usable(saved,u){
 const info=await describe(saved);
 if(!info||u?.searchParams.has('v')&&u.searchParams.get('v')!==info.version)return;
 const cache=await caches.open(CACHE);
 const urls=info.files.map(file=>new URL(file,ROOT).href);
 const files=await Promise.all(urls.map(url=>cache.match(url)));
 if(files.every((response,i)=>valid(response,kind(urls[i]))))return saved
}
let updates=Promise.resolve();
function remember(response,info){
 updates=updates.then(async()=>{
  info=info||await describe(response);
  if(!info)return;
  const cache=await caches.open(SHELL);
  const old=await cache.match(ENTRY);
  const prior=await describe(old);
  if(prior&&prior.files.join('/')!==info.files.join('/')&&await usable(old)){
   await cache.put(PREVIOUS,old)
  }
  await cache.put(ENTRY,response)
 }).catch(()=>{});
 return updates
}
async function lastGood(u){
 const cache=await caches.open(SHELL);
 return await usable(await cache.match(ENTRY),u)||await usable(await cache.match(PREVIOUS),u)
}
async function within(p,ms){
 let timer;
 try{
  return await Promise.race([p,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms)})])
 }finally{clearTimeout(timer)}
}
async function requestHome(input,cache,signal){
 try{
  const response=await fetch(input,{cache,signal});
  const info=await describe(response).catch(()=>null);
  return {response,info,signal}
 }catch{return {}}
}
function retryHome(){
 const page='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>南川日记</title><style>body{margin:0;padding:26vh 8vw;text-align:center;font:16px/1.7 system-ui;color:#243854;background:#f6f5ef}h1{font:30px serif;letter-spacing:.15em}a{display:inline-block;padding:10px 24px;border-radius:24px;background:#344d73;color:white;text-decoration:none}</style><h1>南川日记</h1><p>暂时连不上首页，请检查网络后重试。<br>无需清除网站数据。</p><a href="./index.html">重新加载</a></html>';
 return new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})
}
function navigate(event,u){
 let saved;
 const decision=(async()=>{
  const controller=()=>typeof AbortController==='undefined'?null:new AbortController();
  const main=controller();
  const primary=requestHome(event.request,'no-cache',main?.signal);
  const first=await within(primary,2000);
  if(first?.info)return first;
  const cached=await within(lastGood(u).catch(()=>null),650);
  // A hanging request can otherwise be reused by a later reload.
  if(cached){main?.abort();return {response:cached}}
  // Try one other same-origin URL. Keep the visible address and all save keys.
  const alternate=new URL(u.pathname===ROOT.pathname?'index.html':'./',ROOT);
  alternate.search=u.search;
  const spare=controller();
  const backup=requestHome(alternate.href,'reload',spare?.signal);
  // A slow, valid primary response may still win during the second attempt.
  const both=Promise.all([primary,backup]);
  const candidates=[primary,backup].map(p=>p.then(x=>x.info?x:both.then(([a,b])=>a.info?a:b)));
  const recovered=await within(Promise.race(candidates),5000);
  if(recovered?.info){
   if(recovered.signal===main?.signal)spare?.abort();else main?.abort();
   return recovered
  }
  if(!recovered){main?.abort();spare?.abort()}
  if(!recovered||first?.response?.ok||recovered.response?.ok)return {response:retryHome()};
  return {response:first?.response||recovered.response||Response.error()}
 })().then(result=>{
  if(result.info)saved=remember(result.response.clone(),result.info);
  return result.response
 });
 event.waitUntil(decision.then(()=>saved).catch(()=>{}));
 return decision
}
// Only a complete, previously validated track can serve a seek. Never fetch
// an extra copy to fill a range miss or put a network 206 into Cache Storage.
async function seek(response,range){
 const [,a,b]=range;
 const blob=await response.blob(),size=blob.size;
 const start=a?Number(a):Math.max(size-Number(b),0);
 const end=a&&b?Math.min(Number(b),size-1):size-1;
 if(start>=size||end<start){
  return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
 }
 const headers=new Headers(response.headers);
 headers.delete('Content-Encoding');
 headers.set('Accept-Ranges','bytes');
 headers.set('Content-Length',String(end-start+1));
 headers.set('Content-Range','bytes '+start+'-'+end+'/'+size);
 return new Response(blob.slice(start,end+1),{status:206,headers})
}
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.method!=='GET')return;
 if(r.mode==='navigate'){
  const u=new URL(r.url);
  if(!r.headers.has('range')&&isHome(u))event.respondWith(navigate(event,u));
  return
 }
 const type=kind(r.url);
 if(!type)return;
 let range;
 if(r.headers.has('range')){
  if(type!=='audio/mpeg'||r.headers.has('if-range'))return;
  range=/^bytes=(\d*)-(\d*)$/i.exec(r.headers.get('range'));
  if(!range||!range[1]&&!range[2])return;
  if(range[1]&&range[2]&&Number(range[1])>Number(range[2]))return
 }
 event.respondWith((async()=>{
  const [cache,found]=await cached(r.url);
  if(valid(found,type))return range?seek(found,range):found;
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
   if(await lastGood(u))return;
   u.hash='';
   const response=await fetch(u.href,{mode:'same-origin',cache:'only-if-cached'});
   await remember(response)
  })().catch(()=>{}))
 }
 event.waitUntil(Promise.allSettled([...new Set(data.urls.slice(0,32))].map(async url=>{
  const type=kind(url);
  if(!type)return;
  const [cache,found]=await cached(url);
  if(!cache||valid(found,type))return;
  const copy=await fetch(url,{mode:'same-origin',cache:'only-if-cached'});
  if(valid(copy,type))await store(cache,url,copy)
 })))
});
