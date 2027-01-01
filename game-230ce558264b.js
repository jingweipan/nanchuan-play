const Balance=(function freeze(o){for(const v of Object.values(o))if(v && typeof v==="object")freeze(v);return Object.freeze(o)})({"body":{"minKg":38,"maxKg":150,"referenceKg":63.2,"referenceCm":[93,80,104,61,37,32],"cmPerKg":[0.64,0.96,0.9,0.64,0.29,0.4],"lowRangeCm":[0.6,0,0.7,0,0.24,0.18],"lowStartKg":44,"lowSpanKg":6,"metabolism":{"offset":765,"perKg":9.5,"perSport":0.85,"perYear":-4,"min":950,"max":2400},"digestionFraction":0.1,"maxTrendChangeKg":0.14,"kcalScale":1078,"fluctuationKg":[0.12,0.24]},"satiety":{"thresholds":[10,25,45,76,86,96],"labels":["饿极了","饥饿","微饿","舒适","满足","过饱","太撑"],"bonus":[-40,-20,-5,10,5,-10,-25],"appetiteBase":42,"snackFactor":0.005,"snackMin":0.75,"snackMax":1.2,"shortDay":[0,32,3,30,11,11],"extendedDay":[0,16,3,15,11,11,16,15],"baseKcal":1220,"rateScale":4500,"appetiteRate":0.0018,"minRate":0.88,"maxRate":1.21,"studyCost":1,"maxDiscomfort":5,"severeImpact":25,"stressPerPoint":0.5},"outcome":{"moodThresholds":[20,40,60,80],"moodBonus":[-30,-15,0,5,10],"stressThresholds":[20,40,60,80,90],"stressBonus":[10,5,0,-15,-30,-50],"labels":["大失败","失败","普通","成功","大成功"],"gains":[0.2,0.55,0.85,1.08,1.42],"cash":[0.45,0.74,0.92,1.04,1.28],"moodCost":[1.5,1.25,1,0.85,0.7],"stressCost":[1.16,1.08,1,0.96,0.9],"restRelief":[0.64,0.82,0.95,1.08,1.34],"otherRelief":[0.32,0.62,0.88,1.08,1.36],"passMin":6,"restMin":24,"passMax":94,"base":59,"rest":72,"coffee":68,"workout":51,"class":53,"perCommunication":0.3,"perSport":0.16,"perStudy":0.09,"perMajor":0.035},"morning":{"base":65,"carry":0.18,"late":-6,"early":3,"goal":2,"neutralStress":30,"stressFactor":0.2,"stressMin":-14,"stressMax":5,"min":42,"max":85}});
const createBodyRules=(()=>{"use strict";const module={exports:{}};
'use strict';
// Measurements use cm and kg. Keep the tape order aligned with bodyLabels.
// Pass the two random draws in, so this module never advances a save's RNG.
module.exports = function createBodyRules({body: b}) {
  const limit = kg => Math.max(b.minKg,Math.min(b.maxKg,kg));
  const round = value => Math.round(value*10)/10;
  function measurements(weight) {
    const low = (Math.max(0,b.lowStartKg-weight)/b.lowSpanKg)**2;
    return [weight, ...b.referenceCm.map((cm,i) =>
      round(cm+(weight-b.referenceKg)*b.cmPerKg[i]+low*b.lowRangeCm[i]))];
  }
  function sizingWeight(waistCm) {
    return b.referenceKg+(waistCm-b.referenceCm[1])/b.cmPerKg[1];
  }
  function metabolism(weight,sport,years) {
    const m=b.metabolism;
    const kcal=m.offset+m.perKg*weight+m.perSport*(sport-50)+m.perYear*years;
    return Math.round(Math.max(m.min,Math.min(m.max,kcal)));
  }
  function energy(intake,base,activity) {
    const tef=Math.round(intake*b.digestionFraction);
    return {tef,net:intake-base-activity-tef};
  }
  function weigh(prior,net,first,second) {
    const mean=limit(prior+b.maxTrendChangeKg*Math.tanh(net/b.kcalScale));
    const [a,bias]=b.fluctuationKg;
    return {mean,weight:round(limit(mean+(first-.5)*a+(second-.5)*bias))};
  }
  return Object.freeze({measurements,sizingWeight,metabolism,energy,weigh,limit});
};

return module.exports;})();
const createVitalRules=(()=>{"use strict";const module={exports:{}};
'use strict';
// Stateless calculations shared by previews and live simulation.
module.exports = function createVitalRules({satiety: food, outcome: odds, morning: day}) {
  const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
  function band(value, thresholds) {
    for (let i=0;i<thresholds.length;i++) if (value<thresholds[i]) return i;
    return thresholds.length;
  }
  const moodBand = x => band(x.mood,odds.moodThresholds);
  const stressBand = x => band(x.stress,odds.stressThresholds);
  const fullnessLevel = x => Math.round(clamp(x.full??50,0,100));
  const isFull = x => fullnessLevel(x)===100;
  function satiety(x) {
    const full=fullnessLevel(x), i=band(full,food.thresholds), bonus=food.bonus[i];
    const impact=i<=1||i>=5?-bonus:0;
    return {full,bonus,label:food.labels[i],impact,factor:1};
  }
  function snackFullness(x,fill) {
    const delta=(x.appetite??food.appetiteBase)-food.appetiteBase;
    return Math.round(fill*clamp(1-delta*food.snackFactor,food.snackMin,food.snackMax));
  }
  function digest(state,extended,slot,studying,kcal) {
    const base=(extended?food.extendedDay:food.shortDay)[slot]||0;
    const delta=(state.appetite??food.appetiteBase)-food.appetiteBase;
    const rate=clamp(1+(kcal-food.baseKcal)/food.rateScale+delta*food.appetiteRate,food.minRate,food.maxRate);
    return Math.round(clamp(state.full-(base+(studying?food.studyCost:0))*rate,0,100)*100)/100;
  }
  function success(state,base,resting) {
    const points=satiety(state).bonus+odds.moodBonus[moodBand(state)]+odds.stressBonus[stressBand(state)];
    return clamp(Math.round(base+points),resting?odds.restMin:odds.passMin,odds.passMax);
  }
  function morning(previous,pressure,late,early,metGoal) {
    const sleep=late?day.late:early?day.early:0;
    const adjustment=clamp((day.neutralStress-pressure)*day.stressFactor,day.stressMin,day.stressMax);
    const mood=day.base+(previous-day.base)*day.carry+sleep+adjustment+(metGoal?day.goal:0);
    return Math.round(clamp(mood,day.min,day.max)*100)/100;
  }
  return Object.freeze({moodBand,stressBand,fullnessLevel,isFull,satiety,snackFullness,digest,success,morning});
};

return module.exports;})();
const createDayCycle=(()=>{"use strict";const module={exports:{}};
'use strict';
// The order of callbacks determines the RNG stream, the financial period
// and which day owns a journal entry. Date movement belongs to beginNextDay.
module.exports = function createDayCycle({
 isMonthEnd, isWeekEnd,
 closeDayFood, campusEnd, updateBody, restNight, captureDailyProgress, closeWeek,
 chatDay, socialDay, settleMonth, finishPaths, archiveDay, beginNextDay
}) {
 return function finishDay(s){
  const {log,already}=s.flow;
  const monthEnd=isMonthEnd(s.date);
  closeDayFood(s,log);
  campusEnd(s,log);
  updateBody(s,log);
  const night=restNight(s,log);
  captureDailyProgress(s,log);
  if(isWeekEnd(s.date))closeWeek(s);
  chatDay(s,log);
  socialDay(s,log);
  if(monthEnd)settleMonth(s,log);
  finishPaths(s,log);
  archiveDay(s,log,already);
  beginNextDay(s,log,night,monthEnd);
  return log
 };
};

return module.exports;})();
const createWardrobeShop=(()=>{"use strict";const module={exports:{}};
'use strict';
// Wardrobe transactions
// Pairing and quotes never change the player. Only buy commits an order.
// Closet indexes in worn are independent of persistent garment IDs.
module.exports = function createWardrobeShop({
 cat, fit, fitInfo, wardCats, wardrobeIDs, clothingCost, clothes, money
}) {
 function pair(state,a,at=state){
  const type=cat(a.i),other=type==='上衣'?'下装':type==='下装'?'上衣':'';
  const rest=state.worn.filter(k=>{
   const b=state.closet[k],t=cat(b.i);
   if(t===type||!fitInfo(at,b).ok)return false;
   return !(type==='套装'&&['上衣','下装'].includes(t)||other&&t==='套装')
  });
  if(other&&!rest.some(k=>cat(state.closet[k].i)===other)){
   const rank=k=>['合身','宽松','偏紧'].indexOf(fit(at,state.closet[k]));
   const matches=state.closet.map((_,k)=>k).filter(k=>cat(state.closet[k].i)===other&&fitInfo(at,state.closet[k]).ok);
   if(!matches.length)return {rest,missing:other};
   rest.push(matches.sort((x,y)=>rank(x)-rank(y))[0])
  }
  return {rest,missing:''}
 }
 function combo(state,k){
  const a=state.closet[k];if(!a||!fitInfo(state,a).ok)return null;
  const {rest,missing}=pair(state,a);
  if(missing)return null;
  return rest.concat(k).sort((x,y)=>wardCats.indexOf(cat(state.closet[x].i))-wardCats.indexOf(cat(state.closet[y].i)))
 }
 function quote(state,item){
  if(!wardrobeIDs.includes(item.i))return {error:'unavailable'};
  const cost=clothingCost(item.i);
  const owned=state.closet.findIndex(b=>b.i===item.i&&b.size===item.size);
  const fits=cat(item.i)==='鞋子'?item.size==='36':fitInfo(state,item).ok;
  const error=owned>=0?'owned':!fits?'size':state.cash<cost?'cash':'';
  return {cost,owned,error}
 }
 function buy(state,item){
  const {error,cost}=quote(state,item);
  if(error)return {error};
  const k=state.closet.length;
  // Compute the complete outfit before the charge. A missing partner is
  // a successful purchase too, with no change to the current outfit.
  const next=combo({closet:state.closet.concat(item),worn:state.worn,weight:state.weight},k);
  const undo=next?{k,prior:state.worn.slice()}:null;
  money(state,-cost,clothes[item.i]+' · '+item.size);
  state.closet.push(item);
  if(next)state.worn=next;
  return {k,undo}
 }
 return Object.freeze({pair,combo,quote,buy})
};

return module.exports;})();
const createSaveCodec=(()=>{"use strict";const module={exports:{}};
'use strict';
// Save codec. Decode and validate without touching the browser or the active game.
// The legacy schedule and wardrobe migrations are separate: validate stable IDs
// here, then resolve retired garments in ensureLife after a successful read.
module.exports = function createSaveCodec({
 utc, copy, clothes, cat, sizes, starterOutfits, names, skills, people, cleanName,
 validBirthday, goals, acts, items, byId, isNightAction, emptySlot
}) {
 function decode(raw,imported=false){
  if(!imported)return JSON.parse(raw);
  return JSON.parse(raw,(key,value)=>{
   if(['__proto__','constructor','prototype'].includes(key)||
      typeof value==='string'&&/[<>]/.test(value))throw Error('Invalid import');
   return value
  })
 }
 function calendarDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  // A finite timestamp alone accepts 2027-02-31 as March 3 in some engines.
  const ms=utc(date);
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===date
 }
 function validCalendar(x){
  if(!calendarDate(x.date))return false;
  if(x.journey?.until&&!calendarDate(x.journey.until))return false;
  const days=x.planned;
  return days==null||typeof days==='object'&&!Array.isArray(days)&&
   Object.keys(days).every(d=>calendarDate(d)&&Array.isArray(days[d]))
 }
 function knownItem(a){
  if(!a||!Number.isInteger(a.i)||!clothes[a.i])return false;
  if(cat(a.i)==='鞋子')return a.size==='36';
  return sizes.includes(a.size)||(starterOutfits.includes(a.i)&&a.size==='均码')
 }
 function validStats(x){
  if(!Number.isFinite(x.cash))return false;
  const keys=['weight','fans',...Object.keys(names),...Object.keys(skills),...Object.keys(people)];
  return keys.every(k=>{
   if(k!=='communication')return Number.isFinite(x[k]);
   return !Object.hasOwn(x,k)||(Number.isFinite(x[k])&&x[k]>=0&&x[k]<=100)
  })
 }
 function validate(x){
  if(x?.v!==4||!validCalendar(x)||!validStats(x))return false;
  if(x.identity&&(!cleanName(x.identity.name)||!validBirthday(x.identity.birthday)))return false;
  if(x.goal!=='neutral'&&!Object.hasOwn(goals,x.goal))return false;
  if(!Array.isArray(x.plan)||![3,6,8].includes(x.plan.length))return false;
  if(!x.plan.every(p=>typeof p?.id==='string'&&(p.id==='checkin'||Object.hasOwn(acts,p.id))))return false;
  if(!Array.isArray(x.closet)||!x.closet.every(knownItem))return false;
  if(!Array.isArray(x.stock)||x.stock.length!==items.length)return false;
  if(!Array.isArray(x.month?.ledger)||!x.seen||!x.flags||!Array.isArray(x.decisions))return false;
  return !x.pending||!!byId(x.pending,x)
 }
 function applyDefaults(x){
  if(x.identity&&typeof x.identity==='object'){
   if(!['tall','petite'].includes(x.identity.bodyType)){
    x.identity.bodyType='tall';x.identity.original979=true
   }else if(x.identity.bodyType==='petite'||x.identity.original979!==true)delete x.identity.original979
  }
  const june=x.id==='june';
  const fields={writing:june?60:40,planning:june?55:35,video:june?50:30,knowledge:june?58:32,
   newsStudy:0,avLang:0,writingSkill:0,interview:0,editing:0,pr:0,psychSkill:0,expression:0};
  for(const [key,value] of Object.entries(fields)){
   if(x[key]==null)x[key]=value;
   for(const snap of [x.weekStart,x.month?.start,x.flow?.log?.before]){
    if(snap&&typeof snap==='object'&&snap[key]==null)snap[key]=x[key]
   }
  }
 }
 // The five daytime periods plus dawn, lunch and the evening have stable IDs 0..7.
 // Some versions appended empty cells on every render. Keep real overflow entries
 // separately, even if another plan already occupies the corresponding night.
 function compact(x,day,where){
  if(!Array.isArray(day)||day.length<=8)return day;
  const out=day.slice(0,8);
  for(let i=8;i<day.length;i++){
   const v=day[i];
   if(v==null)continue;
   const placeholder=typeof v==='object'&&Object.keys(v).every(k=>['id','autoFill','fallback','infill'].includes(k))&&
     (v.id==null||['idle75','mealBreakfast','mealLunch','mealDinner','sleepNight'].includes(v.id));
   if(placeholder)continue;
   (x.legacyPlans978??=[]).push({where,slot:i,entry:v});
   if(i===13&&v.manual&&!v.fixed&&(v.id==='sleepNight'||isNightAction(v.id))&&
     emptySlot(out[5])&&!out[5].fixed&&!out[5].meet&&!out[5].trip&&!(where===x.date&&x.flow?.i>5))
    out[5]={...v,id:v.id==='sleepNight'?'night75Early':v.id}
  }
  return out
 }
 function prepare(input){
  if(input?.v!==4||!Array.isArray(input.plan))return null;
  // Operate on a detached copy, including on validation failure. Data used by
  // the rollback archive and manual slots must remain byte-for-byte original.
  const x=copy(input);
  if(!validCalendar(x))return null;
  applyDefaults(x);
  x.plan=compact(x,x.plan,x.date);
  if(x.routine)x.routine=compact(x,x.routine,'routine');
  for(const day of Object.keys(x.planned||{}))x.planned[day]=compact(x,x.planned[day],day);
  if(!validate(x))return null;
  x.saveRev978=1;
  return x
 }
 return Object.freeze({decode,applyDefaults,prepare,validate})
};

return module.exports;})();
const BodyRules=createBodyRules(Balance), VitalRules=createVitalRules(Balance);
const lakePortrait="art/v6/lake.webp";
// The home close-up, the dressing room and saved outfits use the same drawing.
// Only the framing and motion state belong to each screen.
const wardrobeMirror=(()=>{
 const source='./mirror-eee7ca1ddfba.js';
 let painter,loading,attempt=0;
 const stage=()=>document.querySelector('dialog[open] #vnHeroStage')||document.getElementById('closetStage')||document.getElementById('todayFigure905');
 function openCloset(){
  if(!loading){
   const retry=attempt++ ? '?retry='+attempt : '';
   loading=import(source+retry).then(m=>painter=m.default).catch(err=>{loading=null;throw err})
  }
  return loading
 }
 function sync(){
  const next=stage();
  // Already loaded painters also receive departures so they can stop rendering,
  // release their observers and cancel a pending weight preview.
  if(painter)return painter.sync(source,portrait73.air);
  if(!next||next.classList.contains('vnPainted'))return;
  const button=next.querySelector('.wcLoader');
  if(!button||button.dataset.opening)return;
  button.dataset.opening='1';
  button.hidden=false;
  button.classList.remove('error');
  button.textContent='正在载入立绘…';
  openCloset().then(module=>{
   delete button.dataset.opening;
   if(stage()===next)module.sync(source,portrait73.air)
  },()=>{
   delete button.dataset.opening;
   if(stage()!==next)return;
   button.classList.add('error');
   button.textContent='点此重新加载立绘';
   button.onclick=sync
  })
 }
 sync.naturalBust84=async(ids,current)=>{
  const module=await openCloset();
  if(current())return module.sync.naturalBust84(ids,current)
 };
 sync.bloomBust=async(kg,ids,current)=>{
  const module=await openCloset();
  if(current())return module.sync.bloomBust(kg,ids,current)
 };
 sync.dialogueCloth=async(ids,kg,current)=>{
  const module=await openCloset();
  if(current())return module.sync.dialogueCloth(ids,kg,current)
 };
 return {sync}
})();

const DAY=86400000,utc=d=>Date.parse(d+'T00:00:00Z'), shift=(d,n=1)=>new Date(utc(d)+n*DAY).toISOString().slice(0,10),dow=d=>new Date(utc(d)).getUTCDay(),md=d=>+d.slice(5,7)+'月'+ +d.slice(8)+'日',yd=d=>d.slice(0,4)+'年'+md(d),week=d=>'星期'+'日一二三四五六'[dow(d)],endMonth=d=>shift(d.slice(0,8)+'01',32).slice(0,8)+'01',last=d=>shift(endMonth(d),-1),num=n=>Math.round(n).toLocaleString('zh-CN'),yuan=n=>'¥'+num(n),fan=n=>n>=1e4?(n/10000).toFixed(1)+'万':num(n),round=n=>Math.round(n*10)/10,clamp=(v,l=0,h=100)=>Math.max(l,Math.min(h,v)),copy=v=>JSON.parse(JSON.stringify(v)),total=a=>a.reduce((x,y)=>x+y,0);
const chapters=[
 ['九月的白裙子','在 306 安顿下来，交出第一张有故事的照片。'],
 ['镜头另一边','在自己的爱好与别人的期待之间，决定要拍什么。'],
 ['一张餐桌','体测、合租和账号邀约挤进同一张日程表。'],
 ['冬天的邀约','在期末之前，试试能否为自己的作品标价。'],
 ['回家的车票','回到熟悉的小城，把这半年说给家人听。'],
 ['春节的旧相册','重逢高中朋友，在新旧生活之间做一次选择。'],
 ['开学后的空座位','重新认识室友，试着找回被打乱的上课节奏。'],
 ['另一种人生','面对职业邀约，为以后的生活留一点空间。'],
 ['逐渐失衡的大学生活','分配团队收入，决定还有多少时间留给自己。'],
 ['二十岁的岔路口','在期末和工作之间，决定把有限的时间留给谁。'],
 ['盛夏的来信','不同的城市、不同的邀请。给在意的人留个位置。'],
 ['再拍一张合照','回到最初的约定，写完大一最后一页。'],
 ['往后的每一天','自由生活已开放。继续工作、相聚，或跟着自己的节奏过日子。']];
const chapter=d=>d>='2027-09-01'?12:(+d.slice(5,7)+3)%12;
const goals={enjoy:'享受生活',love:'甜蜜恋爱',study:'用心读书',career:'经营事业',friends:'珍惜友情',fit:'规律作息'};
const names={looks:'颜值',aura:'气质',study:'智力',sport:'运动',discipline:'自律',greed:'贪食',lazy:'懒惰',appetite:'食量',fame:'人气',mood:'心情',full:'饱腹',communication:'交流',writing:'文笔',planning:'策划',video:'视频制作',knowledge:'学识'};
const skills={photo:'摄影',makeup:'化妆',style:'穿搭',cook:'厨艺',edit:'剪辑',taste:'美食品鉴',camera:'上镜',biz:'谈判',model:'模特',live:'直播',newsStudy:'新闻学',avLang:'视听语言',writingSkill:'写作',interview:'采访',editing:'编辑',pr:'公关',psychSkill:'心理',expression:'表达'};
const people={zhou:'周予安',ke:'唐可可',mian:'陈雨眠',ruo:'林若曦',su:'苏雨桐',wang:'王老师'};
// This is a per-character choice. Older saves used the natural drawing and
// the original measurements. Their current weight and historical data stay intact.
const builds979=Object.freeze({
 tall:Object.freeze({label:'高挑型',height:168,kg:50.7,pose:'rest'}),
 petite:Object.freeze({label:'娇小型',height:158.6,kg:45.2,pose:'peace'})
});
const legacy979=Object.freeze({...builds979.tall,height:158.6,kg:45.2});
const type979=x=>x?.identity?.bodyType==='petite'?'petite':'tall';
const build979=x=>!x?.identity?.bodyType||x.identity.original979?legacy979:builds979[type979(x)];
const height979=x=>build979(x).height;
const startKg979=x=>build979(x).kg;
const starting979=(type,j)=>Math.round((builds979[type].kg+(j?18:0))*10)/10;
const bodyLabels=['体重 kg','胸围 cm','腰围 cm','臀围 cm','大腿围 cm','小腿围 cm','上臂围 cm'];
const items=['矿泉水','巧克力','薯片','面膜','曲奇','可乐','奶茶','小蛋糕','冰淇淋','泡面','混合坚果','水果'];
const prices=[2,9,8,12,16,4,13,10,7,5,15,12];
// Wardrobe catalog
// IDs are shared with saves, gallery memories and the separate portrait renderer.
// Never reuse a retired ID. Sorting the data below cannot renumber a garment.
const retiredTop=2,defaultTop=19;
const starterOutfits=Object.freeze([39,40]);
const wardCats=Object.freeze(['全部','套装','上衣','下装','外套','鞋子']);
const garments=(()=>{
 const entries=[];
 // Zone indexes refer to bodyLabels. Ease is expressed in cm, in zone order.
 const zones={套装:[2,1,3],上衣:[1,2,6],外套:[1,6,2],下装:[2,3],鞋子:[]};
 const trousers=[2,3,4];
 function add(id,name,kind,price,ease,measure=zones[kind]){
  if(!Number.isInteger(id)||id<0||entries[id]||!zones[kind]||measure.length!==ease.length||
     !Number.isInteger(price)||price<0)throw Error('Invalid wardrobe entry '+id);
  entries[id]=Object.freeze({id,name,kind,price,ease:Object.freeze(ease),zones:Object.freeze(measure)})
 }
 add(0,'白色连衣裙','套装',229,[3,4,7]);
 add(1,'白色帆布鞋','鞋子',179,[]);
 add(2,'白色 T 恤','上衣',118,[4,5,3]);
 add(3,'牛仔短裤','下装',159,[2,1,2],trousers);
 add(4,'黑色百褶裙','下装',129,[1,5]);
 add(5,'粉色睡衣','套装',239,[7,7,8]);
 add(6,'白色羽绒服','外套',299,[9,5,9]);
 add(7,'米白色长款大衣','外套',309,[7,4,8]);
 add(8,'黑色 A 字裙','下装',129,[2,4]);
 add(9,'浅灰色针织衫','上衣',108,[5,6,3]);
 add(10,'粉色卫衣','上衣',118,[8,8,5]);
 add(11,'直筒牛仔裤','下装',159,[2,2,1],trousers);
 add(12,'加绒长裤','下装',129,[4,4,3],trousers);
 add(13,'米色卫衣','上衣',108,[7,8,5]);
 add(14,'羊毛大衣','外套',299,[6,4,7]);
 add(15,'灰色休闲裤','下装',159,[6,7,4],trousers);
 add(16,'奶油色开衫','外套',279,[5,4,6]);
 add(17,'粉色针织衫','上衣',108,[4,5,3]);
 add(18,'酒红色针织连衣裙','套装',249,[4,4,5]);
 add(19,'白色宽松短袖','上衣',128,[7,9,4]);
 add(20,'浅灰色露肩上衣','上衣',98,[4,5,3]);
 add(21,'黑色方领短袖','上衣',108,[2,4,2]);
 add(22,'粉色泡泡袖上衣','上衣',118,[3,6,1]);
 add(23,'黑色百褶短裙','下装',159,[1,4]);
 add(24,'浅蓝色牛仔短裤','下装',129,[1,2,1],trousers);
 add(25,'灰色休闲短裤','下装',139,[5,6,4],trousers);
 add(26,'白色碎花连衣裙','套装',249,[3,5,7]);
 add(27,'浅粉色约会连衣裙','套装',259,[2,3,6]);
 add(28,'黑色吊带长裙','套装',229,[3,4,5]);
 add(29,'白色休闲鞋','鞋子',179,[]);
 add(30,'米色防晒外套','外套',299,[7,5,8]);
 add(31,'海军蓝连体泳装','套装',259,[5,5,5]);
 add(32,'奶油白度假泳装','套装',229,[5,6,6]);
 add(33,'松绿缎面衬衫','上衣',108,[3,6,2]);
 add(34,'浅杏色阔腿裤','下装',149,[4,7,6],trousers);
 add(35,'蓝灰色西装外套','外套',309,[4,2,5]);
 add(36,'月白色礼服裙','套装',229,[2,3,5]);
 add(37,'藏青运动鞋','鞋子',179,[]);
 add(38,'薄荷色运动套装','套装',249,[6,6,7]);
 add(39,'学院格裙','套装',259,[3,4,7]);
 add(40,'雾蓝花裙','套装',229,[4,3,6]);
 return Object.freeze(entries)
})();
const wardrobeIDs=Object.freeze(garments.filter(g=>g.id!==retiredTop).map(g=>g.id));
const clothes=Object.freeze(garments.map(g=>g.name));
const cat=i=>garments[i]?.kind;
const clothingCost=i=>garments[i]?.price;
const wardrobeItem=(i,size,date)=>({i,size:cat(i)==='鞋子'?'36':size,date});
const sizes=['XXS','XS','S','M','L','XL','XXL','3XL','4XL','5XL','6XL','7XL','8XL','9XL','10XL','11XL','12XL'];
const sizeCap=[56,60,64,69,74,79,84,90,97,105,114,123,132,141,150,160,171];
const outfitEffects={
 39:{study:3,aura:2},40:{aura:3,looks:2},
 套装:{looks:2,aura:2},上衣:{study:1,aura:1},下装:{looks:1,aura:1},
 外套:{aura:1},鞋子:{sport:1}
};
// Preserve the state-based interface used by charts and clothing fit.
function body(state){return BodyRules.measurements(state.weight)}
function fitInfo(state,item){
 const kind=cat(item.i);
 if(kind==='鞋子')return {label:'合脚',ok:true,zone:'鞋码',room:0,limit:36,value:36,tone:'fit'};
 const idx=sizes.indexOf(item.size);
 if(idx<0)return {label:'穿不上',ok:false,zone:'尺码',tone:'over',room:-999};
 const {zones,ease}=garments[item.i];
 const current=body(state),guide=body({weight:BodyRules.sizingWeight(sizeCap[idx])});
 let tight=null;
 zones.forEach((j,k)=>{
  const value=current[j],limit=round(guide[j]+ease[k]),room=round(limit-value);
  const scale=j===6?2.4:j===4?1.6:j===1?1.35:1;
  const spare=room*scale;
  if(!tight||spare<tight.spare)tight={value,limit,room,spare,zone:bodyLabels[j].split(' ')[0]};
 });
 const {spare}=tight;
 const [label,tone]=spare<0?['穿不上','over']:spare<=2?['偏紧','snug']:spare>=8?['宽松','loose']:['合身','fit'];
 return {...tight,label,tone,ok:spare>=0};
}
function fit(state,item){return fitInfo(state,item).label}
function suggestedSize(state,i){
 if(cat(i)==='鞋子')return '36';
 let best=null;
 for(const size of sizes){
  const info=fitInfo(state,{i,size});
  if(!info.ok)continue;
  if(!best||Math.abs(info.spare-4.5)<best.diff)best={size,diff:Math.abs(info.spare-4.5)};
  if(info.spare>=4.5)break;
 }
 return best?.size||sizes.at(-1);
}
function starterClothes(weight,date){
 return starterOutfits.map(i=>wardrobeItem(i,suggestedSize({weight},i),date))
}
// Keep every item in the closet. If a core piece no longer fits, prefer
// another owned outfit. Home wear is a fallback with no equipment effects.
function checkWornSize(state){
 const prior=state.worn;
 if(prior.every(k=>fitInfo(state,state.closet[k]).ok))return;
 const available=prior.filter(k=>fitInfo(state,state.closet[k]).ok);
 const kinds=available.map(k=>cat(state.closet[k].i));
 if(kinds.includes('套装')||(kinds.includes('上衣')&&kinds.includes('下装'))){
  state.worn=available;return;
 }
 const suit=state.closet.findIndex(a=>cat(a.i)==='套装'&&fitInfo(state,a).ok);
 const ornaments=available.filter(k=>['鞋子','外套'].includes(cat(state.closet[k].i)));
 state.worn=suit<0?ornaments:[suit,...ornaments]
}
function wearText(s){
 const list=s.worn.map(k=>s.closet[k]).filter(Boolean);
 const fallback=!list.some(a=>['套装','上衣'].includes(cat(a.i)));
 return [...(fallback?['居家服']:[]),...list.map(a=>clothes[a.i])].join(' · ')
}

// Equipment is derived from wardrobe indices. Never write bonuses into base attributes.
function clothingBonus(i){
 return clothes[i]?(outfitEffects[i]||outfitEffects[cat(i)]):{}
}
function wornBonus(s){
 const total={};
 for(const k of s.worn||[]){
  const a=s.closet?.[k];
  if(!a||!fitInfo(s,a).ok)continue;
  for(const [key,n] of Object.entries(clothingBonus(a.i)))total[key]=(total[key]||0)+n
 }
 return total
}
function dressedStat(s,key,bonus=wornBonus(s)){
 return bonus[key]?clamp(s[key]+bonus[key]):s[key]
}
// Only the adapter knows the engine ledger and garment names.
const wardrobeShop = createWardrobeShop({
 cat, fit, fitInfo, wardCats, wardrobeIDs, clothingCost, clothes, money
});
function migrateWhiteTee(s){
 // A photo may outlive the garment. Only these two collections store clothing IDs.
 for(const group of [s.vn?.album,s.vn?.book]){
  if(!Array.isArray(group))continue;
  for(const entry of group)if(Array.isArray(entry?.ids)&&entry.ids.includes(retiredTop))
   entry.ids=entry.ids.map(i=>i===retiredTop?defaultTop:i)
 }
 if(!s.closet.some(a=>a.i===retiredTop))return;
 // Reuse an existing loose tee of the same size, keeping its purchase date.
 // worn points into the closet, so remap every slot when two copies collapse.
 const bySize=new Map(s.closet.filter(a=>a.i===defaultTop).map(a=>[a.size,a]));
 const items=s.closet.map(a=>{
  if(a.i!==retiredTop)return a;
  if(!bySize.has(a.size))bySize.set(a.size,{...a,i:defaultTop});
  return bySize.get(a.size)
 });
 s.closet=[...new Set(items)];
 const slots=new Map(s.closet.map((a,k)=>[a,k]));
 if(Array.isArray(s.worn))s.worn=s.worn.map(k=>Number.isInteger(k)?slots.get(items[k]):k)
}
function ensureWardrobe(s){
 if(!Array.isArray(s.closet))s.closet=[];
 migrateWhiteTee(s);
 const migrating=s.wardrobeVersion!==2;
 // Keep indices stable and convert the two legacy one-size outfits once.
 for(const i of starterOutfits){
  const a=s.closet.find(a=>a.i===i);
  if(!a)s.closet.push(wardrobeItem(i,suggestedSize(s,i),s.date));
  else if(a.size==='均码')a.size=suggestedSize(s,i)
 }
 s.wardrobeVersion=2;
 const slots=new Set(),worn=[];
 for(const k of Array.isArray(s.worn)?s.worn:[]){
  if(!Number.isInteger(k)||!s.closet[k])continue;
  const kind=cat(s.closet[k].i);
  if(slots.has(kind))continue;
  if(kind==='套装'?(slots.has('上衣')||slots.has('下装')):slots.has('套装')&&['上衣','下装'].includes(kind))continue;
  slots.add(kind);worn.push(k)
 }
 if(!slots.has('套装')&&!(slots.has('上衣')&&slots.has('下装'))){
  const plaid=s.closet.findIndex(a=>a.i===starterOutfits[0]);
  s.worn=worn.filter(k=>['鞋子','外套'].includes(cat(s.closet[k].i)));
  if(migrating&&plaid>=0)s.worn.unshift(plaid)
 }else s.worn=worn;
 checkWornSize(s)
}
// [activity, place, spending, reserved, preference, stress, base changes, design note]
// The planner and the resolver consult this same table. Money from work is calculated separately.
const acts={
 martShift:['便利店兼职','晴川便利店',0,null,'career',7,{communication:.18,discipline:.10},'在晴川便利店收银、补货。每班基础工资 ¥80，交流越高越容易成功。表现、压力和同日加班会影响实收。'],
 homework9:['做专业作业','自习室',0,null,'study',5,{study:.36,major:.29,discipline:.15},'推进本周专业作业。完整教学周需要三次，少交会扣主修成绩。'],
 coffee9:['咖啡店休闲','大学路咖啡店',12,null,'enjoy',-7,{mood:3,taste:.06},'带上十二元就能入座。依贪食、饱腹和余额点单，约十二到三十二元。'],
 proof:['校报校对','线上兼职',0,null,'career',5,{major:.08,study:.1,discipline:.08},'检查错字和引文。智力和采编水平越高，稿费越多。'],
 transcribe:['音频转写','线上兼职',0,null,'career',6,{edit:.08,live:.05,discipline:.06},'把访谈录音整理成文稿。剪辑和直播能力影响报酬。'],
 stretch:['拉伸放松','住处',0,null,'fit',-5,{sport:.16,mood:1},'舒展肩颈，缓一缓久坐的疲惫。'],
 journalLove:['写心动日记','住处',0,null,'love',-4,{mood:2,aura:.11},'记下让自己心动的小事，想想喜欢什么样的人。'],
 sunrise:['整理今天的书包','住处',0,null,'fit',0,{discipline:.04},'上课日要准备功课，考试周格外忙。'],
 pause:['午间小憩','住处',0,null,'enjoy',-2,{mood:1},'缓解压力，给下午留一点余裕。'],
 dusk:['湖边散心','南川湖',0,null,'fit',-5,{sport:.14,mood:1},'不用花钱，在晚风里慢慢放松。'],
 class:['图书馆自习','图书馆',0,null,'study',5,{study:.65,major:.16,discipline:.22,lazy:-.1},'积累智力，也能提高采编水平。'],
 review:['整理课堂笔记','自习室',0,null,'study',4,{study:.37,major:.1,discipline:.14},'当天上过课，再整理笔记会加深理解。'],
 press:['校报采写','新闻楼',0,null,'study',8,{major:.43,edit:.07,wang:.3},'练习采访和叙事，积累约稿资格。'],
 seminar:['专题研讨','研讨室',0,null,'study',11,{major:.64,study:.45,camera:.11,wang:.38},'练习新闻选题和采写，适合压力较低时。'],
 improv:['即兴表演','小剧场',15,null,'study',3,{camera:.16,live:.07,aura:.14},'和陌生人搭戏，练习临场表达。'],
 retouch:['后期修图','机房',0,null,'study',5,{photo:.08,edit:.14,style:.05},'当天先拍照再修图，素材可以直接用。'],
 photo:['校园扫街摄影','南川大学',0,null,'study',2,{photo:.14,sport:.1,fame:.12},'给作品集攒素材，也能为以后的摄影工作做准备。'],
 consult:['找辅导员说明情况','教务楼',0,null,'study',-7,{flag:'counseled',wang:6,study:2,discipline:1,major:.25},'及时说明出勤情况，完成这次教务约谈。'],
 workout:['操场跑圈','校田径场',0,null,'fit',-5,{sport:.85,discipline:.28,lazy:-.22,mood:1},'运动越好，跑得越远，消耗的热量越多。'],
 danceFit:['排练舞步','舞蹈房',6,null,'fit',-3,{sport:.47,aura:.26,camera:.08,model:.08},'花一点场地费，兼顾体能和舞台感。'],
 swim:['校队泳道训练','游泳馆',12,null,'fit',-8,{sport:1.02,discipline:.24,mood:2},'完成几组游泳训练，放松身心。'],
 walk:['和若曦散步','操场',0,null,'fit',-4,{ruo:1,sport:.34},'一起聊聊近况，走几圈就回去。'],
 spa:['护肤，早点睡','住处',0,null,'fit',-9,{mood:1,discipline:.24},'有面膜时自动用一张，额外改善颜值。'],
 rest:['宿舍补觉','住处',0,null,'enjoy',-10,{lazy:.32,discipline:-.18},'拉好床帘睡一觉，醒来轻松不少。'],
 daySnack:['吃零食','住处',0,null,'enjoy',-4,{mood:4},'从背包拿一份零食，放松一下，心情也会好一点。'],
 quiet:['静心听歌','住处',0,null,'enjoy',-10,{mood:2},'把手机调成静音，让脑子休息一下。'],
 home:['窝在沙发追剧','住处',0,null,'enjoy',-7,{mood:3,lazy:.31,discipline:-.19},'喜欢宅家时格外放松。有库存会吃零食。'],
 shop:['去超市囤货','校园超市',62,null,'enjoy',-3,{mood:2,greed:.16},'补充巧克力、薯片、可乐、奶茶和冰淇淋。'],
 solo:['做一道拿手菜','共享厨房',16,null,'enjoy',-4,{cook:.17,taste:.08,discipline:.09},'练厨艺，可以抵这一餐的费用。'],
 bake:['烘焙试方','共享厨房',24,null,'enjoy',-3,{cook:.2,taste:.14,greed:.16,mood:1},'做好后带回一份甜点，品鉴能力高会多做一份。'],
 practice:['练习妆容','住处',6,null,'enjoy',-2,{makeup:.19,style:.06,looks:.1},'先试妆再去试拍，更容易进入状态。'],
 thrift:['二手店搭配','大学路',12,null,'enjoy',-4,{style:.19,model:.06,aura:.18},'试配同一件衣服，找出自己的镜头风格。'],
 travel:['坐车去海边','鹿港',96,null,'enjoy',-17,{mood:6,photo:.09,aura:.14},'花半天离开校园，给自己放个假。'],
 cafe:['和可可探店','大学路',42,null,'friends',-6,{ke:1.5,taste:.13,greed:.26},'和可可分着尝新口味，餐费已含。'],
 dinner:['和室友聚餐','南门餐馆',38,null,'friends',-7,{ke:1,mian:1,ruo:1,mood:3,greed:.22},'晚餐一起吃，三位室友都会来。'],
 talk:['找雨眠聊聊','图书馆外',0,null,'friends',-4,{mian:1.3,edit:.06},'互相看一段素材，聊剪辑也聊心事。'],
 friends:['回寝室串门','306 寝室',0,null,'friends',-4,{ke:.9,mian:.9,ruo:.9,mood:1},'和大家一起坐一会儿，保持联系。'],
 family:['给家里打电话','住处',0,null,'friends',-6,{mood:3,aura:.08},'听几句家常，心里踏实一点。'],
 volunteer:['图书馆志愿服务','图书馆',0,null,'friends',3,{fame:.42,discipline:.19,wang:.58},'在咨询台轮值，认识别的系的同学。'],
 mealBreakfast:['吃早饭','食堂 / 住处',0,null,'enjoy',-2,{mood:1,greed:.05},'简单吃点早饭，开始一天。'],
 mealLunch:['吃午饭','食堂',0,null,'enjoy',-3,{mood:1,greed:.08},'中午好好吃一顿。'],
 mealDinner:['吃晚饭','食堂 / 住处',0,null,'enjoy',-3,{mood:1,greed:.1},'晚上吃顿饭，休息一下。'],
 sleepNight:['睡觉','住处',0,null,'enjoy',-8,{mood:2,discipline:.05},'早点休息，明天继续。'],
 garden:['屋顶花园值日','天台',0,null,'friends',-7,{sport:.18,mood:2,ruo:.7,discipline:.1},'陪若曦给花浇水，花不了多少力气。'],
 date:['和予安散步','沿江步道',0,null,'love',-5,{zhou:1.5,trust:.66,bond:.21,sport:.12,spark:.85},'边走边说话，积累信任和默契。'],
 cook:['一起做晚饭','住处',22,null,'love',-5,{cook:.16,taste:.07,zhou:1.4,bond:.48,greed:.2},'请予安教你一道菜，包含餐费。'],
 letter:['给予安写信','住处',0,null,'love',-4,{zhou:.75,trust:.55,major:.07,mood:1},'把当面没说出口的事写下来。'],
 partner:['两人电影之夜','住处',0,null,'love',-8,{zhou:1.2,trust:.4,bond:.35,spark:.38},'有投影仪时，约会会更有新鲜感。'],
 club:['去美食社试吃','美食社',12,null,'love',-3,{flag:'met',zhou:1.7,cook:.08,taste:.12},'开放试吃日，不必先加入社团。'],
 shoot:['拍摄美食视频','街角小店',18,null,'career',8,{photo:.11,taste:.07,camera:.08,major:.12},'未开账号前积累作品，开通后每天最多发一条。'],
 edit:['剪辑和发片','工作桌',0,null,'career',7,{edit:.16,discipline:.08,major:.1},'当天拍完再剪有额外练习效果，发片每日一次。'],
 model:['服装试拍','雨桐工作室',12,null,'career',9,{model:.15,makeup:.07,style:.07,camera:.06,aura:.11},'妆容、模特能力与状态影响交付。合约内按月结算。'],
 live:['直播带货','直播间',0,null,'career',12,{live:.18,biz:.07},'表现受口播、设备和状态影响，按成交量结佣金。'],
 job:['咖啡店轮班','咖啡店',0,null,'career',9,{biz:.04,discipline:.17},'基础报酬 95 元，谈判能力影响小费。'],
 tutor:['一对一家教','自习室',0,null,'career',8,{study:.18,major:.19,live:.08},'智力和采编水平越高，家教报酬越高。'],
 assist:['影棚助理','摄影棚',0,null,'career',7,{photo:.08,style:.06,model:.03},'学习灯光与造型，摄影能力影响日薪。'],
 column:['专栏约稿','编辑部',0,null,'career',13,{major:.36,edit:.13,fame:.26},'用采访和剪辑经验接稿，稿酬随水平提高。'],
 business:['接拍本地商单','摄影棚',0,null,'career',13,{biz:.12,photo:.06,major:.1},'摄影和谈判决定报价，客户验收后才结尾款。'],
 meeting:['和团队开会','工作室',0,null,'career',6,{biz:.14,mian:1.3,ke:1.3,trust:.22},'和可可、雨眠对齐下一支视频的分工。'],
 brand:['选款和样衣打版','设计室',36,null,'career',10,{style:.16,biz:.12,su:1},'和雨桐挑选样衣，验收后收取尾款。'],
 train:['练习口播','住处',0,null,'career',4,{camera:.1,live:.12,major:.08},'练习对镜说话，为直播打基础。']
};
const slots=['清晨','上午','午间','下午','傍晚','晚上'],clock=['07:00','08:00','12:10','14:00','19:00','20:00'];
// Saved keys 0..5 keep their meaning, including the evening action at 5.
const periods821=[1,6,3,7,4];
function time821(i){
 return i===6?'09:50':i===7?'15:50':i===13?'23:00':
  i===10?'07:00':i===11?'12:00':i===12?'17:30':clock[i]
}
function label821(i){
 return ['清晨','第1限','午间','第3限','第5限','晚上','第2限','第4限','第6限','第7限','早饭','午饭','晚饭','睡觉'][i]||'时段'
}
function range821(i){
 return time821(i)+({1:'-09:40',6:'-11:30',3:'-15:40',7:'-17:30',4:'-'+clock[5],10:'-08:00',11:'-13:00',12:'-18:30'}[i]||'')
}
function hasExtendedDay(x,d=x.date){
 if(d===x.date&&x.flow)return !!x.flow.extended821;
 return d!=='2026-09-01'
}
function dayPeriods821(d){return hasExtendedDay(s,d)?periods821:periods75}
function order821(d){return hasExtendedDay(s,d)?runOrder821:[0,1,2,3,4,5]}
function boardLabel821(d,i){return hasExtendedDay(s,d)?label821(i):slots[i]}
function visibleSlot821(d,i){return Number.isInteger(i)&&(i>=0&&i<6||hasExtendedDay(s,d)&&(i===6||i===7))}
function spanPlan821(x,raw,date){
 if(!Array.isArray(raw))raw=[];
 if(raw.length===3)raw=sixSlots(raw);
 if(!hasExtendedDay(x,date))return raw.slice(0,6);
 if(raw.length===8&&raw.every(p=>p&&p.id))return raw;
 const a=naturalSlots.map((id,i)=>raw[i]?.id?raw[i]:{id,autoFill:true});
 if(raw.length!==6)return a;
 // Move existing attendance choices (including leave and project text) with their course.
 for(const i of [1,3]){
  const p=a[i],course=p?.fixed?.id&&placedCourse78(x.campus?.current,p.fixed.id);
  if((course?.slot===6||course?.slot===7)&&a[course.slot]?.autoFill){
   a[course.slot]={...p,spare:empty75(course.slot)};
   a[i]=p.spare||{id:naturalSlots[i],autoFill:true}
  }
 }
 return a
}
function widen821(x){
 if(hasExtendedDay(x)&&x.plan?.length===6)x.plan=applyCampus(x,x.plan)
}
function summary821(d){
 const row=weekPlan(d);
 return order821(d).map(i=>esc(weekMeta(d,i,row[i]).name)).join(' · ')
}

const meals=[
 ['鸡蛋饼、豆浆','厚蛋烧三明治、热牛奶','酸奶、水果麦片','葱油花卷和红豆粥','煎蛋吐司、牛奶','小馄饨和茶叶蛋','鲜肉包、咸豆花'],
 ['番茄牛腩饭','鲜虾馄饨','糖醋里脊套餐','青菜鸡丝面','日式鸡排饭','酸汤米线','蜜汁叉烧饭','鱼香茄子盖饭'],
 ['蘑菇鸡肉面','土豆炖牛肉','清蒸鱼和蔬菜','鸡丝凉面','豉油鸡腿饭','番茄鸡蛋面','荷包蛋焖饭'],
 ['红烧肉配米饭','酱香排骨和玉米汤','芦笋煎三文鱼','奶油蘑菇意面','盐焗鸡与冬瓜汤','蜜汁叉烧配时蔬','香菇炖鸡','照烧鸡排饭']];
const projects={lamp:['柔光灯',580,'试拍的成片更稳定'],mic:['领夹麦',860,'直播时减少收音失误'],cameraKit:['微单相机',3960,'拍摄的视频更容易吸引观众'],studio:['独立工作室',12900,'提高商单报价，每月另付 900 元租金'],projector:['家用投影仪',1980,'在家放映电影，增加相处的新鲜感']};
const activityNames={study:'学习',enjoy:'休闲',career:'工作',friends:'朋友',fit:'运动',love:'恋爱'};

// Character names are plain text. Only game-authored lines get personalized.
const monthLength=[31,29,31,30,31,30,31,31,30,31,30,31];
function cleanName(value){
 if(typeof value!=='string')return '';
 const name=value.normalize('NFC').trim().replace(/ +/g,' ');
 return Array.from(name).length<=8&&/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ·・-]*$/u.test(name)?name:''
}
function validBirthday(d){
 return typeof d==='string'&&/^\d{2}-\d{2}$/.test(d)&&+d.slice(3)>0&&+d.slice(3)<=monthLength[+d.slice(0,2)-1]
}
function heroBirthday(x){return validBirthday(x?.identity?.birthday)?x.identity.birthday:'06-16'}
function heroName(x){return cleanName(x?.identity?.name)||'夏知晴'}
function heroNick(x){
 const n=heroName(x);
 return /^\p{Script=Han}{3}$/u.test(n)?Array.from(n).slice(1).join(''):n
}
function heroLine(x,t){
 return t.replace(/夏知晴|知晴|小夏/g,v=>v==='夏知晴'?heroName(x):v==='小夏'&&/^\p{Script=Han}{2,3}$/u.test(heroName(x))?'小'+Array.from(heroName(x))[0]:heroNick(x))
}

;
// Daily decisions and previews share one simulation. Nothing here reads the DOM or draws RNG.
const statLabels={major:'新闻',...skills,study:'智力',sport:'运动',discipline:'自律',looks:'颜值',aura:'气质',fame:'人气',...people,
 trust:'信任',bond:'默契',spark:'心动',fans:'粉丝',mood:'心情',greed:'贪食',lazy:'懒惰',appetite:'食量',
 stress:'压力',cash:'余额',full:'饱腹',weight:'体重',communication:'交流',writing:'文笔',planning:'策划',video:'视频制作',knowledge:'学识',expression:'表达'};
const statKeys=Object.keys(statLabels);
const precise=n=>Math.round(n*100)/100;
const stressTone=n=>n>=85?'overload':n>=60?'strained':n>=30?'steady':'calm';
const stressLabel=n=>['轻松','平稳','忙碌','疲惫','过载','崩溃'][stressBand({stress:n})];
const majorTitle=n=>n>=85?'主笔':n>=60?'特约作者':n>=30?'独立采编':'见习生';
function talkPractice19(mode,outcome){
 return (mode==='call'?[.18,.14,.10]:[.28,.23,.17])[outcome]??.14
}
const outingTalk19=.20;
function ensureCommunication19(x){
 if(Object.hasOwn(x,'communication'))return;
 // Only finished conversations have a reliable record in old diaries.
 // Group their practice by calendar month. Never rewrite archived reports.
 const month=x.date.slice(0,7),practice=new Map();
 for(const log of [...(x.logs||[]),x.flow?.log]){
  if(!log)continue;
  const key=(log.date||x.date).slice(0,7);
  let n=(log.cityTalk?.length||0)*outingTalk19;
  for(const rec of [log.night76,log.late76]){
   if(rec?.mode78&&(!rec.talk906||rec.talk906.done))n+=talkPractice19(rec.mode78,rec.outcome78)
  }
  if(n>0)practice.set(key,(practice.get(key)||0)+n)
 }
 x.communication=x.id==='june'?65:55;
 for(const [key,n] of practice){
  if(key<month)x.communication=forecast79({communication:x.communication,month:{traitWork:{communication:n}}},'communication');
  if(key===month)accrueTrait(x,'communication',n)
 }
 for(const snap of [x.month?.start,x.weekStart,x.flow?.log?.before])if(snap)snap.communication=x.communication
}
function ensureTraining(s){
 ensureCommunication19(s);
 // Old saves have no pressure history. Start from a calm baseline and credit completed classes.
 if(!Number.isFinite(s.stress))s.stress=s.id==='june'?35:12;
 if(!Number.isFinite(s.major)){
  const classDays=(s.logs||[]).reduce((n,l)=>n+(l.keys||[]).filter(k=>k==='class').length,0);
  s.major=precise(Math.min(85,(s.id==='june'?64:12)+classDays*.3))
 }
 s.stress=clamp(s.stress);s.major=clamp(s.major)
}
// UI odds and simulation resolve against the same read-only inputs.
const {fullnessLevel,isFull,satiety,snackFullness,stressBand,moodBand}=VitalRules;
const oddsSettings=Balance.outcome;
const gradeLabels=oddsSettings.labels;
const dailyIDs9=['homework9','class','rest','coffee9','workout'];
const isStudy9=k=>['study','career'].includes(acts[k]?.[4]);
function statusBefore(x){return {full:precise(x.full),mood:precise(x.mood),stress:precise(x.stress)}}
function outcomeChance(x,k){
 let base=oddsSettings.base;
 if(k==='rest')base=oddsSettings.rest;
 else if(k==='martShift')base=oddsSettings.base+clamp((x.communication??60)-60,0,40)*oddsSettings.perCommunication;
 else if(k==='coffee9')base=oddsSettings.coffee;
 else if(k==='workout')base=oddsSettings.workout+(x.sport??50)*oddsSettings.perSport;
 else if(k==='class'||k==='homework9')base=oddsSettings.class+(x.study??60)*oddsSettings.perStudy+(x.major??10)*oddsSettings.perMajor;
 else if(['model','live','business','brand','shoot','edit'].includes(k)){
  const history=runKeys821(x.projectedKeys||x.flow?.log?.keys);
  base=performanceChance({...x,mood:60,stress:30},k,history)*100
 }
 return VitalRules.success(x,base,k==='rest')
}
function resolveGrade(x,k){
 const pass=outcomeChance(x,k),r=random(x)*100;
 const outstanding=clamp((pass-35)*.33,1,22);
 const miss=100-pass,ordinary=miss*clamp(.40+pass*.005,.38,.84);
 if(r<outstanding)return 4;
 if(r<pass)return 3;
 if(r<pass+ordinary)return 2;
 return r>=100-(miss-ordinary)*clamp(.42-pass*.003,.12,.4)?0:1
}
function applyGrade(x,raw,k){
 const v={...raw},g=x._grade9,graded=Number.isInteger(g);
 if(v.stress>0){
  // No double penalty from the old practice multiplier. Losses cost a little extra effort.
  const mult=oddsSettings.moodCost[moodBand(x)];
  v.stress=precise(v.stress*mult*(graded?oddsSettings.stressCost[g]:1))
 }else if(v.stress<0&&graded){
  v.stress=precise(v.stress*(k==='rest'?oddsSettings.restRelief[g]:oddsSettings.otherRelief[g]))
 }
 if(graded)for(const a of Object.keys(v)){
  if(typeof v[a]!=='number'||v[a]<=0||['full','stress','cash','energy','lazy','greed','appetite'].includes(a))continue;
  v[a]=Math.max(.01,precise(v[a]*oddsSettings.gains[g]))
 }
 if(v.cash>0&&graded)v.cash=Math.round(v.cash*oddsSettings.cash[g]);
 return v
}
const [,hungryUntil,comfortableFrom,,overfullFrom]=Balance.satiety.thresholds;
function digestPeriod(s,extended,i,k){
 s.full=VitalRules.digest(s,extended,i,isStudy9(k),baseCalories(s))
}
function discomfort827(s,log,...samples){
 const worst=samples.map(satiety).sort((a,b)=>b.impact-a.impact)[0];
 if(!worst?.impact)return;
 if(worst.full>=overfullFrom)log.overfull827=true;
 const cost=Math.min(Math.max(0,Balance.satiety.maxDiscomfort-(log.discomfort827||0)),worst.impact>=Balance.satiety.severeImpact?2:1);
 if(cost>0){log.discomfort827=(log.discomfort827||0)+cost;fx(s,{mood:-cost,stress:cost*Balance.satiety.stressPerPoint})}
}
function fullnessHelp827(x){
 const a=satiety(x);
 return '<small class="satHint827'+(a.impact?' alert827':'')+'">饱腹 '+a.label+'，'+(a.full<hungryUntil?'先吃点东西再忙吧。':a.full>=overfullFrom?'等消化一会儿再吃吧。':a.full<comfortableFrom?'下个时段留意加餐。':'这会儿做事很合适。')+'</small>'
}
function refreshMorning(x,log){
 const early=['idle75','night75Early'].includes(log.keys[5]);
 const metGoal=x.goal!=='neutral'&&log.keys.some(k=>acts[k]?.[4]===x.goal);
 x.mood=VitalRules.morning(log.after.mood,x.stress,log.late75,early,metGoal)
}
function coffeeMenu9(x){
 const menu=[['燕麦拿铁',12,9],['拿铁和曲奇',21,17],['奶油摩卡和蛋糕',32,25]];
 const r=random(x),desire=clamp((x.greed-5)/105+(45-x.full)*.004,.03,.96);
 let n=r<desire*desire*.72?2:r<desire?1:0;
 if(x.full>75)n=0;else if(x.full>62)n=Math.min(1,n);
 while(n>0&&menu[n][1]>x.cash)n--;
 return menu[n]
}
function drink9(s,values,log){
 const [drink,price,fill]=coffeeMenu9(s);
 values.cash=-price;
 values.full=snackFullness(s,fill);
 values.mood=precise((values.mood||0)*comfortBonus827(s,values.full));
 values.stress=precise(values.stress*(.6+.4*comfortBonus827(s,values.full)));
 s.month.meal+=price;s.month.extra++;log.snacks.push(drink);
 log.actions[log.actions.length-1]+=' · '+drink;
 log.notes.push('咖啡店 · '+drink+'，'+yuan(price)+'，'+snackCalories(drink)+' 千卡。')
}
// Only a critical miss can displace a voluntary day plan. Never replace a story,
// an appointment, a recovery activity or a second slot on the same day.
function startProject9(x,log,i,p,forced,late=false){
 if(forced||p.id==='checkin'||['sunrise','pause','idle75','dusk'].includes(p.id)&&!p.fixed)return null;
 const lesson=p.fixed&&!['skip','leave'].includes(p.mode);
 const key=lesson?(p.fixed.kind==='club'?'club':'class'):p.id;
 if(!acts[key]||key==='idle75'||key==='sunrise'||key==='pause')return null;
 if(!lesson&&((acts[key][2]>0&&x.cash<acts[key][2])||(isFull(x)&&eating827.has(key))||key==='daySnack'&&leisureBite(x)<0))return null;
 const grade=resolveGrade(x,key),res={grade,label:gradeLabels[grade],before:statusBefore(x)};
 const canChange=grade===0&&!late&&!log.detour9&&!off75(x.date)&&periods821.includes(i)&&
  !p.trip&&!p.meet&&!p.repeatStory&&p.id!=='consult'&&(lesson||isStudy9(key)||key==='workout');
 const hungry=fullnessLevel(x)<Balance.satiety.thresholds[0],
        down=x.mood<oddsSettings.moodThresholds[0],spent=x.stress>=oddsSettings.stressThresholds.at(-1);
 if(canChange&&(hungry||down||spent)){
  const risk=clamp(.46+((x.lazy??40)-40)*.004+((x.discipline??60)-60)*-.005+(hungry?x.greed*.003:0),.2,.90);
  if(random(x)<risk){
   const bite=hungry&&leisureBite(x)>=0;
   res.replaced=scPlanName(p);res.alt=bite?'daySnack':'rest';
   res.reaction=bite?'饿得连字都看不清了。先把包里那份零食吃了吧。':hungry?'饿得没法专心，包里也空了。我回宿舍躺一会儿，等开饭。':spent?'走到楼下又折回来了。我想拉上床帘，先睡一会儿。':'今天实在提不起劲。我回宿舍抱着枕头躺了一会儿。';
   log.detour9=i
  }
 }
 x._grade9=res.alt?2:grade;
 return res
}
const lines9={
 martShift:['找错了零钱，重新清点时，后面已经排起了长队。','忘了给便当配筷子。幸好还来得及追到门口。','交班前核对了一遍收银单，刚好对上。','赶车的客人说要快一点，我抢在车来前把便当热好了。','常来的阿姨又买了两份饭团。她说，就喜欢来我这儿排队。'],
 course:['交上去才发现，我把题目看反了。下节课得问问老师。','我还在抄上一行，老师已经翻页了。先把没懂的地方圈起来。','笔记记全了，课后的例题还得自己再做一遍。','刚才举手的时候有点紧张，还好把想法讲清楚了。','老师把我的例子留在了黑板上。下课了我还想多看一眼。'],
 elective:['小组展示轮到我，脑子居然一片空白。','刚才示范得太快，第二步我就跟丢了。','跟着做完了一遍。下次想换个做法。','同桌问我怎么做的，我居然能讲明白了。','本来只是来试试，做出来的东西连自己都舍不得收起来。'],
 homework9:['截止时间看对了，题目却审错了。划掉这段重新写吧。','这份采访稿改得有点乱，好在我知道下次从哪儿接着写。','提纲理顺了，我在最后一行标了下次要查的资料。','把两段引语换个顺序，整篇稿子终于读得通了。','我删掉半页铺垫，开头一下就有了劲。忍不住又读了一遍。'],
 class:['翻了好几页，一个字也没记住。我把书签夹回原处。','同一段读了三遍，还是卡在那句话上。','今天读到这里。下次从折角那页开始吧。','把笔记合上，我还能复述出刚才那几个要点。','书里那个例子刚好解开了上次的疑问。闭馆铃响得也太快了。'],
 rest:['刚合眼，走廊就响起了电钻声。闭着眼躺一会儿也好。','做了个赶不上课的梦。醒来摸到手机才松了口气。','闹钟响了，我在被子里又赖了半分钟。','拉开床帘的时候，连肩膀都松下来了。','没等闹钟响我就醒了，窗外还有阳光。今天这觉睡得真值。'],
 coffee9:['第一口太烫，袖口又蹭上了咖啡。今天有点狼狈。','店里有点吵，坐了一会儿我就想回去了。','靠窗的位置刚空出来。我慢慢喝完，收好杯垫。','耳机里的歌放完一整首，脑子里安静多了。','店员在杯套上画了只打盹的小猫。我想把它夹进手帐里。'],
 workout:['刚跑没多久就岔气了。后半圈我慢慢走了回来。','今天脚步有点沉，跑跑走走才绕完操场。','跑完计划里的圈数，我扶着栏杆缓了会儿。','后半程呼吸顺了，连风吹过来都特别舒服。','最后一圈还能追上前面的同学。原来我真能跑这么远了。'],
 job:['今天出了差错。我记下了最容易弄错的那一步。','有一处得返工。下次交出去之前多核对一次。','按要求做完了，收拾好东西准备回去。','刚才那个麻烦我自己解决了，挺有成就感。','比上次做得又快又顺，真想给自己放个小假。'],
 other:['有点搞砸了。先停下来，缓一缓吧。','没想象中那么顺，下次换个办法。','嗯，和我想的差不多。','这次还挺顺利的，我松了口气。','居然这么顺！我要把今天记下来。']
};
// Alternate short replies keep consecutive sessions distinct without extra simulation RNG.
const moreLines9={
 martShift:['把新到的酸奶排到了最前面，整层都得重摆。','价签贴反了，幸好交班前又看了一眼。','最后一箱矿泉水也上架了，歇口气。','客人犹豫了好久。我把两种口味讲了一遍，她一下就选好了。','一位老伯来找昨天落下的钥匙。还好我记得他坐过哪张桌子！'],
 course:['笔记写了满满两页，我到最后才发现记串了。','我没跟上，课间找雨眠借一下笔记吧。','我给这一页贴了张便签，周末再翻翻。','这个例子听懂了，刚好能用在作业里。','刚才那道题全班只有两个人举手，还好我举了。'],
 elective:['准备半天，一上手却全乱了。还是从头来一遍吧。','做到中途才发现漏了第一步。','比起刚开始，至少知道该怎么下手了。','我试着换了个思路，旁边的同学也跟着试了试。','老师问我能不能留下来给下一组做示范。我点头点得好快。'],
 homework9:['采访对象的名字写错了，幸好提交前又看了一眼。','我把导语改回了第一版。得想想问题出在哪儿。','引语核过一遍了，还剩结尾要润色。','原来把这句放在最前面，读起来就舒服了。','最后那个标题突然冒了出来。对，就是它！'],
 class:['整页都是荧光笔的颜色，真要说重点却答不上来。','读着读着就走神了。明天换个离窗远点的位置吧。','合上书，给明天留了个小问题。','我试着画了一张图，这下几章的关系都清楚了。','以前跳过的那一页，今天居然一口气全看懂了！'],
 rest:['隔壁一直在搬椅子，闹钟一响我就把枕头扣到了头上。','翻了好几次身，刚要睡着闹钟就响了。','睡得不深，好歹闭了会儿眼。','被子晒过了，连醒来的时候都是暖和的。','刚醒那一秒还以为放假了。好久没睡得这么香了。'],
 coffee9:['杯盖没按紧，纸巾也救不回我的笔记了。','今天的咖啡偏苦，隔壁桌又一直在打电话。','发会儿呆也挺好，刚好喝完一杯。','坐在窗边听了几首歌，觉得又有力气回学校了。','今天这杯好喝到我想把店名发进宿舍群。'],
 workout:['鞋带松了两次，节奏全乱了。走一段缓缓吧。','这次跑得有点急，下一趟得慢点起步。','按自己的节奏跑完了。先去喝口水。','听着脚步声一圈圈跑，心里的事也慢慢放下了。','冲过最后那道白线才看表，居然比上次还快！'],
 review:['刚才抄的几行得明天重看了。','我连页码都记错了，今天先到这里吧。','标好明天要问的地方，收笔。','合上本子，刚才那几步还能想起来。','我好像真的把这部分弄懂了！'],
 stretch:['才做了半套，垫子就成了我的床。','做到一半就开始发呆了。','肩膀稍微松了一点。','呼吸慢下来，心也静下来了。','动作连起来了！以前我可坚持不到最后。'],
 snack:['今晚这一口好像多余了。','有点后悔，明天换个口味试试。','慢慢吃完，准备收拾桌子。','这口吃得很满足，可以安心休息了。','这会儿能吃到喜欢的东西，今天算是圆满了。'],
 chat:['话一出口我就后悔了，还是找个机会好好说吧。','怎么越说越别扭了……','说了几句，心里总算有个底。','原来她也这样想，早知道就说了。','一聊就停不下来，真想让今晚再长一点。']
};
function react9(x,log,i,k,g,late){
 const night=i===5?['chat','review','snack','stretch'][kind76(k)]:null;
 if(night)return moreLines9[night][g];
 const alt=moreLines9[k];
 if(alt&&((Math.floor(utc(x.date)/DAY)+runKeys821(log.keys).filter(id=>id===log.keys[i]).length+(late?1:0))%2))return alt[g];
 return (lines9[k]||lines9[acts[k]?.[4]==='career'?'job':'other'])[g]
}
function endProject9(x,log,i,p,k,result,late=false){
 delete x._grade9;
 if(!result||!k||k==='idle75')return null;
 const g=result.grade,lesson=p.fixed&&!['skip','leave'].includes(p.mode);
 const key=lesson&&p.fixed.kind!=='club'?(p.fixed.kind==='elective'?'elective':'course'):k;
 if(!result.replaced)result.reaction=react9(x,log,i,key,g,late);
 if((late?log.late76:log.night76)?.id==='empty'&&i===5)result.reaction='下次路过便利店，记得补点零食。';
 const mood=[-6,-3,0,2,4][g];
 const shiftMood=mood>0?mood*clamp((105-x.mood)/35,.12,1):mood;
 const before=result.before.mood;
 let after=x.mood+shiftMood;
 if(g<2)after=Math.min(after,before-(g===0?4:1));
 if(g>2)after=Math.max(after,before+(g===4?1:.5));
 fx(x,{mood:precise(after-x.mood)});
 if(k==='homework9'&&!result.replaced)recordHomework9(x,log,g);
 if(k==='workout'&&periods821.includes(i)){
  const kcal=Math.round((136+1.53*x.sport)*[.54,.76,.92,1,1.14][result.replaced?2:g]);
  (log.runKcal9??=[]).push(kcal)
 }
 (log.grades9??={})[late?8:i]=g;
 const rec=late?log.late76:i===5?log.night76:null;
 if(rec)rec.result9=result;
 return result
}

const eating827=new Set(['coffee9','daySnack','night75Snack','night75Porridge','go75Soup','go75Cake','go75Taster','go75Taste','dinner','cook','solo','cafe']);
function comfortBonus827(s,fill){
 const level=fullnessLevel({full:s.full+fill});
 return clamp((100-level)/15,0,1)
}
function manualFood827(s){
 // Food eaten after the last scheduled activity has no following frame.
 if(s.flow?.i===6&&fullnessLevel(s)>=overfullFrom)s.flow.log.bedtimeFood827=true
}

function effortFactor(){return 1}
// Advanced work needs more practice. Even the last points stay attainable.
function learningRate(s,key){
 if(key==='major')return 1-clamp((s.major-28)/72,0,.86);
 if(key==='study')return 1-clamp((s.study-65)*.027,0,.92);
 if(key in skills)return .82-clamp((s[key]-1)*.085,0,.70);
 if(key==='discipline')return .72-clamp((s.discipline-45)*.012,0,.64);
 if(['sport','aura','looks'].includes(key))
  return 1-clamp((s[key]-60)*.019,0,.78);
 return 1
}
// Scripted scenes used to give several weeks' practice in one click.
// Keep the character, currency, story and relationship effects intact.
function applyScenePractice(x,changes){
 const gains={...changes};
 if(gains.full>0)gains.full=snackFullness(x,gains.full);
 for(const k in gains){
  const n=gains[k];
  if(!(n>0))continue;
  if(k in skills)gains[k]=Math.max(.01,precise(n*.21*learningRate(x,k)));
  else if(k==='major')gains[k]=Math.max(.01,precise(n*.27*learningRate(x,k)));
  else if(['study','sport','discipline','aura','looks'].includes(k))
   gains[k]=Math.max(.01,precise(n*(k==='study'?.24:.33)))
 }
 return gains
}
function skillGain(s,k,n){
 return n>0&&(k in skills||['major','study','sport','aura','discipline','looks'].includes(k))?
  Math.max(.01,precise(n*effortFactor(s,k)*learningRate(s,k))):n
}
function changesSince(before,after){
 const changes=[];
 for(const key of statKeys){
  if(isSlow(key))continue;
  if(!Number.isFinite(after[key])||!Number.isFinite(before[key]))continue;
  const to=precise(after[key]),from=precise(before[key]),delta=precise(to-from);
  if(delta)changes.push({key,label:statLabels[key],from,to,delta})
 }
 const practice=progress79(after,before);
 if(practice)workLabels79.set(changes,practice);
 return changes
}
function deltaText({key,delta}){
 const amount=Math.abs(precise(delta));
 return (delta>0?'+':delta<0?'−':'')+(key==='cash'?yuan(amount):key==='fans'?num(amount):String(amount))+(key==='weight'?' kg':'')
}
// Store recent per-slot differences without repeating labels in hundreds of days of localStorage.
function recordSlot(log,i,changes){
 (log.changes??={})[i]=Object.fromEntries(changes.map(c=>[c.key,c.delta]))
}
const prerequisites={
 seminar:{major:30},retouch:{photo:1.5},tutor:{study:80,major:20},
 assist:{photo:2},column:{major:60,edit:3},business:{photo:3},swim:{sport:45}
};
// Legacy runs keep their existing permissions, bookings and contracts.
// Personal practice is always independent of permission to earn money.
const work813={
 proof:['新闻达到 18，或王老师好感达到 70',x=>x.major>=18||x.wang>=70],
 transcribe:['剪辑达到 2，或陈雨眠好感达到 40',x=>x.edit>=2||x.mian>=40],
 job:['开始找工作后即可排班',()=>true],
 tutor:['智力达到 80，新闻达到 20',x=>!activityLock(x,'tutor')],
 assist:['摄影达到 2，完成两次后期修图',x=>!activityLock(x,'assist')&&x.paths?.done.retouch>=2],
 column:['新闻达到 60，剪辑达到 3，完成三次校报采写',x=>!activityLock(x,'column')&&x.paths?.done.press>=3],
 business:['摄影达到 3，做过两次影棚助理',x=>!activityLock(x,'business')&&x.paths?.done.assist>=2],
 model:['苏雨桐好感达到 55，或上镜、穿搭任一达到 2，或收到试拍邀约',x=>x.su>=55||x.camera>=2||x.style>=2||x.flags.modelJob||x.mobile?.offers?.some(o=>phCampaigns[o.i]?.[3]==='model')],
 go75Collab:['到访甜品街五次，摄影达到 2',x=>x.trips75?.cake>=5&&x.photo>=2],
 brand:['与苏雨桐达成品牌联名',x=>x.flags.brand],
 channel:['与唐可可共同开通账号',x=>x.flags.channel],
 live:['开通账号并发布过作品',x=>x.flags.channel&&(x.flags.renew||x.month.posts>0||x.reports.some(r=>r.posts>0))]
};
function workLock813(x,k){
 if(k==='martShift')return x.flags?.martHired!==true?'先接受晴川便利店的兼职邀请':dow(x.date)%6===0?'便利店兼职只排周一至周五':'';
 if(!x.job813||!Object.hasOwn(work813,k))return '';
 if(!jobHunt813(x))return x.job813.choice==='wait'?'大一下学期开学后再决定是否找工作':'先决定找工作';
 if(k==='live'&&x.flags.renew&&x.date<='2027-06-07')return '6 月 7 日首播，次日起可自行排班';
 const [need,qualifies]=work813[k];
 return qualifies(x)?'':need
}
function workList813(x){
 return Object.entries(work813).filter(([id])=>id!=='go75Collab').map(([id,[need]])=>({
  id,name:id==='channel'?'短视频分成与邀约':acts[id][0],
  need:id==='live'&&x.flags.renew&&x.date<='2027-06-07'?'6 月 7 日首播，次日起可自行排班':need,
  ready:!workLock813(x,id)
 }))
}
function activityGroup813(x,id){
 return x.job813&&['train','shoot','edit','meeting','night75Cut'].includes(id)&&
   (id==='train'||id==='night75Cut'||!canEarn813(x))?'study':acts[id]?.[4]
}
function canEarn813(x){return !!x.flags.channel&&!workLock813(x,'channel')}
function payablePosts813(x){return x.job813?(x.month.paidPosts813||0):x.month.posts}

function activityLock(s,k){
 if(!prerequisites[k])return '';
 const value=key=>precise(key==='study'?dressedStat(s,key):s[key]);
 const missing=Object.entries(prerequisites[k]).filter(([key,min])=>value(key)<min);
 return missing.length?'需要'+missing.map(([key,min])=>statLabels[key]+' '+min+'（当前 '+value(key)+'）').join('、'):''
}
const extraHours={press:[1,3,4],seminar:[1,3],improv:[1,3,4,5],retouch:[1,2,3,4,5],tutor:[1,3,4,5],
 assist:[1,3],column:[1,3,5],practice:[0,1,2,3,4,5],thrift:[1,3,4],danceFit:[0,1,3,4,5],
 swim:[0,1,3,4],quiet:[0,1,2,3,4,5],garden:[0,1,2,3,4],volunteer:[1,3,4],bake:[1,3,4,5],letter:[0,1,2,3,4,5]};
function paidShift(s,k){
 if(workLock813(s,k))return 0;
 const rate={proof:()=>22+dressedStat(s,'study')*.18+s.major*.12,transcribe:()=>24+s.edit*2+s.live,
 job:()=>95+2*s.biz,martShift:()=>80,tutor:()=>86+dressedStat(s,'study')*.46+s.major*.63,assist:()=>96+s.photo*7+s.style*2,
 column:()=>118+s.major*1.1+s.edit*10}[k];
 if(!rate)return 0;
 return Math.round(rate()*(s.stress>=85?.85:1))
}
function performanceChance(s,k,prior){
 const lamp=k==='model'&&s.equipment.lamp?.085:0;
 const skill={model:s.model*2.6+s.makeup+s.style,live:s.live*2+s.camera,
 business:s.photo*1.8+s.biz*2,brand:s.style*2+s.biz*2,shoot:s.photo+s.taste,edit:s.edit*2}[k]||0;
 const boost=k==='model'&&prior.includes('practice')?.14:0;
 // Base ability matters even when the worn bonus brings the displayed total to 100.
 const key=k==='model'?'looks':k==='brand'||k==='business'?'aura':null;
 const presentation=key?(s[key]-75)*.0015+(dressedStat(s,key)-75)*.001:0;
 const tired=s.stress>=85?.26:s.stress>=60?.13:0;
 const raw=.39+(s.discipline+s.mood)/600+skill*.008+boost+lamp+presentation-tired;
 // Equipment and extensive practice help but never remove the last risk.
 return raw<=.85?clamp(raw,.17,.85):.85+.12*Math.tanh((raw-.85)/.12)
}
function leisureBite(s,previous=[]){
 const count=keys=>keys.filter(k=>k==='daySnack').length;
 let skip=Math.max(0,count(previous)-count(s.flow?.log?.keys||[]));
 // Leave mineral water, face masks and emergency noodles out of the snack pool.
 for(const j of [1,2,4,5,6,7,8,10,11]){
  const n=s.stock[j]||0;
  if(n>skip)return j;
  skip-=n
 }
 return -1
}
function freeEffects(s,k,i,previous){
 const bite=k==='daySnack'?leisureBite(s,s.projectedKeys?previous:[]):-1;
 if(k==='daySnack'&&bite<0)return {values:{},notes:[],unavailable:'零食不够了，去「手机 › 购物」补货吧。'}
 if(k==='idle75')return {values:idleRest77(s),notes:[]};
 const [,,cost,,axis,stress,base]=acts[k];
 const values={...base,stress},notes=[];
 if(k==='daySnack'){
  values.full=pantry80[bite];
  notes.push('背包 · '+items[bite]+' × 1，摄入 '+snackCalories(items[bite])+' 千卡。')
 }
 if(values.full>0)values.full=snackFullness(s,values.full);
 if(k==='daySnack'||k==='night75Porridge'||k==='night75Snack'){
  const relief=comfortBonus827(s,values.full||0);
  if(values.mood>0)values.mood=Math.round(values.mood*relief);
  if(values.stress<0)values.stress=Math.round(values.stress*relief)
 }
 const times=previous.filter(key=>key===k).length,short=i===0||i===2;
 const add=(key,n)=>values[key]=(values[key]||0)+n;
 const practice19={walk:.08,cafe:.1,dinner:.12,talk:.17,friends:.14,family:.1,volunteer:.16,
  date:.1,club:.15,job:.12,tutor:.17,meeting:.16,business:.12,live:.1,press:.12}[k];
 if(practice19)add('communication',practice19);
 const income=paidShift(s,k);
 if(income||cost)values.cash=income-cost;
 if(!['sunrise','pause','dusk'].includes(k))add('mood',inclinationBonus(s,axis));
 if(k==='partner'&&s.equipment.projector)add('spark',.72);
 if(k==='spa'&&s.stock[3])add('looks',.32);
 if(k==='travel'&&s.flags.dating)add('spark',1);
 if(k==='review'&&previous.includes('class')&&!times){
  add('major',.14);add('study',.18);notes.push('课后复盘 · 课堂上的难点终于串起来了。')
 }
 if(['edit','retouch'].includes(k)&&!times&&previous.some(v=>v==='photo'||v==='shoot')){
  add('edit',.09);add('photo',.05);notes.push('趁热剪片 · 刚拍下的画面还能想起现场的声音。')
 }
 if(k==='model'&&previous.includes('practice'))notes.push('试妆准备 · 带着调好的妆容进棚，拍摄更顺利。');
 if(['bake','solo','cafe','cook','shoot'].includes(k)&&s.greed>=65)add('taste',.05);
 if(k==='home'&&s.lazy>=60)add('stress',-2);
 if(k==='workout'||k==='swim'||k==='danceFit')add('stress',-Math.floor(s.sport/45));
 if(k==='quiet'&&s.stress>=60)add('mood',2);
 if(k==='seminar'&&s.major>=85)add('live',.05);
 // Short windows work well for recuperation. Full practice and intensive work need time.
 if(k==='sunrise'&&!off75(s.date)){
  const d=s.date.slice(5),exam=d>='01-05'&&d<='01-14'||d>='06-14'&&d<='06-23';
  values.stress=exam?2:0;
  if(exam)notes.push('期末临近，整理复习材料。')
 }
 if(k==='stretch'&&i===5)values.sport*=clamp((88-s.sport)/20,.12,1);
 const work=values.stress>0&&k!=='sunrise';
 if(short&&work){
  values.stress=Math.ceil(values.stress*.75)
 }
 if(work&&previous.length&&acts[previous.at(-1)]?.[5]>=5)add('stress',1);
 if(times&&work){
  add('stress',Math.min(times,4));
  notes.push('重复练习 · 今天已经做过这件事，继续投入会更累。')
 }
 for(const [key,val] of Object.entries(values)){
  if(typeof val!=='number')continue;
  let v=val;
  if(v>0&&!['cash','stress','full'].includes(key)){
   if(short&&work)v*=.72;
   if(times)v*=(times===1?.63:.35);
   v=skillGain(s,key,v)
  }
  if(!work&&key==='stress'&&v<0&&s.stress<20)v=Math.round(v*.75);
  if(times&&!work&&key==='stress'&&v<0)v=Math.round(v*(times===1?.7:.45));
  values[key]=precise(v)
 }
 if(values.cash>0&&times)values.cash=Math.round(values.cash*(times===1?.7:.5));
 return {values:applyGrade(s,values,k),notes}
}
function forcedEffects(s,i){
 return i===1?{major:precise(.25*effortFactor(s)),stress:10}:
  i===3?{stress:6,major:.1}:{stress:12,live:.13}
}
function planPreview(s,p,i){
 const k=p.id,mode=p.mode||'attend',fixed=p.fixed,normal=fixed&&!['skip','leave'].includes(mode);
 const forced=lockedStory(s,s.date,i);
 let values={},hint='',locked='';
 if(forced){values=forcedEffects(s,i);hint=forced}
 else{
  if(fixed){
   values=classEffects(s,fixed,mode);
   hint=(courseFor78(s.campus?.current,fixed.id)?.desc||'')+(mode==='late'?' · 迟到少听讲解':mode==='early'?' · 早退少做实操':'')
  }
  if(!normal&&acts[k]){
   const prior=runKeys821(s.projectedKeys||s.flow?.log?.keys,i);
   const quote=freeEffects(s,k,i,prior);
   for(const [key,n] of Object.entries(quote.values))if(typeof n==='number')values[key]=(values[key]||0)+n;
   hint=acts[k][7];
   locked=quote.unavailable||lockHint(s,k);
   if(!locked&&s.cash<acts[k][2]&&acts[k][2]>0)hint='当前余额不足，执行时会重新核对。';
   else if(quote.notes.length)hint=quote.notes[0];
   if(k==='model'||k==='business'||k==='brand'){
    const odds=outcomeChance(s,k)/100;
    hint='当前交付概率 '+precise(odds*100)+'% · '+hint
   }
  }
 }
 // Cap progress at the visible limit. Keep cash and stress as a planning
 // budget so a recovery slot can still be planned after a future class.
 const capped=[];
 for(const [key,n] of Object.entries(values)){
  if(!Number.isFinite(n)||!Number.isFinite(s[key])||['cash','stress','fans'].includes(key))continue;
  const max=Object.hasOwn(skills,key)?10:100;
  values[key]=precise(clamp(s[key]+n,0,max)-precise(s[key]));
  if(n>0&&!values[key]&&(key==='major'||key in skills))capped.push(statLabels[key])
 }
 if(capped.length)hint=capped.join('、')+'已满。'+hint;
 const effects=Object.entries(values).filter(([key,n])=>!isSlow(key)&&statLabels[key]&&Number.isFinite(n)&&precise(n)!==0).map(([key,n])=>({key,label:statLabels[key],delta:precise(n)}));
 const practice=practice79(values);
 if(practice){workLabels79.set(effects,practice);slotWork79.set(effects,values)}
 return {effects,hint,locked}
}
function idleRest77(){return {}}
function restNight(s,log){
 const digestion=20+(log.late75?4:0)+Math.max(0,s.full-58)*.40;
 return {full:-digestion,stress:log.late75?6:0}
}
// Ordinary values change in the slot. Long-term attributes collect evidence until month close.
const training79=['study','looks','aura','sport','communication','knowledge'];
const slowKeys=[...training79,'discipline','lazy','greed','appetite'];
const isSlow=k=>slowKeys.includes(k);
function accrueTrait(s,k,v){
 if(!Number.isFinite(v)||!v)return;
 const pending=s.month.traitWork??={};
 pending[k]=(pending[k]||0)+v
}
function forecast79(s,k){
 const from=precise(s[k]),raw=s.month?.traitWork?.[k],v=Number.isFinite(raw)?raw:0;
 if(!v)return from;
 if(training79.includes(k)){
  const cap={study:2.7,looks:2.5,aura:3,sport:3.4,communication:4.2,writing:3,planning:3,video:3,knowledge:3,expression:3.5}[k];
  // When practice is already strong, improvements become gradually smaller.
  // Apply this after the soft cap so a large story reward cannot skip the last stretch.
  const pace=v>0?clamp((100-from)/(k==='study'?26:24),.05,1):clamp(from/40,.1,1);
  return precise(clamp(from+cap*Math.tanh(v/cap)*pace))
 }
 const resistance=v>0?1-clamp((from-65)/46,0,.78):1-clamp((35-from)/46,0,.78);
 return precise(clamp(from+round(6*Math.tanh(v*resistance/6))))
}
function settleTraits(s){
 const traits={};
 for(const k of slowKeys){
  const from=precise(s[k]),to=forecast79(s,k);
  if(from!==to)s[k]=to;
  traits[k]={from,to,delta:precise(to-from)}
 }
 delete s.month.traitWork;
 return traits
}

// The time-slot snapshots live only for as long as the corresponding UI.
// Keep monthly practice separate from real stat deltas and archived saves.
const slotWork79=new WeakMap(),workLabels79=new WeakMap();
function beforeAction79(x){
 const stamp=sample(x);
 slotWork79.set(stamp,{...x.month?.traitWork});
 return stamp
}
function slotGain79(x,before,k){
 return (x.month?.traitWork?.[k]||0)-(slotWork79.get(before)?.[k]||0)
}
function practice79(values){
 return training79.filter(k=>Number.isFinite(values[k])&&Math.abs(values[k])>=.001)
  .map(k=>statLabels[k]+(values[k]>0?'↑':'↓')).join(' ')
}
function progress79(x,before){
 if(!x.month||!slotWork79.has(before))return '';
 return practice79(Object.fromEntries(training79.map(k=>[k,slotGain79(x,before,k)])))
}

// Each free window opens with two or three choices per category. The
// contextual extras keep short breaks and the roommate dinner time-specific.
const starterPool=['class','photo','rest','home','proof','transcribe','friends','talk','walk','stretch','club','journalLove'];
const firstSteps=[
 ['family','sunrise'],['family'],['family','pause'],['family'],['family','dusk'],['dinner']
].map((extras,i)=>[...starterPool,...extras,...([1,3,4].includes(i)?['daySnack']:[])]);
const introActs=new Set(firstSteps.flat());
// Give each opportunity a natural place in the day. First-day actions keep
// their regular slots. Old bookings can use their original hours as well.
const activityHours=[
 ['review','workout','quiet','practice','train','danceFit','letter','walk'],
 ['press','seminar','review','cafe','quiet','swim','practice','model','assist','job','tutor','column','travel','consult','volunteer','shoot','shop'],
 ['cafe','solo','shop','review','quiet','consult','date','retouch'],
 ['edit','home','meeting','quiet','press','shoot','retouch','model','job','business','brand','bake','improv','travel','assist','seminar','column','consult','review','talk'],
 ['workout','shop','danceFit','garden','date','cook','job','meeting','volunteer','thrift','quiet','tutor','shoot','train','live'],
 ['spa','talk','family','partner','edit','live','cook','letter','column','solo','train','quiet','review','improv']
];
const routes={
 retouch:['参加过校园摄影、摄影实践课或摄影社',(s,n)=>n('photo')||s.campus?.current?.records?.photo?.attend],
 assist:['完成两次后期修图',(s,n)=>n('retouch')>=2],
 business:['做过两次影棚助理',(s,n)=>n('assist')>=2],
 column:['完成三次校报采写',(s,n)=>n('press')>=3],
 review:['上过一次课或自习一次', (s,n)=>n('class')],
 cafe:['和室友聚餐或串门一次',(s,n)=>n('dinner','friends')],
 date:['在美食社认识予安',s=>s.flags.met],
 solo:['参加两次试吃或烹饪实践',(s,n)=>n('club','cook')>=2||precise(s.cook)>=.3],
 workout:['和若曦散步两次',(s,n)=>n('walk')>=2],
 quiet:['午休两天，或压力达到疲惫',(s,n)=>n('pause')>=2||s.stress>=60],
 shop:['在家追剧或探店两次',(s,n)=>n('home','cafe')>=2],
 spa:['追剧两次，或给家里打两次电话',(s,n)=>n('home')>=2||n('family')>=2],
 train:['参加两次课堂学习或自习',(s,n)=>n('class')>=2],
 press:['整理两次课堂笔记，或「新闻」达到 18',(s,n)=>n('review')>=2||s.major>=18],
 practice:['出门拍过两次照片',(s,n)=>n('photo')>=2],
 shoot:['摄影两次、摄影达到 1.5 或开通账号',(s,n)=>n('photo')>=2||precise(s.photo)>=1.5||s.flags.channel],
 edit:['拍一次美食视频、剪辑达到 1.5 或开通账号',(s,n)=>n('shoot')||precise(s.edit)>=1.5||s.flags.channel],
 job:['在校园度过三天，或余额低于 260 元',s=>s.paths.days>=3||s.cash<260],
 volunteer:['串门两次或跟雨眠聊过三次',(s,n)=>n('friends')>=2||n('talk')>=3],
 garden:['和若曦散步三次',(s,n)=>n('walk')>=3],
 bake:['下厨两次或厨艺达到 1',(s,n)=>n('solo','cook')>=2||precise(s.cook)>=1],
 letter:['认识予安，并一起散过步或好感达到 15',(s,n)=>s.flags.met&&(n('date')||precise(s.zhou)>=15)],
 cook:['认识予安，并一起散步两次或好感达到 20',(s,n)=>s.flags.met&&(n('date')>=2||precise(s.zhou)>=20)],
 partner:['与予安确定恋爱关系',s=>s.flags.dating],
 danceFit:['慢跑三次或参加舞蹈社活动',(s,n)=>n('workout')>=3||s.campus?.current?.records?.dance?.attend],
 swim:['慢跑或排练舞步累计五次',(s,n)=>n('workout','danceFit')>=5],
 thrift:['练习两次妆容或穿搭达到 2',(s,n)=>n('practice')>=2||precise(s.style)>=2],
 improv:['练习三次口播或「上镜」达到 2',(s,n)=>n('train')>=3||precise(s.camera)>=2],
 model:['练习三次妆容，或收到拍摄邀请',(s,n)=>n('practice')>=3||s.flags.modelJob||s.mobile?.offers?.some(o=>phCampaigns[o.i]?.[3]==='model')],
 travel:['校园摄影、探店或室友聚餐累计五次',(s,n)=>n('photo','cafe','dinner')>=5],
 meeting:['和可可开通账号',s=>s.flags.channel],
 live:['开通账号并发过一期作品',(s,n)=>s.flags.channel&&(s.month.posts>0||s.reports.some(r=>r.posts>0)||s.flags.renew)],
 brand:['和雨桐建立品牌合作',s=>s.flags.brand],
 consult:['收到六月的出勤提醒',s=>s.flags.warned]
};
const routeIds=[...new Set([...Object.keys(routes),...Object.keys(prerequisites)])];
function lockHint(s,k){
 if(k==='martShift')return workLock813(s,k);
 if(coreDay9.includes(k))return '';
 if(s.job813&&Object.hasOwn(work813,k))return workLock813(s,k);
 const p=s.paths;
 if(!p||p.open[k]||introActs.has(k))return '';
 const rule=routes[k],n=(...keys)=>keys.reduce((sum,key)=>sum+(p.done[key]||0),0);
 // The June scenario comes with an established portfolio and social circle.
 if(rule&&s.id!=='june'&&!rule[1](s,n))return rule[0];
 return activityLock(s,k)
}
function pathAllows(s,k,i){
 if(workLock813(s,k))return false;
 const p=s.paths;
 if(!p)return !activityLock(s,k);
 if(firstSteps[i]?.includes(k)||p.saved?.[i]?.includes(k))return true;
 if(!activityHours[i].includes(k))return false;
 if(p.open[k])return true;
 if(introActs.has(k))return false;
 if(!p.days&&s.id!=='june')return false;
 return !lockHint(s,k)
}
function countPractice(p,log){
 p.days++;
 for(const k of log.keys||[]){
  if(Object.hasOwn(acts,k))p.done[k]=(p.done[k]||0)+1
 }
}
function checkPaths(s,log){
 const p=s.paths,news=[];
 if(p.days>=3&&!p.open.home){
  p.open.home=true;
  if(log&&!p.done.home)news.push('home')
 }
 for(const k of introActs){
  if(!p.open[k]&&(p.days>=3&&p.done[k]>=2||k==='family'&&p.days>=1))p.open[k]=true
 }
 for(const k of routeIds){
  if(p.open[k]||lockHint(s,k))continue;
  // The calendar and story still control the times at which these are offered.
  if(k==='consult'&&(!s.flags.warned||s.flags.counseled||s.date>='2027-06-04'))continue;
  p.open[k]=true;
  if(log)news.push(k)
 }
 if(log){
  p.recent=news.filter(k=>!coreDay9.includes(k)&&periods821.some(i=>dayChoice75(s,k,i)));
  if(p.recent.length)log.notes.push('新日程 · '+p.recent.map(k=>acts[k][0]).join('、')+'。')
 }
}
function ensurePaths(s){
 if(s.paths?.v===1&&s.paths.open&&s.paths.done&&Array.isArray(s.paths.recent))return;
 const p=s.paths={v:1,days:0,open:{},done:{},recent:[]};
 if(s.id==='june')for(const k of introActs)p.open[k]=true;
 // A legacy save keeps real prior experience and pre-booked plans. Do not
 // replay rewards, fill the preference meter, or re-apply old trait changes.
 for(const log of s.logs||[])countPractice(p,log);
 const keep=(k,i)=>{
  if(!Object.hasOwn(acts,k))return;
  p.open[k]=true;
  if(i!=null&&!firstSteps[i]?.includes(k)&&!activityHours[i]?.includes(k)){
   const list=((p.saved??={})[i]??=[]);
   if(!list.includes(k))list.push(k)
  }
 };
 for(const k of Object.keys(p.done))keep(k);
 for(const k of Object.keys(s.habit||{}))if(s.habit[k]>0)keep(k);
 for(const row of [s.plan,s.routine,...Object.values(s.planned||{})]){
  if(!Array.isArray(row))continue;
  for(const [i,a] of row.entries()){
   if(!a||a.autoFill||row===s.plan&&s.noon&&!a.manual&&!a.meet&&!a.text)continue;
   if(!a.fixed||['leave','skip'].includes(a.mode))keep(a.id,i);
   if(a.spare)keep(a.spare.id,i)
  }
 }
 for(const c of s.flow?.offer?.choices||[])if(c.action)keep(c.action,c.target);
 if(p.days||s.id==='june')checkPaths(s)
}
function finishPaths(s,log){
 countPractice(s.paths,log);checkPaths(s,log)
}

;
// Decisions between daily actions. A choice stores its own promises for later scenes.
const events1 = [
{date:'2026-09-01',id:'firstTable',title:'四个人的第一张合照',where:'女生宿舍 306',body:'拖箱子的声音终于停了。唐可可把手机架在行李箱上，倒计时第三秒，箱子顺着地砖滑了出去。\n照片里四个人都在伸手捞手机。雨眠笑出了声，又小声问，「能别把我的脸发出去吗？」',choices:[
['只发进寝室群','你把群名改成「306 全员到齐」。雨眠第一个把照片设成了聊天背景。',{flags:['foursome','privatePic'],mian:6},null,'friends'],
['问过大家，只投四只手去新生相册','雨眠帮你挑出四只手都在的那一块。编辑回信问，这四个人究竟在抢什么？可可笑得直拍桌子。',{flags:['foursome','handsPic'],mian:2,ke:2,ruo:2},null,'friends'],
['把合照印成四张拍立得，各写下第一印象','你拿到的那张背后有三行字。若曦那行最短，「笑点很低」。',{flags:['foursome','paperPic'],ke:1,ruo:5},null,'friends']
]},
{date:'2026-09-02',id:'namePhoto',title:'第一份摄影作业',where:'新闻楼天台',body:'王老师要求交一张「有人在等你」的照片。楼下，美食社的周予安端着标了 07 号的焦糖布丁，正四处找人试吃。另一边，若曦已经在操场起跑线上蹲了两分钟。\n夕阳就剩最后十分钟。',choices:[
['叫一声「周予安」，抓拍他回头的瞬间','你帮他试吃了最后一份布丁，约好《听见名字》只交课堂。他按下定时快门，跑过来时没坐稳。你伸手扶他，两个人笑得低下了头。第二张就叫《慢了半步》。',{flags:['met','photoPair'],zhou:15,photo:.7,study:2,mood:4},null,'love'],
['拍下若曦等待发令的侧影','快门比发令枪早响半秒。若曦说，「这张像我，跑起来倒没这么紧张了。」',{flag:'startLine',ruo:9,photo:.8,study:3},null,'fit'],
['借布丁杯的反光拍等着试吃的同学','周予安举着杯子等你对好焦。你尝了一口，告诉他焦糖再熬一会儿就该苦了。加上微信，他发来一句「下回记得给手也署名」。',{flags:['met','puddingPic'],zhou:10,photo:.6,taste:.5,study:2},null,'study']
]},
{date:'2026-09-03',id:'breakfastNote',title:'七点四十的消息',where:'周家小馆',when:s=>s.flags.met,body:'周予安发来一张厚蛋烧三明治的照片。「我妈听说你昨天帮了美食社，非让我拿两个去学校。你在哪儿？」\n照片角落还露着一只标了 08 的布丁杯。',choices:[
['「我去店里找你，教我卷厚蛋烧吧」','店门一响，周妈妈先应了声「回来啦」。周予安握着你的手腕，教你把蛋皮卷起来。他说，那只门铃从他小学放学时就挂在那儿了。',{flag:'bellStory',zhou:10,bond:3,cook:.4},null,'love'],
['「要是我拍糊了，还能再做一份吗？」','他发来一张便签的照片。上面写着「09 号，预留给手抖的摄影师」。',{flag:'pudding09',zhou:8,spark:5,mood:3},null,'enjoy'],
['请他送到美食社，分给可可和一起值班的同学','可可喊你进值班群挑明天的菜单。附注那栏是她写的，「三明治好吃，社长叮嘱别把盘子也吃了」。',{zhou:3,ke:3},null,'friends']
]},
{date:'2026-09-05',id:'ferryDate',title:'末班渡轮还剩八分钟',where:'南川渡口',when:s=>s.flags.met&&!s.flags.dating,body:'江风把票吹到你脚边。周予安蹲下去捡，半天没起来。\n「我其实还有一句话没说。以后给你做早餐，能不能用男朋友的身份？」\n检票员敲了敲窗，「同学，先决定过不过江。」',choices:[
['牵住他，「那明天别忘了叫我起床」','他把两张票都塞进你手里，检票时又紧张得伸手掏口袋。靠岸前，你踮脚亲了亲他的脸颊。',{flags:['dating','ferry'],zhou:24,spark:12,bond:8,trust:6,mood:7},s=>s.zhou>=12,'love'],
['「先从周末一起吃早餐开始，好吗？」','他点头。周末的闹钟多了个名字，叫「先吃饭，别急着下结论」。',{flag:'slowDate',zhou:7,trust:4,mood:2},null,'enjoy'],
['说清只想做朋友，接过自己的船票','他靠在栏杆上安静了一会儿。下船时他向你挥手，「那社团见，摄影师。」',{flag:'justFriends',zhou:1},null,'friends']
]},
{date:'2026-09-15',id:'oldFinish',title:'没有跑完的那一圈',where:'田径场看台',body:'若曦的鞋底开了个口。她把脚往椅子底下缩了缩，说校队选拔改到了明天。旁边坐着的美食社学长周予安，从书包里摸出一小管鞋胶。',choices:[
['把起跑那张照片递给她','若曦翻到背面，看见你写的「今年，跑给自己」。她第一次和你提起上次因伤退赛的事。',{flag:'ruoPromise',ruo:13},s=>s.flags.startLine&&s.ruo>=17,'friends'],
['陪她借双鞋，按计划走完最后一圈','直到走过终点，她才说今天其实是她主动停下的。「总不能让一双鞋替我退赛两回。」',{flag:'ruoPromise',ruo:8,sport:2,discipline:1},null,'fit'],
['和周予安去器材室找备用跑鞋','翻到最后一个箱子，还真有合适的。若曦试着跑了两步，冲你们比了个大拇指。你和周予安一起填好借鞋登记表，约好明天一块儿来还。',{flag:'met',zhou:10,ruo:4},null,'love']
]},
{date:'2026-09-24',id:'channelStart',title:'可可与晴天',where:'校门口馄饨摊',body:'可可给你看她写在收据背面的十个店名。雨眠已经剪好一段十五秒的片头，桌面上连账号名都打好了。\n「我们三个试试？要是没人看，就当给自己留本菜单。」',choices:[
['一起开号，拍好第一条探店视频发出去','你对着镜头重说了三遍店名。第一个粉丝是馄饨摊老板。第二个也是，老板说刚才用的是他老婆的号。',{flag:'channel',fans:2,ke:8,mian:6,camera:.7,photo:.4},null,'career'],
['先做一本只给寝室看的手写菜单','老板在第一张纸上盖了个收款章。可可嫌它丑，还是小心吹干了红印泥。',{flag:'dormMenu',ke:6,mian:7,mood:5},null,'friends'],
['采访摊主，剪成有声故事投给校刊','你把老板收摊前最后一声吆喝剪进片尾。王老师听完，推荐你给校刊的街巷专栏供稿。',{flag:'campusPress',wang:6,study:3,edit:.7},null,'study']
]},
{date:'2026-10-06',id:'wetMarket',title:'关门前的菜市场',where:'南川老街',body:'最后一排灯熄灭前，卖藕的阿婆把散落的葱扎成小束，交给隔壁摊主。一个穿校服的女孩拉起卷帘门，喊了声「奶奶，回家！」\n你手上还剩一格胶片。',choices:[
['征得同意，等她们牵手时再按快门','胶片冲出来，画面里祖孙的手一大一小，葱叶还在晃。王老师建议你把老街拍完一整年。',{flag:'marketDoc',photo:.8,wang:5,study:2},s=>s.photo>=1,'study'],
['问问阿婆，今天的藕能不能煨汤','阿婆教你掰开藕节看丝，再把挑好的那一节递给你。你把她的方言口诀录了三遍。回去照着煨了一锅，果然粉糯得很。',{flag:'lotus',taste:.7,cook:.6},null,'enjoy'],
['把相机收好，和女孩一起推车上坡','阿婆把一株葱插进你车筐，和你约好，冬天来看这条街下第一场雪。',{flag:'streetSnow',mood:4,sport:1},null,'friends']
]},
{date:'2026-10-18',id:'secondChance',title:'小馆门口的长凳',where:'周家小馆',when:s=>s.flags.met&&!s.flags.dating&&!s.flags.justFriends,body:'小馆打烊了，周予安把长凳搬到门口。下过雨的路面亮得像河。他轻轻往边上挪了一点，留出一个人的空位。「上回没说完的话，现在还想听吗？」',choices:[
['把手放进他掌心，答应和他交往','「我想好了。」他笑着把长凳往屋檐下移了半尺，刚好让两个人都淋不到雨。',{flag:'dating',zhou:18,trust:10,bond:8,spark:10,mood:6},s=>s.zhou>=15||s.flags.slowDate,'love'],
['告诉他还没想好，先聊聊以后的打算','他想去外地厨房见习，怕家里人手不够。你第一次发现，原来他也有拿不定主意的时候。',{flag:'chefDream',zhou:7,trust:6},null,'enjoy'],
['告诉他只想做朋友，继续做社团搭档','周予安点点头。你们一起抬起长凳，把它放回了店里。',{flag:'justFriends',zhou:2},null,'friends']
]},
{date:'2026-10-31',id:'firstKey',title:'多配的一把钥匙',where:'晴川公寓 502',when:s=>s.flags.dating&&!s.flags.together,body:'周予安把钥匙放在餐桌上。「房租、水电、谁洗碗，还有各自想安静的时候怎么办，都可以先讲好。」\n冰箱上贴着他写的家务表。洗碗栏里，他给自己填了七个勾。',choices:[
['一起住，做饭的人不用洗碗','你划掉那七个勾，和他签好家务表。说好下个月起你每月分担 950 元房租。今晚你煎蛋，他洗锅。',{flag:'together',bond:10,zhou:6,trust:6,cook:.3},null,'love'],
['先留一把备用钥匙，继续住宿舍','你们约好每周日一起做晚饭。他把第二把钥匙扣到一只小布丁挂件上。',{flag:'sundayDinner',trust:4,spark:4},null,'enjoy'],
['暂时不搬，把周五留给室友','「那周五我去店里替班。」可可和雨眠一人报了一道菜，等你挑第三道。',{flag:'fridayTable',zhou:2,ke:6,mian:4},null,'friends']
]},
{date:'2026-11-07',id:'unusedShot',title:'剪掉的二十七秒',where:'新闻楼剪辑室',body:'可可把自助餐厅的试吃邀请转给你。店家想要满桌的甜品特写，雨眠最喜欢的却是一段服务员帮走失的小朋友搬来椅子等妈妈的镜头。\n「我没拍到脸。你想留哪一段？」',choices:[
['征得服务员同意，剪一期她的故事发到账号上','你们交了甜品特写，另录了服务员的讲述，没用孩子的画面。你和雨眠剪到片尾，留下了那句「我小时候也在这儿走丢过」。评论里好多人问后来找着妈妈没有。',{flags:['channel','serviceCut'],fans:3600,mian:8,ke:4,edit:.8},null,'career'],
['试吃后和店长谈好，把三人的甜品菜单发上账号','同一份布丁，可可写「脆」，你写「焦香」，雨眠写「收音灾难」。店长同意三个词都留。视频发出去，评论里排起了队点菜。',{flags:['channel','sweetMenu'],fans:2400,ke:8,taste:.6,biz:.4},null,'enjoy'],
['婉拒邀约，和雨眠教店员剪一份自留的片子','你们没发素材。你给店员演示怎么剪掉孩子的镜头，她自己留了一份，说想给家人看看上班的样子。',{edit:.6,study:2,mian:4},null,'study']
]},
{date:'2026-11-14',id:'laneEight',title:'第八道的空位',where:'南川大学田径场',body:'体测名单贴在操场外，最后一组少了个领跑员。若曦一边绕胶带一边说，「教练喊我去开会，能替我照看一下最后一组吗？」',choices:[
['带大家熟悉起跑节奏','跑完最后一圈，有人问你怎么知道她会想停。你拍了拍自己的膝盖，「因为我也想啊。」',{sport:4,ruo:7,discipline:2,stress:2},s=>s.sport>=65&&s.stress<75,'fit'],
['在终点帮大家记分段用时','有个女孩刚过线就哭了。你把两圈的成绩分开给她看，她才发现第二圈快了七秒。',{ruo:4,study:2},null,'study'],
['录下大家给若曦的加油声，剪到一起','若曦回来时，手机里十几个声音一起喊着她的名字。她把那段录音设成了起床铃。',{ruo:9,mood:3,edit:.4},null,'friends']
]},
{date:'2026-11-24',id:'firstDeal',title:'合同上的第三个名字',where:'传媒公司会议室',when:s=>!s.job813&&s.flags.channel&&!s.flags.signed,body:'12 月起签六个月，每周三条视频，团队每月保底 2 万。可可和你各拿 40%，雨眠负责剪辑，拿 20%。\n合同末页只留了两个签字位。雨眠把笔帽扣了回去。',choices:[
['请公司补上后期署名，三人一起签','雨眠仔细写完最后一笔。走出写字楼，你们第一次为了谁来保管合同吵了起来。',{flags:['signed','editorCredit'],mian:7,ke:6,biz:.6},null,'career'],
['谈妥期末提前交稿，跟雨眠确认分成再签','你们三人签了分成协议。公司答应给考试周留出复习时间，条件是提前交齐那周的三条片子。回去你就赶着做完了一套模拟卷。',{flags:['signed','examClause'],study:3,biz:.9,stress:2},s=>s.study>=75,'study'],
['先不签，把账号留在自己手里','你们把合同退了回去。周日晚上，可可发来一张三个人空着手逛街的照片。',{flag:'indie',mood:6,ke:3,mian:3},null,'enjoy']
]},
{date:'2026-12-11',id:'fridayChoice',title:'周五，只有一个晚上',where:'校刊编辑部',body:'校刊想拍一组「打烊后的厨房」，只能周五进去。可可发来一张空桌的照片，桌子四角摆好了筷子。\n「这个月就今晚四个人都在。给你留个位？」',choices:[
['答应校刊，跟到厨房最后一盏灯灭','可可回了个蔫巴巴的表情。你拍到厨师换下工服，蹲在门口给女儿绑鞋带。王老师看过样片，建议你把这张放在最后。',{flag:'afterHours',study:4,photo:.8,wang:5,ke:-3},null,'study'],
['回去坐下，让雨眠也放下相机','四碗面吃到最后，谁也没记起拍照。雨眠凭记忆把大家点的口味写在一张纸上。',{flags:['fridayTable','dormMenu'],mian:7,ke:6,ruo:5,mood:4},null,'friends'],
['谈好改拍周日早市，今晚去和室友吃面','你把阿婆的方言录音放给编辑听。他笑了，「行，你负责把那句翻成字幕。」可可发来一张空椅子的照片，「快来，面要坨了。」',{flag:'marketDoc',biz:.7,ke:4},s=>s.flags.lotus,'career']
]},
{date:'2026-12-24',id:'snowCard',title:'今年的第一场雪',where:'南川老街',body:'雪下得很薄，落在地上转眼就化。街角照相馆还没关门，老板把最后一张相纸夹在指间，「今晚想洗哪一张？」',choices:[
['洗那张笑弯了腰的《慢了半步》','照片背面，他悄悄写了一行小字。「计时器有十秒。我跑过去只用了三秒，剩下七秒都在看你。」',{flag:'timerPrint',zhou:7,spark:8,mood:4},s=>s.flags.photoPair&&s.flags.dating,'love'],
['趁雪还没化，拍张街景洗给卖藕阿婆','你贴着橱窗找到一处能看清雪花的暗背景。阿婆接过照片，把热腾腾的搪瓷杯朝你推了推。',{flag:'winterStreet',photo:.6,mood:5},s=>s.flags.streetSnow||s.flags.marketDoc,'study'],
['洗张寝室合照，和大家爱吃的菜名放一起','你在背面给每个人写了一道爱吃的菜。你第一次数清，四个人加在一起，竟然闭了三只眼睛。',{flag:'menuPhoto',ke:5,mian:4,ruo:3,mood:4},null,'friends'],
['洗一张雪地里的脚印，寄给明年的自己','信封投进校内慢递箱。你写下一个问题，「明年这个时候，会住在哪里？」',{flag:'slowLetter',mood:5},null,'enjoy']
]},
{date:'2027-01-06',id:'lastDesk',title:'图书馆最后一张桌子',where:'南川大学图书馆',body:'你和一个陌生女孩同时把书放了上去。她做的英语笔记比你整学期的教材都厚，封面贴着一张小纸条，「有谁会拍人像吗？」',choices:[
['一人一半桌子，拿摄影课换口语陪练','你教她看窗边的光，她教你怎么念出一句话重音。闭馆前，她终于拍出了一张自己喜欢的照片。',{flag:'languageBuddy',study:6,photo:.4},s=>s.photo>=2,'study'],
['去走廊站着背两页，给自己录音','第一遍只听见暖气管响。第三遍，你已经可以不翻书讲完这一章。',{study:4,discipline:2,stress:2},null,'study'],
['把位置让给她，回去睡一觉','醒来时，可可给你留了一份大纲。最后半页密密麻麻全是她画的烤串。',{mood:4,stress:-4,ke:2,lazy:2},null,'enjoy']
]},
{date:'2027-01-25',id:'ticketsHome',title:'你家还有一双拖鞋吗',where:'返乡列车',when:s=>s.flags.dating,body:'妈妈来电问，今年家里要不要多备一双拖鞋。旁边的周予安赶紧把耳机摘了下来，嘴里无声地比划了一句「我带了礼物」。',choices:[
['正式介绍男朋友，约好回家一起做晚饭','周予安练了一路的开场白，见面却叫了声「师傅」。爸爸愣了一下，笑着把围裙递给了他。',{flag:'metFamily',zhou:8,trust:7,bond:8},null,'love'],
['先让两家人视频打个招呼','双方妈妈聊了二十分钟菜价。你和周予安举着手机，谁也没插上话。',{flag:'familyCall',trust:5,mood:3},null,'friends'],
['商量各自过年，年后再见','你们换了两包家乡特产。他把一张写着「到站报平安」的便签塞进你外套口袋。',{spark:4},null,'enjoy']
]},
{date:'2027-02-06',id:'oldClass',title:'同学群里多出来的一张照片',where:'老家客厅',body:'高中同学群忽然热闹起来，苏雨桐发了一张毕业照。你注意到她的头像换成一把软尺。\n「我在做女装店。春节过后，缺个愿意跟我一起试衣服的人。」',choices:[
['和她视频，一起看版型和退货留言','她翻出十几条退货留言，有一句被描了三遍，「坐下来还合身吗？」你在纸上画了把椅子。',{flag:'chairIdea',su:15,style:.7,biz:.3},null,'career'],
['约她出来散步，先聊这半年过得怎样','逛到校门口，她终于承认店里的货全堆在自己卧室。床头那排纸箱被她叫作「客厅」。',{flag:'suBoxes',su:12},null,'friends'],
['回老街替她搭配衣服，拍张新头像','从前的文具店改成了裁缝铺。雨桐问店主借到一卷软尺，你负责替她拍新头像。',{su:9,photo:.6,style:.3},null,'enjoy']
]},
{date:'2027-02-20',id:'fourVoices',title:'空出来的那一轨',where:'寝室群视频通话',body:'雨眠把寒假拍的短片发进群。片尾四条音轨，最后一条空着。\n「你们总说我不肯出镜，所以，这次我想试着给自己配一句旁白。」她从没在这么多人面前念过自己写的东西。',choices:[
['关掉摄像头，陪她读一遍，再帮她剪好','你读错了三个字，雨眠笑得发抖，反而一口气念完了。你剪掉开头翻纸的声音，她说那一轨就用这一遍。',{flag:'voiceTake',mian:12,edit:.7},null,'friends'],
['征得大家同意，把私藏合照剪进寝室限定版片尾','她给当年的倒计时配了三声笑。文件名里多了一行「仅限 306 放映」，群里四个人依次点了确认。',{flag:'privateFilm',mian:10,ke:5,edit:.5},s=>s.flags.privatePic&&s.flags.foursome,'enjoy'],
['帮她约录音室，让她自己录','夜里她传来一段很轻的读白，背景音里有她小时候住过的那条街。你把耳机音量调高了一格。',{mian:6},null,'study']
]},
{date:'2027-03-05',id:'halfBook',title:'半年前的船票',where:'南川渡口',when:s=>s.flags.ferry&&s.flags.dating,body:'周予安把两张起皱的船票贴在一本空相册上。封面是他手写的《和你的第一个半年》。最后一页留了两处空白，左边写「我想要」，右边写「我害怕」。',choices:[
['把《慢了半步》贴上去，问他害怕什么','他说想去更远的厨房学手艺，又怕隔着两座城市，连你笑起来的样子都要等视频接通才看得到。',{flags:['chefDream','halfAlbum'],trust:9,spark:5,zhou:6},s=>s.flags.photoPair&&s.zhou>=35,'love'],
['写下「我想和你有个自己的厨房」','他画了两个并排的灶眼和一扇朝南的窗。你问右下角的小方框是什么。「给你留的零食车位。」',{flags:['kitchenWish','halfAlbum'],bond:7,zhou:4,mood:4},null,'enjoy'],
['各自写一封信，留给一周年再拆','你们背对背写了很久。回家的时候，谁也没有问起另一封信里写了什么。',{flags:['sealedLetters','halfAlbum'],spark:7,trust:3},null,'love']
]},
{date:'2027-03-19',id:'newShoes',title:'她想自己选一张',where:'女生宿舍 306',body:'若曦的运动品牌照片进了校园人气榜。摄影师替她选了张微笑的正面照，可她想用另一张，跑过终点，皱着眉，半只鞋掉了。\n「你觉得我可以要求换吗？」',choices:[
['把起跑照拼进对照图，陪她申请换图','若曦自己拨通了电话。「第一张我在等枪响，第二张我跑完了。可以一起用吗？」品牌征得你们同意，把两张照片和摄影署名一起挂上校园人气榜。',{flag:'runnerDiptych',ruo:14,photo:.6,fame:2},s=>s.flags.startLine&&s.ruo>=20,'friends'],
['陪她给摄影师写信，由她亲自发出','当天傍晚品牌回复了。若曦把手机朝你一晃，笑得比那张正面照里灿烂多了。',{ruo:8,biz:.4},null,'fit'],
['和她一起核对合同里的照片用途','原来两张都在备选里，横幅用一张，选手专访用另一张。她新学会了一个词，叫「使用范围」。',{ruo:5,biz:.7,study:2},null,'career']
]},
{date:'2027-03-29',id:'modelContract',when:jobHunt813,title:'一封寄错地址的试镜函',where:'宿舍楼快递站',body:'苏雨桐把试镜函和布样寄到了 306。四月起每月四次拍摄，月薪 6,000 元，非独家。她连椅子和卷尺都备好了。\n「要是你只愿意拍衣服，也直说。咱俩别因为做生意变得说话拐弯。」',choices:[
['接下模特工作，对着镜头试一遍脚本','你给每件衣服都加了一个动作，坐下系鞋带。试拍完，雨桐隔着监视器朝你竖起大拇指。',{flag:'modelJob',su:12,model:.8,camera:.5},s=>s.su>=55||s.camera>=2||s.style>=2,'career'],
['接一次付费静物拍摄，附上布光图','雨桐结清摄影费，把你画的图贴在窗边。第一张订单的买家留言说，「终于看得清布纹了。」',{flag:'lookbook',cash:480,su:7,photo:.8},null,'study'],
['介绍社团同学去试镜，自己保留周末','她发来一张新模特的样片。你们在电话里聊了十来分钟，最后话题绕回了高中时常吃的那家凉面。',{su:4,mood:4},null,'enjoy']
]},
{date:'2027-03-31',id:'southWindow',title:'有扇朝南的窗',where:'云溪花园 1206',when:s=>s.flags.dating&&!s.flags.newHome,body:'两室一厅，离学校十五分钟，房租平摊每人每月 1,800 元。周予安站在次卧门口，朝你比划一张书桌的宽度。\n房东说，钥匙今晚就能交。',choices:[
['先付押金 ¥1,800，另留一个月房租','房东收了押金，约好四月底再结首月房租。你们在门边画了一道铅笔线，量的却是新沙发能不能转过弯。最后它拆了四条腿才进门。',{flags:['together','newHome'],cash:-1800,bond:7,trust:4,mood:6},s=>s.cash>=3600,'love'],
['先不搬，留笔钱做各自想做的事','你递过去一张纸，周予安写了「进修」，你在旁边画了一台带长镜头的相机。',{flag:'chefDream',trust:5,discipline:2},null,'career'],
['暂时维持原样，周末再逛逛附近','下楼才发现巷子里有家放老电影的小店。你们在门口研究了半天排片表。',{spark:6,mood:3},null,'enjoy']
]},
{date:'2027-04-10',id:'chairTest',title:'坐下以后呢',where:'雨桐穿搭研究所',when:s=>s.flags.modelJob,body:'试衣间门外传来一声脆响。摄影师手里的收腰夹掉在了地上。\n苏雨桐看着监视器问，「要不要再拍一遍？刚才那张站着很好看，坐下来就看不清腰线了。」',choices:[
['把椅子搬到镜头中央，拍一组通勤试穿照','你先站着，再坐下伸手去拿杯子，把腰线的变化拍清楚。店铺首页放上了这组照片。有人认出你，留言问「下回能试试长风衣吗？」',{flag:'chairSeries',model:.8,su:7,style:.7,fame:2},s=>s.flags.chairIdea||s.style>=3,'career'],
['换两种版型，给每张照片标上衣长','你和摄影师蹲在地上核对了半天尺码。雨桐把这张表挂在了详情页最上面。',{model:.6,style:.7,su:5,discipline:1},null,'study'],
['保留自然走动的几张花絮','摄影师笑着交来一张你追着滚走的夹子跑的照片。雨桐把它印在店里的感谢卡上。',{model:.5,mood:5,su:4},null,'enjoy']
]},
{date:'2027-04-19',id:'noNarrator',title:'没有解说词的纪录片',where:'新闻楼放映室',body:'王老师手上还剩一个学生纪录片展映名额。要求只有一条，三分钟里不能出现解说词。你在剪辑台前坐下来，翻了翻过去八个月的素材。',choices:[
['补拍老街清晨的摊位，剪进展映短片','摊主拉开铁门的声音和放学铃接在一起，最后一帧是孩子伸出的手。散场后，王老师问能不能给街坊们再放一遍。',{flag:'docShown',wang:12,study:6,edit:1,photo:.5},s=>(s.flags.marketDoc||s.flags.lotus||s.flags.afterHours)&&s.photo>=2,'study'],
['录一段寝室四个人各自开门的声音','可可的钥匙会唱歌，若曦习惯用鞋尖顶门。雨眠的那一声最轻。片尾响起你拖着箱子进门的声音。',{flag:'doorFilm',mian:6,ke:4,ruo:5,edit:.7,study:3},null,'friends'],
['让出名额，留下来给下一位放映员帮忙','投影机过热熄了一回。你招呼后排同学举起手机，替放映员照亮插座。散场时王老师也来帮你们收线。',{wang:2,mood:3},null,'enjoy']
]},
{date:'2027-05-04',id:'thirdShare',title:'合同背面的七个夜晚',where:'校门口咖啡馆',when:s=>s.flags.signed&&!s.flags.fair,body:'雨眠打开工时表，七行记录停在凌晨三点。她说另一家公司已经递来实习邀请，六月前得回复。\n「我想参与策划。下份合同，我想拿三成。」可可放下杯子，等你开口。',choices:[
['支持她拿三成，你和可可各拿 35%','雨眠把实习邀请放进归档。她打开另一个文件夹，里面躺着十四个她一直没敢拿出来的选题。',{flag:'fair',mian:13,ke:3,biz:.8},null,'friends'],
['接受新比例，请她主持每周选题会','会议纪要发到群里，第一项是「晚上十一点后，工作群全体静音」。你和可可同时回了句「收到」。',{flags:['fair','quietHours'],mian:10,discipline:3,biz:.7},s=>s.mian>=50,'career'],
['保留原分成，跟雨眠学完剪辑再交接','雨眠接了实习。你跟着她重剪了一遍片头，可可在旁边算下个月请人剪片的费用。临走前她只说了句「你们俩别忘了备份」。',{flag:'mianLeaving',ke:-3,mian:-4,edit:.6},null,'enjoy']
]},
{date:'2027-05-08',id:'liveOffer',title:'每周再借两个晚上',where:'传媒公司会议室',when:s=>s.flags.signed&&!s.flags.renew,body:'新合同 6 月 1 日生效。团队月保底涨到 5 万元，原有每周三条视频照旧，另加两晚直播。可可翻到排班表，六月第一周已经用红笔圈了两天。',choices:[
['和可可对好排班，签下直播续约合同','你们把课表叠在一起，和公司敲定两个都没课的晚上。可可把签好的合同往包里一塞，「走，趁今晚还有空，吃宵夜去。」',{flag:'renew',biz:.7,ke:4},null,'career'],
['试着争取考试周预录，谈妥再签','你翻出旧合同里关于考试的附页。公司同意期末那周提前录，但六月首播日不能挪。',{flags:['renew','examReplay'],biz:1},s=>s.flags.examClause&&s.biz>=1,'study'],
['拒绝固定档期，六月起自己经营','可可迟疑了一会儿，在纸上写下「没有保底的第一个月」。你们决定先把这个月好好拍完。',{flag:'indie',mood:4,ke:-2},null,'enjoy']
]},
{date:'2027-05-17',id:'twoExtra',title:'衣架末尾的两张吊牌',where:'夏装摄影棚',when:s=>s.flags.modelJob&&jobHunt813(s),body:'雨桐拿着度假系列的样衣来找你。加拍两场，酬劳 2,400 元，时间刚好占掉这周仅剩的两个空下午。她已经联系了另一位模特，今晚得给对方回话。',choices:[
['接下两场，按实际尺码试穿','两场都拍到了天黑，复习计划也泡了汤。遮阳伞倒了三次，最后你索性撑在手里，成了主图。雨桐当晚结清了酬劳。',{flag:'summerShoot',cash:2400,stress:4,study:-3,model:.9,su:8},null,'career'],
['把档期让给新人，只帮忙选款','你给新人挑了一件有口袋的裙子。下班时她把两颗糖塞进那个口袋，跑回来分了你一颗。',{style:.6,su:4,mood:3},null,'friends'],
['留出两个下午，把落下的课程补上','你把课件按缺课日期排开，终于找到之前一直看不懂的那张图出自哪一讲。',{study:5,discipline:3},null,'study']
]},
{date:'2027-05-25',id:'friedRice',title:'最后一盘蛋炒饭',where:'周家小馆',when:s=>s.flags.channel,body:'那期《餐厅打烊以后》只差最后一个镜头。周予安端着蛋炒饭坐下，镜头外的你问，「今天累不累？」\n他很久才说了声「有点」。可可把光标停在这句话前面。',choices:[
['问过他，保留这句回答，剪好后公开发布','可可帮你把音乐淡出。视频上了热门，评论里几百个刚下夜班的人互道晚安。周予安说，「下次来拍，照旧就行。」',{flag:'lastPlate',fans:126000,ke:4,trust:6,edit:.6},s=>s.flags.met&&s.zhou>=25&&(s.flags.fair||s.edit>=3),'career'],
['剪掉谈话，只发锅铲声收尾的版本','关了机，你又问了一遍「今天累不累」。这一次他终于慢慢说完了。成片发出去，观众都在跟着锅铲声猜调料。',{flags:['quietMeal','met'],fans:12500,zhou:6,trust:8,mood:4},null,'love'],
['补拍打烊牌，配上门铃声发到账号上','风吹得门铃响了两次。观众说听见那声音，想起了小时候从学校回家的路。',{flag:'closingBell',fans:23000,photo:.5,edit:.4},null,'enjoy']
]},
{date:'2027-05-28',id:'thirdNotice',title:'第三次提醒',where:'班级通知群',when:s=>academicRisk80(s)||s.study<65||s.discipline<24,body:'辅导员发来了学分与考勤核对表。最迟 6 月 4 日下午两点半到办公室说明情况，逾期会影响英语成绩。手机屏幕暗了，映出你正皱着眉的脸。',choices:[
['请班长核对回执，补做一道漏交的题','清单里有一项已经交过。你找到回执，又把另一道漏交的题补好，收进了面谈用的资料袋。',{flags:['warned','receipts'],study:2,discipline:2},null,'study'],
['告诉室友，拜托她们提醒自己','寝室群的名字变成「六月四号前去办公室」。可可说，谁都不准改回来。',{flag:'warned',ke:4,mian:3,mood:2},null,'friends'],
['设置截止提醒，今晚先休息','日历上多了一小块红色。你把手机扣在桌上，终于听清窗外开始下雨了。',{flag:'warned',stress:-3,mood:2},null,'enjoy']
]}
];

;
// First-year side stories. Some leads only make sense after their earlier choices.
const extra = [
{date:'2026-10-01',id:'xPlatform',title:'末班车上有三十六个人',where:'南川南站',body:'国庆第一天，返乡的队伍拐了三个弯。学生会的许清妍揣着一叠地图，鞋跟卡在下水箅子里，还在冲远处喊「校车往左！」\n你把她拔了出来。她看了眼手表，「你愿意陪我把最后一班车送走吗？」',choices:[
['站到最前面举牌，和她轮班','最后上车的是个抱着猫包的女生。司机让你们也坐一程。许清妍脱下鞋，从袋子里翻出两根冰棍，递给你一根。',{flag:'xLastCoach',stress:3,mood:4},null,'friends'],
['把手绘地图改成语音指路，留给学生会','你从出站口实走一遍，删掉「往东走」，改成「朝烤红薯香的那一头走」。回程时，站口果然排起了买红薯的队。',{flag:'xVoiceMap',study:2,edit:.5,stress:2},null,'study'],
['帮她找双平底鞋，赶自己的车','许清妍穿着便利店的蓝拖鞋把你送到站口。后来新生群里流传着一句话，「找穿拖鞋的学姐，肯定能回学校。」',{mood:4,stress:-1},null,'enjoy']
]},
{date:'2026-10-11',id:'xPoll',title:'投票页面上，两个人挨得很近',where:'校园论坛',body:'新生人气投票里，你的照片和许清妍的挨在一起。评论区有人开始逐项比较你们的长相。\n许清妍发来第一条私信，「你知道这照片怎么换吗？我那张是闭着眼剥虾呢。」',choices:[
['约她一起去拍两张自己喜欢的','她穿来一双蓝拖鞋。你笑场了七次，最后留下两张都没看镜头的照片。投票帖底下吵架的人越来越少，问拖鞋链接的越来越多。',{flag:'xTwoPortraits',fame:5,camera:.7},s=>s.flags.xLastCoach,'career'],
['问版主要到换图入口，交给她自己挑','许清妍最终换成了一张在台上主持的近照。她发来一段试音，「下周校庆我第一次独自控场，别笑我嘴瓢。」',{flag:'xMicTest',aura:2},null,'friends'],
['帮她联系版主，也撤下自己的参选照','消息提醒渐渐安静了。晚上你再打开论坛，首页只剩一条求助，「谁把我的虾剥了？」发帖人是许清妍。',{flag:'xOptOut',fame:-4,mood:6},null,'enjoy']
]},
{date:'2026-10-25',id:'xCurtain',title:'幕布后面有人在数数',where:'校庆晚会后台',body:'离开场还有四十秒，主持人许清妍的耳返忽然没了声。她已经提着裙摆站上升降台，伸出三根手指。\n后台的人忙着找电池，只有你看着她。',choices:[
['照着试音稿，用手给她打拍子','她一直盯着你，第三拍准时开口。说到「请欣赏」时，她用手卡挡着脸，偷偷跟你比了个耶。',{flag:'xStageCue',aura:3,fame:4,live:.6},s=>s.flags.xMicTest&&s.aura>=65,'career'],
['从侧幕举起白板，写下前两句串词','清妍把第二句临时改了个包袱。台下笑得厉害，她下台第一件事是来找你借那块白板。',{flag:'xWhiteboard',edit:.5,study:2,mood:3},null,'study'],
['去找负责字幕的可可，把提词推到大屏','可可一急，把「主持人微笑」也投了出去。全场照做了。谢幕以后你俩靠在幕布边上，笑到保安来催。',{ke:7,mood:6},null,'friends']
]},
{date:'2026-11-03',id:'xReceipt',title:'一张二十年前的饭票',where:'二食堂旧公告栏',body:'翻修公告栏时，一张背面写了字的旧饭票从木框里掉了出来。\n「周三，靠窗第三桌。要是你来了，记得带伞。」\n落款只有一个「梅」。新闻课正缺一道能追下去的线索。',choices:[
['到校史室核对饭票的年份','档案员拿出食堂竣工那年的照片。靠窗明明只有两张桌子。你把这个问号记在采访本第一页。',{flag:'xArchive',study:3,wang:4,stress:2},null,'study'],
['坐到窗边，问老员工当年的事','打汤的阿姨听到「第三桌」就笑了。「你去找卖面条的老彭，他当年最怕下雨。」',{flag:'xNoodleLead',taste:.5,mood:2},null,'enjoy'],
['把原件交还食堂，给它留个失物招领位','第二天，票旁边多了一张手写纸条。「这回一定来。彭。」可可对着它琢磨了一整顿午饭。',{flag:'xTicketReply',ke:6,mood:4},null,'friends']
]},
{date:'2026-11-21',id:'xThirdTable',title:'第三张桌子原来在窗外',where:'食堂西门',body:'老彭把一张折叠桌支到窗外。二十年前，夜校的保洁员下课晚，食堂已经锁门，他就从窗口递面出来。梅姐那时上夜校，每周三替一桌人收饭票。\n「都以为是个爱情故事？」梅姐撑开伞，「快，面要凉了。」',choices:[
['把老照片和今天的桌子放在同一页','王老师只改了一处，把你写的「第三桌」圈出来，往旁边添了一个字，「人」。校刊把样报送到了清洁班。',{flag:'xThirdReport',study:4,wang:7,photo:.5,cash:160},s=>s.flags.xArchive&&s.study>=68&&s.photo>=1.5,'study'],
['请老彭教自己，面怎样放久了还不坨','他演示了三遍，梅姐在旁边拆台，「别信他，当年我们拿到的可全是面饼。」',{flag:'xNightNoodle',taste:.5,cook:.7,mood:4},null,'enjoy'],
['给今晚值班的人凑一张桌子','最先来的是夜班保安，接着是两名刚下课的助教。可可把写着「有人」的椅子翻了过来，背面是「请坐」。',{flag:'xExtraSeat',ke:5,stress:2},null,'friends']
]},
{date:'2026-12-02',id:'xSoloMic',title:'唐可可想单独做件事',where:'校园广播站',body:'可可报名了周末球赛的现场解说。她把报名表折成四折才掏出来。\n「他们都以为我只会说这家好吃、那家难吃。我也想知道，离开熟悉的搭档，我能不能讲满九十分钟。」',choices:[
['把训练赛当成正式比赛，陪她练一次','你假装裁判吹停了比赛。可可没词了，开始讲守门员系鞋带的习惯。录完一听，偏偏这一段最像她。',{flag:'xKePractice',ke:7,live:.5,stress:2},null,'friends'],
['请若曦帮她认人，自己先不听试播','若曦给她标了一整张名单。第二天可可神秘兮兮地问你，「你知道队里有三对双胞胎吗？」',{flag:'xKeRoster',ke:4,ruo:5,sport:1},null,'fit'],
['把备用麦克风借给她，留她独自准备','两天后可可只发来六个字，「过了，我真过了」。她给自己买了个新耳机，特地选了最显眼的橘色。',{flag:'xKeOrange',ke:3,edit:.4,mood:4},null,'enjoy']
]},
{date:'2026-12-18',id:'xRainMatch',title:'球场忽然停电了',where:'南川大学西操场',body:'可可解说的第一场夜赛刚到第七十分钟，灯塔突然熄了。广播还能用，导播让她撑过三分钟。\n她安静了两秒，开口问全场，「谁还记得第一次坐在这个看台上，是跟谁来的？」',choices:[
['叫上身旁的同学，给她接一段现场采访','台下一个男生指着教练说，「第一次是我爸背我来的。今天他在那儿骂我越位。」灯亮了，可可笑得差点没看见开球。',{flag:'xKeSideline',live:.7,ke:6},s=>s.flags.xKePractice||s.flags.xKeRoster,'career'],
['安静听她把三分钟讲完','她讲了小学时转播爸爸踢球的事。后来你才知道，她把那台早就用坏的玩具收音机也带到了现场。',{flag:'xKeRadio',ke:5,aura:2},null,'friends'],
['和观众一起打开手机灯，照亮看台','可可把话筒转向观众席。那天的比赛录像里，有三分钟画面全黑，歌声却特别清楚。',{mood:6,photo:.4,ke:3},null,'enjoy']
]},
{date:'2026-12-31',id:'xLastMinute',title:'离新年还有一分钟',where:'南川大学钟楼下',body:'钟楼的秒针停在五十九。人群跟着第一声欢呼倒数了一遍，又跟着赶来的第二拨人倒数了一遍。\n有人在背后轻轻拉了一下你的袖口。',choices:[
['把周予安拉进人群，再数一遍','你问他第三个愿望许给了谁。「第一个给爸妈，第二个给你，第三个终于轮到我自己了。」他说完就跑，不肯透露内容。',{flag:'xThirdWish',spark:6,zhou:6,mood:4},s=>s.flags.dating&&s.trust>=35,'love'],
['给 306 拨个群聊，把大家的时间对齐','四部手机足足差了八秒。若曦一本正经地判你抢跑，你们又规规矩矩数了一遍。',{ke:4,ruo:4,mian:4,mood:3},null,'friends'],
['接过小孩递来的仙女棒，一个人慢慢走回去','火星落完时，整条路只剩树梢上细小的灯。这一年最后一张照片，留在了你自己的相册里。',{flag:'xAloneLight',stress:-3,mood:5},null,'enjoy']
]},
{date:'2027-01-13',id:'xEnglishFinal',title:'英语期末的最后一道题',where:'外语楼 204',body:'口试抽签，题目是「向第一次来南川的人解释，为什么你会记住这里」。计时器亮了，考官示意可以开始。\n昨晚背熟的开场白，忽然一个词也想不起来。',choices:[
['把那条带烤红薯气味的回校路线讲给她听','考官笑着问，「如果那天红薯卖完了呢？」你想了想，「那就跟着拖行李箱的声音走。」她又多问了两句。',{flag:'xOralMap',study:5,aura:3,discipline:1},s=>s.flags.xVoiceMap&&(s.study>=60||s.flags.languageBuddy),'study'],
['讲那张搬到窗外的桌子','你想不起「折叠」怎么说，只好站起来演了一遍。考官帮你扶住差点翻倒的凳子，总算听懂了。',{flag:'xOralDesk',study:2,mood:1},null,'friends'],
['从最熟悉的一顿早饭说起','你把每天都能看见的东西按顺序说完。出门才想起黄油的英文，差点又跑回去敲门。',{study:1,stress:-2,taste:.3},null,'enjoy']
]},
{date:'2027-01-19',id:'xFinalReview',title:'最后一堂课，自己给自己打分',where:'新闻楼阶梯教室',body:'摄影期末讲评，王老师让大家把开学第一张照片和期末最后一张并排放好。\n「先别讲参数。选一张，你现在还愿意拿给被拍的人看吗？」走廊已经堆满了准备回家的行李箱。',choices:[
['用《听见名字》讲那半秒，保留课堂限定','你把教室的门带上，才打开投影。「按快门的时候，我第一次希望这个人能记住我。」老师把这句话写在你的作业评语里。',{flag:'xClassOnly',study:4,wang:7,aura:2},s=>s.flags.photoPair&&s.photo>=2,'study'],
['投出操场起跑图，请若曦自己解说','若曦用一根手指点了点照片边缘，「这里有我妈。当时我都不知道她来了。」整间教室静了几秒。',{flag:'xRunnerFinal',ruo:8,study:4,photo:.6},s=>s.flags.startLine&&s.ruo>=18,'friends'],
['展示一张失败照，请老师带着大家挑错','一节课后，那张模糊的底片旁贴满了不同颜色的便签。你带走了其中一句，「下次再靠近一步。」',{photo:.7,study:2,wang:4},null,'career'],
['把不愿公开的照片留在相册，只谈拍摄经过','你用手在空中框出取景范围，大家听得很认真。散课时老师说，「下学期可以考虑试试广播。」',{aura:2,mood:3,study:1},null,'enjoy']
]},
{date:'2027-01-31',id:'xFamilyBill',title:'妈妈的第一张工资单',where:'老家餐桌',body:'妈妈在整理抽屉，一张泛黄的工资单夹在旧挂历里。第一笔钱买了双皮鞋，第二笔写着「车票，作废」。\n「当时想去海边上班。后来嘛，就没去成。」她把挂历合上。',choices:[
['问她现在还想不想去海边','「我又没退休，得先看看哪天调休。」她回答得飞快，转身把客厅的地图铺到了餐桌上。',{flag:'xMotherSea',mood:5},null,'friends'],
['请她教自己记一页账','她给每笔开销旁边都加了一栏，叫「下次还愿意吗」。你们为了第一双皮鞋讨论了十分钟。',{flag:'xWorthIt',biz:.7,discipline:3},null,'career'],
['把旧挂历翻到她第一次领工资的那天','那一格画着一朵小红花。妈妈说当晚她就穿着新鞋去跳舞，一直跳到末班车开走。',{flag:'xRedShoes',mood:6,aura:1},null,'enjoy']
]},
{date:'2027-02-11',id:'xHolidayPlan',title:'妈妈第一次在家庭群里请假',where:'老家阳台',body:'妈妈在家庭群里发了张车票，宣布下周和同事去旅行。爸爸把菜篮放到你手里，「咱家主厨休假，副厨能不能帮个忙？」',choices:[
['跟妈妈一起把海边的小店标到地图上','她特地圈出一家只卖两种口味的冰棍店。「我想站在海边把两种都尝一遍。」',{flag:'xSeaCard',mood:6,photo:.3},s=>s.flags.xMotherSea,'friends'],
['和爸爸试做妈妈最爱的一道菜','第一锅汤咸得你们沉默了好久。爸爸终于承认，他一直把调料盒上的「盐」看成了「糖」。',{flag:'xSoup',cook:.8,mood:4},null,'enjoy'],
['请爸爸掌勺，自己包下这周的家务','你把两个人的分工贴在冰箱上。爸爸在最下面补了一句，「谁先喊妈妈谁洗碗」。',{discipline:3,lazy:-2,stress:2},null,'fit']
]},
{date:'2027-02-26',id:'xBusHome',title:'回校前，先寄出一只空箱子',where:'快递站',body:'返校的行李摊了一地。苏雨桐来寄自己的第一箱退货，翻出六件一模一样的衬衫。她说这些货一旦拆了吊牌，厂家就不收了。',choices:[
['拿两件比较肩线，找出退货的原因','同一张标签，袖窿竟然差了两指。雨桐拍下你用软尺对比的过程，厂家同意重新验货。',{su:9,style:.8,biz:.5},s=>s.flags.chairIdea||s.style>=2,'career'],
['跟她坐在台阶上，听她发完牢骚','她承认过年这几天手机一响就怕。你们把两部手机塞进空纸箱，安静地坐到太阳下山。',{su:7,mood:4},null,'friends'],
['借她自己的空箱子，帮忙分拣打包','打包带用到最后一截，两个人终于把货分成了三类。雨桐在剩下的纸板上画了张笑脸。',{su:4,discipline:2,stress:2},null,'enjoy']
]},
{date:'2027-03-01',id:'xSpringEntry',title:'新学期，连教室都搬家了',where:'新闻楼北门',body:'开学第一天，你按旧课表推门进去，里面竟然在上水产养殖。站在门口的王老师也愣住了。\n「正好，今天第一堂课就讲消息核实。」',choices:[
['找教务处逐条核对，发一张勘误表','查到最后一个班，才发现两层楼的门牌装反了。教务处带着一把螺丝刀来了。',{flag:'xCheckRoom',study:4,wang:5,discipline:2},null,'study'],
['守在楼梯口接走迷路的同学','你一共接回十七个人，还有一位捧着水草标本的助教。他向你打听水产养殖教室在哪儿。',{ke:4,mian:3},null,'friends'],
['把这场乌龙剪成一段开学广播','你一本正经地念出「没有任何一条鱼因此耽误上课」，播音室里的人笑倒一片。',{edit:.5,live:.5,fame:3},s=>s.edit>=2,'career']
]},
{date:'2027-04-03',id:'xTicketStub',title:'一张过期的兑换券',where:'南川旧电影院',body:'顾辰学长快毕业了，整理社团器材时翻出一沓过期电影券。「当年我们社团第一个作品就在这儿放的。下周影院停业，想不想进去看看？」',choices:[
['带上录音笔，问放映员最后想看什么','老人从抽屉里取出片单，指了指午夜场。「没看完过，总得提前五分钟去开门。」',{flag:'xLastShow',study:2,photo:.6,wang:3},null,'study'],
['帮顾辰找齐当年拍片的人','电话打到第四个，群里已经有人在订车票。顾辰看着屏幕半天没动，「他们居然都记得。」',{flag:'xReunion',mood:4},null,'friends'],
['坐进最后一排，听空放映机转一会儿','灯泡照出一条浮着灰尘的光柱。你在背后的座椅上摸到一行字，「第一次约会，别睡着」。',{flag:'xBeam',mood:6,stress:-2},null,'enjoy']
]},
{date:'2027-04-26',id:'xAudience',title:'放映室里只坐了一个人',where:'学院小礼堂',body:'旧影院停业后，顾辰借来放映机，在学院放了一场电影。他今天特地把最中间那张椅子空出来，留给以前的放映员。散场前五分钟，老人习惯性地站了起来。',choices:[
['替他去开门，请他看完最后五分钟','灯亮起时，他还坐在那里。片尾有一行小小的字，「感谢每一位替我们开门的人」。',{flag:'xRollCredits',wang:7,study:4,mood:4},s=>s.flags.xLastShow&&s.study>=60,'study'],
['把门口那块「放映中」翻到另一面','背面贴着一张合照。老人戴起眼镜，一个一个念出同事的名字，你在照片下替他记好。',{photo:.5,mood:4},null,'friends'],
['陪他到走廊，聊聊自己最喜欢的结尾','「散场的时候，大家边走边聊那段最好。」他听了听教室外的脚步声，笑着说，「就是现在。」',{aura:2,mood:5},null,'enjoy']
]},
{date:'2027-05-13',id:'xKeOffer',title:'没有搭档的那张工作证',where:'校门口复印店',body:'可可把一张体育频道的临时工作证递给你看。她自己找的周末兼职，试用期两场。\n「这回我得一个人去。周末要找我，记得等终场哨。」',choices:[
['把球赛停电时的片段整理给她当作品集','制片人回信问她能不能再采访一次那位教练。可可发来一个足足十秒的尖叫。',{ke:8,edit:.7,live:.5},s=>s.flags.xKeSideline&&s.edit>=2,'career'],
['告诉她尽管去，周末的事各自安排','第二场结束，她寄来印着自己名字的节目单。名字印错了一个字，她用红笔圈得特别重。',{ke:5,trust:3,mood:3},null,'friends'],
['跟她约好工作结束再碰头吃夜宵','她凌晨才回消息。你点开语音，第一句是「今天场边的烤肠简直了」，后面才是比赛结果。',{ke:5,taste:.4,mood:4},null,'enjoy']
]},
{date:'2027-05-20',id:'xMayLetter',title:'寄给未来的一天',where:'南川大学邮局',body:'邮局今天摆出一摞特殊明信片，只能填收件人，不能填日期。柜员说，「等你想起来的时候，自己来拿。」\n最上面那张画着南川的渡口。',choices:[
['问周予安，新年钟响时许下的第三个愿望','他给你看手机里收藏了几个月的进修课程。「我想学一道连我爸都没做过的菜。」你把课程名写到卡片上。',{flag:'chefDream',trust:7,zhou:5,spark:4},s=>s.flags.xThirdWish&&s.flags.dating,'love'],
['写给寝室四个人，约好再拍一次合照','你把自己的名字也挤进收件人那一行。可可看完说，「咱们四个，少一个都不许领。」',{mian:4,ke:4,ruo:4,mood:3},null,'friends'],
['写给等期末考完的自己','你画了一张小小的沙发，旁边是一个没有任何安排的星期天。寄出时，你已经开始期待那一天。',{mood:5,stress:-2},null,'enjoy']
]}
];

;
// Decisions in the first summer. The delayed branches share predicates for mutually exclusive outcomes.
const summerRisk = s => !!(s.flags.warned && !s.flags.counseled);
const summerReady = s => !summerRisk(s) && !!(s.study >= 60 || (s.study >= 51 && (s.flags.studyPair || s.flags.officeHours)));
const summer=[
{
  date:'2027-06-01', id:'juneNotebook',title:'六月第一张便利贴',where:'南川大学 · 306 寝室',
  body:'可可把一本薄薄的台历拍在桌上。六月四号那格已经挤满了字，六月二十一号画着一只张嘴的大鲨鱼。\n「那是期末考。你自己挑个颜色，我这儿还有一支快没墨的绿笔。」',
  choices:[
    ['和雨眠约好晚自习，今晚开始互抽单词','你们背完第一单元，雨眠把两人的手机扣在一起。「第一个翻过来的人，负责给另一个人默写单词。」',{flag:'studyPair',mian:3,study:2,discipline:1},null,'study'],
    ['给自己留几个谁也约不到的晚上','绿笔果然写到一半就没墨了。你拿铅笔补上两个字。「休息。」',{flag:'summerEvenings',stress:-4,mood:4},null,'enjoy'],
    ['把直播放在前面，跟可可先对一遍台本','可可在第六页画了个箭头。「要是我卡壳，你就问我小时候最喜欢吃什么。」',{flag:'rehearsalNotes',live:0.4,ke:3,stress:1},s=>s.flags.renew,'career']
  ]
},
{
  date:'2027-06-03',id:'juneOffice',title:'空白的补交单',where:'明德楼 · 二楼',when:s=>!s.flags.renew && summerRisk(s),
  body:'雨眠拍下了办公室门口的通知。辅导员明天两点半就锁定出勤名单。桌上放着一张补交单，姓名和原因都得手写。',
  choices:[
    ['进去说明出勤情况，核对后补交练习','辅导员收下补交单。你对着复习提纲订正了两道题，把练习交给王老师。',{flags:['counseled','officeHours'],study:4,wang:4},null,'study'],
    ['放弃这次申诉，记下八月补考时间','你把笔还给雨眠。平时分就按原记录算，八月二十四日也得先空出来。',{flag:'lateForm',stress:2},null,'enjoy']
  ]
},
{
  date:'2027-06-04',id:'juneRehearsal',title:'两点整，关门前',where:'教学楼 · 二楼走廊',
  body:'辅导员今天的谈话只排到两点半。手机上，直播间发来最后一次联排的进场码，两点半就得进棚。可可发来一条语音。\n「你等下在哪儿呀？导播让我数人头。」',
  when:s=>s.flags.renew,
  choices:[
    ['告诉可可这边没事了，直接赶去联排','你踩着点赶到棚里，来得及和可可把开场练上两遍。第一次在提词器上看到自己的名字，你差点把它也念出来。',{flag:'rehearsed',live:0.7,ke:3,discipline:2},s=>!summerRisk(s),'career'],
    ['请可可主讲，自己去补交材料和练习','辅导员盖好章，王老师带你过了一遍补交的练习。刚改完最后一道题，可可的照片就来了。她站在一号机前，朝你比了个耶。',{flags:['counseled','officeHours','keLeads'],study:5,wang:5,ke:2,stress:2},s=>summerRisk(s),'study'],
    ['放弃这次申诉，赶去参加联排','你练到第三遍，班群里发出了锁定名单。平时分没能复核，英语得准备八月补考了。',{flags:['rehearsed','lateForm'],live:0.8,stress:4},s=>summerRisk(s),'career'],
    ['请可可主讲，留下跟王老师核对复习范围','一行小字写着「听力录音不再重播」。你在笔记旁边画了三颗星。可可发来了自己站在一号机前的照片。',{flags:['officeHours','keLeads'],study:3,ke:2,wang:2},s=>!summerRisk(s),'study'],
    ['两边都不去，晚点再看联排录像','临时顶上主讲的可可有点生气。你把回放里冷场的那十几秒反复听了几遍，试着对着镜子把话接上。',{flag:'keLeads',ke:-3,live:0.2},null,'enjoy']
  ]
},
{
  date:'2027-06-07',id:'juneLive',title:'开播后的第十一秒',where:'南川 · 3 号直播间',
  when:s=>s.flags.renew&&jobHunt813(s),
  body:'第一盒小馄饨刚盛进碗，勺子就把皮捅破了。屏幕上飘过一条弹幕，「跟我煮的一模一样」。\n导播在耳机里催，「换碗，快换碗。」',
  choices:[
    ['把破了的那只捞起来，照着排练切近景','镜头正好拍见剖开的虾仁。可可接过话头，「好了，切面展示完毕。」你和店铺谈好置顶回放，当晚就收到了带货提成。',{flag:'brokenWonton',live:1.2,biz:0.4,fans:12600,cash:1080,ke:3},s=>s.flags.rehearsed,'career'],
    ['递给可可，问她小时候最爱吃什么','可可笑得差点没拿稳碗。「我爸包的，煮出来全是肉丸汤。」这段带来不少新订单。品牌方结了提成，又问能不能单约她一期。',{flags:['keSoloPitch','brokenWonton'],ke:5,live:0.5,fans:6700,cash:620},s=>s.flags.keLeads||s.flags.rehearsalNotes,'friends'],
    ['承认煮过了头，现场重煮一锅','你守了三分钟的锅。在线人数掉了一截，留下的人开始在弹幕里报自己的煮法。临下播又卖出几盒，赚了点提成。',{flag:'brokenWonton',live:0.55,fans:1350,cash:220,stress:2},null,'enjoy'],
    ['按导播的要求换碗，照着台本继续','直播准点收工，店铺也结了提成。回看时，你还是觉得那只破掉的小馄饨比台本有意思多了。',{live:0.35,cash:380,fans:720,mood:-2},null,'career']
  ]
},
{
  date:'2027-06-12',id:'juneTrack',title:'白线另一头',where:'南川大学 · 东操场',
  body:'八百米分组表贴在铁丝网上。若曦的号码布压在水杯底下，她今天比完就得赶省队的选拔车。\n「最后一个弯道往左看，那里有棵长得特别像西兰花的树。过了它就快到了。」',
  choices:[
    ['跟第一组起跑，守住自己的配速','最后一个弯道你真的看到了那棵树。若曦在成绩单边上画了一颗西兰花，旁边写着「通过」。',{flag:'peClear',sport:3,ruo:5,stress:4},s=>s.sport>=56 && s.stress<80,'fit'],
    ['请若曦教自己分段跑，留在第二组','若曦用鞋尖在地上划了两道刻度。第二组冲线时她已经上车了，你把合格的成绩拍给她看。',{flag:'peClear',sport:2,ruo:4,stress:3},s=>s.sport>=37 && (s.ruo>=30||s.discipline>=55),'friends'],
    ['按平常的节奏跑，接受这次成绩','到终点已经没人喊加油了。老师勾完出勤，在表上写下「基础项完成」。',{flag:'peClear',sport:1,stress:2},s=>s.sport>=43,'fit'],
    ['慢慢跑完，领一张暑期补测单','你和最后一位同学互相击了个掌。老师把补测单递过来，提醒你八月二十四日还要回来一次。',{flag:'peRetry',sport:1,stress:2,mood:-2},s=>s.sport<43,'fit'],
    ['申请缓测，帮若曦赶上校车','你办好缓测，替若曦拎着包跑到车站。上车前她塞给你一张训练表。「八月二十四，记得回来跑啊。」',{flag:'peRetry',ruo:6,stress:-1},null,'friends']
  ]
},
{
  date:'2027-06-18',id:'juneBrand',when:jobHunt813,title:'裙子上的一只口袋',where:'雨桐穿搭研究所 · 板房',
  body:'雨桐的第一批样衣已经排上衣架。她拿起一条裙子，「打样师说，做口袋要多一道工序。可是我拍摄的时候，手都不知道往哪儿放。」\n桌上摊着一份联名邀请，还有一张沾了粉笔灰的摄影报价单。',
  choices:[
    ['签下联名，试穿样裙，调整口袋位置','你把临时缝上的口袋往下挪了两厘米，走了几步。雨桐顺着你的手机描了个圈。「得够深。以后每批样衣都得请你回来试。」',{flags:['brand','pocketDress'],su:4,biz:0.6,style:0.6,model:0.5,stress:2},s=>s.flags.modelJob || (s.style>=4 && s.su>=55),'career'],
    ['接一次拍摄，把同一条裙子拍出三种穿法','最后一张是在公交车上拍的。雨桐把那张选做封面，给你结了摄影费。',{flag:'summerPhoto',su:2,photo:0.5,cash:680},s=>s.photo>=4,'career'],
    ['帮她找几个身材不同的同学来试版','试到第五个人，大家一致要求把口袋往下移两厘米。雨桐把每个人的名字都写进了鸣谢。',{flag:'testPanel',su:4,style:0.35},null,'friends'],
    ['暑假先不接新工作，帮她把样衣收好','雨桐把笔帽扣上。「行，等我忙完，咱俩穿睡衣去楼下吃刨冰。」',{mood:4,stress:-2},null,'enjoy']
  ]
},
{
  date:'2027-06-21',id:'juneExam',title:'英语听力最后一道题',where:'明德楼 · 402',
  body:'录音里问，火车究竟在哪一站停。你犹豫着改了一次答案。交完卷，才发现大家争得最凶的也是这一题。\n这周的成绩会直接发到教务系统。最后半天复核时间，怎么用？',
  choices:[
    ['带上课堂笔记，逐项核对平时分','一页漏登的课堂练习补了回来，英语险过。你照着笔记把那页题重做了一遍。',{flag:'passed',study:3,mood:4},s=>summerReady(s)||(!summerRisk(s)&&s.study>=46),'study'],
    ['和同学对答案，查清听力的地名','原来两站同名，一站在河东，一站在河西。教务系统刷新后，英语一栏亮起了绿色。',{flag:'passed',study:1},summerReady,'friends'],
    ['先关手机，等系统自己出分','雨眠发来一张列车时刻表，圈出了正确答案。你笑着点进教务系统，英语过了。',{flag:'passed',stress:-2,mood:3},summerReady,'enjoy'],
    ['请老师讲解错题，准备八月补考','英语没过。你跟着老师把听力错题捋了一遍，带走一份往年卷。补考定在八月二十四日。',{flags:['failed','examNotes'],study:3},s=>!summerReady(s),'study'],
    ['让成绩先落定，回去好好睡一觉','醒来时收到一封补考通知。你把八月二十四日圈好，顺手把闹钟名字改成了「别上错火车」。',{flag:'failed',mood:-2,stress:-3},s=>!summerReady(s),'enjoy']
  ]
},
{
  date:'2027-06-29',id:'juneLastDoor',title:'借一张照片，放在片尾',where:'校刊编辑部 · 西窗',
  body:'即将毕业的顾辰在剪一部校园短片，最后几秒还是黑屏。\n「我想找一张能让人听见声音的照片。放映只在礼堂，不过观众有可能会拍下来。」',
  choices:[
    ['保留私藏照，和予安另拍一张借给顾辰','你们把镜头对准桌面。快门响时，他正好扶住你差点碰翻的杯子。你们都同意，片尾就用这张。',{flag:'timerAgain',photo:0.4,trust:3,spark:3},s=>s.flags.photoPair && s.flags.dating,'love'],
    ['去小馆拍下门铃，连同铃声一起借给顾辰','顾辰把门铃声放在画面变黑前的半秒。第一排有人下意识回头看门。王老师回过头来，朝你竖了个大拇指。',{flag:'bellPhoto',photo:0.5,wang:2},null,'study'],
    ['录下毕业生的笑声，剪进黑屏的几秒钟','顾辰采纳了这个主意。片尾一片漆黑，全场却跟着笑了起来。',{flag:'blackScreen',edit:0.4,mood:4},null,'enjoy']
  ]
},
{
  date:'2027-07-01',id:'julyTripod',title:'写在菜单背面的日子',where:'周家小馆 · 靠窗的桌子',when:s=>s.flags.dating,
  body:'周予安把小馆的菜单翻到背面，画了一张歪歪扭扭的八月日历。\n「北岸那边有位师傅肯教我做鱼，整个八月，每周过去三晚。我很想去。你先别急着答，今晚想怎么过？」',
  choices:[
    ['「第三百天了，学长。今晚换我给你做饭？」','他在菜单背面画了碗面，旁边写着「300」，又圈出周日，「以后这天咱俩一起做饭吧。」你煮好面，两双筷子同时伸进锅里，抢最后一颗丸子。',{flag:'sundayDate',cook:0.4,spark:5,zhou:3},s=>s.flags.ferry || s.flags.juneStart,'love'],
    ['一起翻看两张定时快门照，挑个固定的约会日','他把每周四用红笔圈住。「这天都不接活。谁先加班，谁就负责重新约。」',{flag:'thursdayDate',trust:5,spark:6,zhou:3},s=>s.flags.timerAgain,'love'],
    ['撒娇要一份布丁，请他把课表也发过来','他给布丁插上小纸旗，上面写着「周日，休息」。课表发来后，两个人挑了一个都能睡懒觉的周日。',{flag:'sundayDate',trust:3,zhou:3,mood:4},null,'love'],
    ['把八月的晚上留给自己，今晚只聊好吃的','周予安认真听完你的暑假计划，在菜单背面给你写了三家自己一个人也好点菜的小店。',{flag:'soloNights',mood:5},null,'enjoy']
  ]
},
{
  date:'2027-07-07',id:'julyLane',title:'被剪掉的七秒钟',where:'寝室群 · 语音通话',
  body:'若曦发来省队选拔赛的录像。她在终点慢了七秒，没进名单。赞助商却把她冲线前的画面配上了「赢家」两个字。\n「我想自己剪一版。那七秒，我想留着。」',
  choices:[
    ['陪她剪完，最后七秒只留喘气声','若曦删除了草稿里的所有标语，按下发布。第一条评论来自跑在她前面的选手，「下次一起练？」',{flag:'sevenSeconds',edit:0.45,ruo:7,stress:2},null,'friends'],
    ['问她能否请教练分析原片，跟着练配速','若曦同意了。教练回了三页批注。你照着第一条跑了两圈才明白，想在最后一段加速，起步就得慢一点。',{flag:'runNotes',sport:3,ruo:4},null,'fit'],
    ['帮她和品牌谈原片授权，署名归她','品牌同意授权若曦剪辑并署名。她留下了冲线前的七秒，片名只写了三个字，《第九名》。',{flag:'sevenSeconds',biz:0.55,ruo:6},s=>s.biz>=4 && s.ruo>=34,'career']
  ]
},
{
  date:'2027-07-14',id:'julyKeKitchen',title:'可可想一个人出镜',where:'唐家厨房 · 视频电话',
  body:'可可把手机架在酱油瓶前。画面里，唐爸爸正低头包馄饨。\n「我想做一期只有我和我爸的。以后，可能还会有第二期。」她停了停，「我一直在想，开头应该叫我什么。」',
  choices:[
    ['用首播那句「肉丸汤」做片头，发到共同账号','唐爸爸隔着镜头纠正，「我煮的叫元宝汤！」可可给栏目起名《老唐不服》。视频一发，首播那晚的观众全来报到了。',{flag:'tangShow',ke:7,fans:3600,edit:0.3},s=>s.flags.keSoloPitch,'friends'],
    ['在共同账号开专栏，用可可的名字发布','你和可可谈好栏目分工。《老唐不服》第一期上线，片头正中间只有「唐可可」三个字。评论区已经有人在催下一集。',{flag:'tangShow',ke:4,fans:1100,biz:0.25},s=>s.flags.channel,'career'],
    ['陪她注册自己的账号，今晚当第一个观众','可可的第一条视频只有四次播放。你看了三次，剩下一次是唐爸爸。',{flag:'keOwn',ke:6,mood:3},null,'friends'],
    ['让她自己选，先听她爸讲完那年过年的事','可可自己开了账号。那段讲了两遍都没讲完的往事，最后被她留给了家里人。',{flag:'keOwn',mood:4},null,'enjoy']
  ]
},
{
  date:'2027-07-23',id:'julyTicket',title:'雨眠的单程票',where:'南川站 · 候车厅',
  body:'雨眠要去海边参加一个月的纪录片工作坊。行李箱里装着收音杆，拉链怎么也合不上。\n「我想拍末班公交。每天最后一趟，像一场散场电影。」她把一只备用耳机递给你，「家乡这边的声音，你能留一段给我吗？」',
  choices:[
    ['把上次录的门铃声和末班车关门声剪在一起','你赶上末班车，录下一站路的声音。第一版发过去，雨眠正好到站。她在片头加上了两个名字。',{flag:'lastBus',mian:5,edit:0.65,stress:1},s=>s.flags.bellPhoto,'study'],
    ['录下报站声，剪一段带着街上动静的录音','你剪掉开头的杂音，把楼下盖过半句报站声的炒菜声留下了。雨眠听完说，「真好，这一站有人在等饭吃。」',{flag:'lastBus',mian:4,edit:0.3},null,'friends'],
    ['不接录音，只帮她把收音杆寄走','她干脆在海边找了搭档。寄件单的备注栏里，你替她写了一句「请轻放，这里面装着整座城」。',{flag:'seaPartner',mian:2,stress:-2},null,'enjoy']
  ]
},
{
  date:'2027-08-02',id:'augPocket',title:'第十一次落座',where:'雨桐穿搭研究所 · 试衣间',
  when:s=>s.flags.brand&&jobHunt813(s),
  body:'样衣坐下去时口袋会翻边。雨桐已经试了十次，第十一次干脆把手机放在了凳子上。\n「改版要晚一个星期，赶不上这轮上新了。预售的客人还在等。」',
  choices:[
    ['延期，录一条试穿说明，让客人自己决定退不退','有人退单，也有人寄来一张自己画的版纸。雨桐把那张纸钉到了墙上，第一批成衣晚了一周寄出。',{flag:'pocketDelay',su:5,biz:0.5,stress:2,style:0.4},null,'career'],
    ['这批先撤下，把布留给下一季','你们给预售的客人退了款，雨桐写下停产说明。两个人拆掉一件样衣的口袋，缝在工作室的围裙上。',{flag:'pocketStop',mood:-2,su:2,stress:-2},null,'enjoy'],
    ['一起改裁片试穿，把过程拍给预购的客人','第十二次，手机终于稳稳待在口袋里。你把试穿视频和新发货日期一起发了出去。雨桐在你名字旁写下「联合设计」，转来首笔设计费。',{flag:'pocketDesign',cash:1200,style:0.6,stress:3,su:6},s=>s.style>=6 && s.biz>=4 && s.stress<75,'study']
  ]
},
{
  date:'2027-08-10',id:'augNight',title:'没有人催着关灯的晚上',where:'南川 · 客厅',
  body:'暴雨把街口的灯照成一团橙色。短剧停在「是否继续播放」，手机只剩 8% 的电。一条本地电台的征集滚过屏幕，「请发来你家此刻的声音。」',
  choices:[
    ['趁予安在北岸学做鱼，录一段给他听','发送时忘了掐掉结尾那句「他什么时候下课呀」。周予安回了一段油锅滋啦声，最后也小声补了一句，「快啦。」',{flag:'rainAudio',spark:6,trust:3,mood:4},s=>s.flags.dating && (s.flags.thursdayDate||s.flags.sundayDate||s.flags.soloNights),'love'],
    ['拍一段独自吃晚饭的短片，剪好发到账号上','镜头里没有人，只有茶几上的一碗面。你试了两种拌酱，留了句「还是加点醋好吃」。有人留言说，第一次觉得一个人吃晚饭也挺有意思。',{flag:'rainAudio',fans:8200,edit:0.45,taste:0.35},s=>s.flags.channel && s.lazy>=65 && s.greed>=65 && s.photo>=4,'career'],
    ['把雨声发给电台，戴上耳机等自己的名字','半小时后，主持人说「这一段来自南川的知晴」。雨声从耳机里传回来，和窗外错开了半拍。',{flag:'rainAudio',mood:5},null,'friends'],
    ['把手机插上电，窝回沙发再看一集','片尾曲快结束的时候，雨停了。你把剧里那句好笑的台词抄进了备忘录。',{mood:5,stress:-3},null,'enjoy']
  ]
},
{
  date:'2027-08-19',id:'augBus',title:'末班车，终点站',where:'海边工作坊 · 线上放映室',
  body:'雨眠的短片进了工作坊的结业展。最后一个空镜里，司机从座椅下面捡起一只落单的童鞋。\n「灯亮了以后，我要上台。你觉得第一句话说什么好？」',
  choices:[
    ['「刚开学时，我还不愿意让别人发我的照片。」','雨眠说完，自己走到了镜头前。你在屏幕这头朝她挥手，她也笑着挥了挥。',{flag:'mianSpeaks',mian:6},s=>s.flags.privatePic && s.mian>=60,'friends'],
    ['「再听一遍好吗？你们听见南川的声音了吗？」','第二次放映，有人在黑暗中笑出声。字幕滚到最后，你看见了自己的名字和工种，南川录音。',{flag:'soundCredit',mian:4,mood:4},s=>s.flags.lastBus,'study'],
    ['让她讲讲那只鞋后来怎么样了','「司机记得那孩子坐哪一趟，第二天就把鞋带过去了。」说到这儿，雨眠也跟着台下的人一起笑了。',{mian:3,mood:4},null,'enjoy'],
    ['「我的搭档也在现场，想请她一起说两句。」','雨眠把话筒分给身边的女孩。两个人决定把拍摄手记整理出来，投给秋季影展。',{flag:'festivalTeam',mian:2},s=>s.flags.seaPartner,'career'],
    ['让她先问观众，他们最后一次坐公交是什么时候','连主持人也开始翻乘车记录。雨眠忘了背稿，反倒把半小时的交流会主持完了。',{flag:'mianSpeaks',mian:3},null,'friends']
  ]
},
{
  date:'2027-08-24',id:'augMakeup',title:'提前开学的那一批人',where:'南川大学 · 补考报到处',when:s=>s.flags.failed || s.flags.peRetry,
  body:'校园里只有两扇门开着，东操场的铁门和明德楼的玻璃门。报到处的桌上有薄荷糖，还有一份秋季重修课表。\n老师把表格翻到你的那一页。',
  choices:[
    ['按通知参加全部补考和补测','核对完成绩，老师盖了章。「都过了。」你把薄荷糖揣进兜，回去路上把秋季重修课表折成了一架飞机。',{flag:'makeupPassed',study:4,sport:2,mood:7,stress:4},s=>(!s.flags.failed||s.study>=56||s.flags.examNotes)&&(!s.flags.peRetry||s.sport>=43||s.flags.runNotes),'study'],
    ['找老师核对缺的学分，排好秋季重修计划','你逐项对过学分，把重修小班的时间抄进课表，又跟老师确认了一遍，和别的选修都错开了。',{flag:'summerRetake',discipline:2,stress:2},null,'study'],
    ['登记跟下一届重修，给新课表空出时间','你收下课表。新任课老师叫你开学第一周来坐第一排，方便认脸。',{flag:'summerRetake',stress:-2},null,'enjoy']
  ]
},
{
  date:'2027-08-31',id:'augThirtyOne',title:'旧相册的最后一格',where:'南川大学 · 306 寝室',
  body:'一年过去，306 的门依然要往上提一下才能关好。可可带回来几张贴纸，若曦洗了床单，雨眠掏出一本只剩最后一格的相册。\n「明天就有新生叫我们学姐了。放哪张？」',
  choices:[
    ['照着开学那天的合照再拍一张，只留给四个人','可可又把手机架到箱子上。若曦这次踩住了轮子，倒计时一响，四个人还是一起伸手去捞。',{flag:'tableAgain',ke:4,ruo:4,mian:4,mood:6},s=>s.flags.foursome,'friends'],
    ['和予安在小馆门口补拍一张定时合照','你调好角度，让门铃也入了镜。快门响的时候，你们刚好一起回头。两个人挑中同一张，洗出来夹进了相册。',{flag:'summerAlbum',spark:4,bond:3,photo:0.4},s=>s.flags.dating && (s.flags.bellPhoto||s.flags.timerAgain),'love'],
    ['去拍一张校园夜景，洗出来放进相册','你在最后一格写道，「我在这里住了一年，今天才发现图书馆楼顶有一颗星星。」',{flag:'summerAlbum',photo:0.35,mood:4},null,'study'],
    ['先空着，等明年今天再决定','可可把空位拿贴纸封上。有人写下一个日期，有人画了一只没包好的馄饨。',{flag:'emptyFrame',mood:5,ke:2},null,'enjoy']
  ]
}
];

;
// Shared by the first year and free play. Story flags use a separate e-prefix.
const encounters = [
  {
    id:'eWindow', title:'多卖四十分钟', where:'二食堂侧门',
    when:s=>s.greed>=54 || s.lazy>=58,
    body:'你又错过了饭点。食堂里的灯灭了一半，侧门却有一股葱油香。\n「你们下课晚，我们就把这一锅留到两点。」阿姨指指窗上褪色的小纸条。连可可都没听说过这个窗口。',
    choices:[
      ['问清开门时间，画一张迟到者地图','你画了三遍才把后门标对。可可第一眼就问，「能把北门那家深夜豆花也画上吗？」',{ke:2,study:1,stress:1,flag:'eMap'},null,'study'],
      ['留下来学怎么把葱炸得这么香','「切好的葱要先晾干。」阿姨塞给你一张写过菜价的纸，背面是厨房的备忘单。',{cook:.6,taste:.4,mood:3,flag:'eOnion'},null,'enjoy'],
      ['征得同意，拍一段收摊前的厨房','镜头里只见三双换班的手。视频发出去，最多人问的居然是侧门究竟在哪儿。',{photo:.4,edit:.3,fans:560,flag:'eMap'},s=>s.photo>=4&&s.flags.channel,'career']
    ]
  },
  {
    id:'eMapBack', title:'地图的第七个图钉', where:'校园互助群',
    when:s=>s.flags.eMap && !s.flags.eMapDone,
    body:'那张饭点地图在群里转了好几圈。清洁班的何姐给你发来一段语音。\n「姑娘，能不能也标一下早上六点就开门的店？我们那会儿刚下班。」',
    choices:[
      ['起个大早，和何姐走一遍','清晨五点五十，第一屉包子正好出锅。第七个图钉上多了一行小字，「这里能接热水」。',{discipline:2,stress:2,study:2,flag:'eMapDone'},null,'study'],
      ['把空白地图发给夜班群一起填','何姐添了四家，还删掉一家已经搬走的面馆。你把署名改成了「早起和晚睡的南川人」。',{mood:2,flag:'eMapDone'},null,'friends'],
      ['约一位编辑做成折页，分一份稿费给何姐','折页夹在迎新手册里。何姐拿到样刊，先圈了个错别字才笑着说好。',{cash:180,wang:3,biz:.3,flag:'eMapDone'},s=>jobHunt813(s)&&s.wang>=58&&s.study>=70,'career']
    ]
  },
  {
    id:'eOnionPan', title:'厨房备忘单的另一半', where:'视频电话',
    when:s=>s.flags.eOnion && !s.flags.ePanDone,
    body:'你照着旧纸条复述葱油做法，妈妈在电话那头越听越乐。\n「你小时候还说谁往碗里放葱你就离家出走呢。」她翻出当年那张歪歪扭扭的保证书。',
    choices:[
      ['让妈妈把保证书拍下来','童年的签名旁边还按了个小拇指印。你把它设成了家庭群头像。',{mood:5,flag:'ePanDone'},null,'enjoy'],
      ['和妈妈交换一道拿手菜的做法','母女俩各讲了十五分钟，最后都承认平时用的「少许」其实完全没数。',{cook:.7,flag:'ePanDone'},null,'friends']
    ]
  },
  {
    id:'eAudio', title:'听起来像下雨', where:'雨眠的聊天窗口',
    when:s=>s.mian>=23 && !s.flags.eAudioAsk,
    body:'雨眠发来一段没有画面的录音。你猜了三次才听出那是上百个人在大礼堂收伞。\n「我攒了一年了。想试试做声音节目，可我一对着麦克风就结巴。」',
    choices:[
      ['陪她试录一段，只有两个人听','雨眠讲到一半笑出了声，干脆把稿子放下了。第一期草稿取名《伞尖朝下》。',{mian:4,edit:.3,flags:['eAudioAsk','eUmbrella']},null,'friends'],
      ['建议保留纯环境声，替她写一小段简介','简介只有十七个字。雨眠回了条语音，「这正是我不知道怎么跟人说的。」',{mian:2,study:2,flags:['eAudioAsk','eSilent']},null,'study'],
      ['借她录音设备，让她自己慢慢试','「先别问我录得怎么样，等我自己想放给你听。」你把设备说明书也塞了进去。',{mian:3,mood:2,flags:['eAudioAsk','eSilent']},s=>s.edit>=4,'enjoy']
    ]
  },
  {
    id:'eAir', title:'周三夜里十一点', where:'南川校园广播',
    when:s=>s.flags.eUmbrella && !s.flags.eRadio,
    body:'广播里传出一句「大家好」，停了四秒，接着响起一大片收伞声。你认出了那个有点抖的嗓音。\n雨眠发来消息，「台里想每周三固定播，我接了。以后周三晚上别等我。」',
    choices:[
      ['把两人的固定见面时间改到周二','雨眠发来一张新排班表，周二那格画了两个小人和一把伞。',{mian:4,discipline:1,flag:'eRadio'},null,'friends'],
      ['在听众留言板匿名点播下一期','「想听早晨第一辆到站的公交车。」没过多久，后台给你回了一个小小的车票图案。',{mood:5,flag:'eRadio'},null,'enjoy'],
      ['跟可可商量，自己接手周三粗剪','你剪到深夜。第二天收工时，雨眠带着一段新采的地铁进站声来接你。',{stress:4,mian:5,ke:1,edit:.7,flag:'eRadio'},s=>s.flags.channel&&s.edit>=3,'career']
    ]
  },
  {
    id:'eSoundShelf', title:'耳机里的散步', where:'图书馆一层',
    when:s=>s.flags.eSilent && !s.flags.eRadio,
    body:'图书馆多了一个声音角。书架上没有书，借阅卡背面写着「收伞，十月，翻页，十一月」。落款是陈雨眠。\n一位管理员问你愿不愿意留下这里的第一条听后感。',
    choices:[
      ['用手机录下推开图书馆门的声音','吱呀一声，风跟着挤了进来。雨眠把它放在了全部录音的最前面。',{mian:4,edit:.4,flag:'eRadio'},null,'friends'],
      ['在借阅卡上写下自己听见的颜色','借阅卡被写满的那天，管理员多挂了一本留言册。你那句「雨是墨绿色」留在了扉页。',{aura:2,study:2,flag:'eRadio'},null,'study']
    ]
  },
  {
    id:'eCurve', title:'第四道的弯', where:'南川田径场',
    when:s=>s.ruo>=16 && !s.flags.eCurveSeen,
    body:'若曦把手机塞进你手里，请你拍她过弯。连跑三趟，她一次都没点开成绩。\n「教练说我总是回头看别人。你看得出来吗？」',
    choices:[
      ['蹲在弯道外侧再拍一趟','慢放时，若曦看到自己在听见脚步的瞬间转了头。她把这几帧单独存了下来。',{ruo:4,photo:.5,stress:1,flags:['eCurveSeen','eTrackFilm']},null,'friends'],
      ['和她一起慢跑一圈，聊点别的','若曦终于吐露，她紧张的时候最烦别人喊加油。走到看台底下，两人约定了一种无声的挥手。',{ruo:4,sport:2,stress:2,flags:['eCurveSeen','eTrackWave']},null,'fit'],
      ['跟她试一次并排起跑','跑到直道尽头，两个人都没回头。若曦一边喘一边笑，「这次算你赢半步。」',{sport:3,ruo:3,stress:3,flags:['eCurveSeen','eTrackWave']},s=>s.sport>=73&&s.stress<70,'fit']
    ]
  },
  {
    id:'eFinish', title:'空出来的半张照片', where:'室友群',
    when:s=>s.flags.eTrackFilm||s.flags.eTrackWave,
    body:'若曦要去外地集训。她发了一张留出半边空白的跑道照片。\n「这次我过弯没回头。空的这边，麻烦你们把自己填进去。」',
    choices:[
      ['约大家各拍一只手，拼成看台','群里最后凑出了六只手。可可说她拍完自己的两只，又找食堂阿姨借了两只。',{ruo:4,ke:2,mian:2,edit:.3},null,'friends'],
      ['把祝福写在空跑道上寄给她','你在最内圈写「好好跑」，在最外圈写「结束了就慢慢走回来」。',{ruo:3,aura:1,mood:3},null,'enjoy'],
      ['把第一次过弯和这次拼成连拍','照片之间只差半个肩膀的角度。若曦给它起名《向前看》，发在训练日志的第一页。',{ruo:5,photo:.5},s=>s.flags.eTrackFilm,'study'],
      ['只在最远的看台画一只挥动的手','手机亮了一下。若曦也发来一只手，没有附一个字。',{ruo:5,mood:4},s=>s.flags.eTrackWave,'friends']
    ]
  },
  {
    id:'eDoorbell', title:'门开了，铃没响', where:'周家小馆',
    when:s=>s.flags.met&&s.zhou>=18,
    body:'小馆门上的铜铃裂了一道缝。周妈妈正在拆它，周予安却拿手机跟在后面录音。\n「小时候我在楼上写作业，听到最后一声门铃，就知道我妈快上来给我检查了。」',
    choices:[
      ['问能不能把旧铃留下来','周妈妈找来个饼干盒。盒底还压着周予安小学二年级的算术本，封面写着「不许看」。',{zhou:3,mood:3,flag:'eTin'},null,'love'],
      ['帮忙选一只新铃，试到他满意','试到第五只，周予安说这声听着像放学。周妈妈说像欠作业，两个人同时笑了。',{zhou:3,flag:'eChime'},null,'friends'],
      ['请他们再开一次门，录立体声','戴上耳机，旧铃响在左边，厨房落勺响在右边。周予安要了一份，说想留给妈妈。',{zhou:4,edit:.5,flag:'eBellTape'},s=>s.flags.eAudioAsk||s.edit>=4,'career']
    ]
  },
  {
    id:'eMath', title:'不许看的算术本', where:'小馆窗边',
    when:s=>s.flags.eTin && s.zhou>=35,
    body:'周予安自己翻开了那本写着「不许看」的算术本。最后一页画了一个小饭馆，只有两张桌子，门口歪歪扭扭地写着「星期天不开门」。',
    choices:[
      ['问他为什么一定要休星期天','「这样我妈就能看见我上台领小红花。」他又看了那张画一会儿，给妈妈拨了个电话。',{zhou:4,mood:2,flag:'eSunday'},null,'friends'],
      ['往空白页上画一家自己的小店','你画了间照相馆。周予安在两家店之间添了个雨棚，说下雨也能互相串门。',{zhou:3,photo:.3,mood:4},null,'enjoy'],
      ['商量一个两个人都不接工作的晚上','他们比对了整整两页班表，最后在同一个周二画下了红圈。',{trust:3,spark:3,zhou:2,flag:'eOffNight'},s=>s.flags.dating,'love']
    ]
  },
  {
    id:'eRota', title:'两张挤在一起的班表', where:'家里的餐桌',
    when:s=>s.flags.together && s.flags.dating && (s.flags.eChime||s.flags.eOffNight||s.flags.eSunday||s.flags.eBellTape||s.bond>=78),
    body:'周予安争取到了跟师傅学做宴席的机会。接下来有几次晚班，他赶不上回来做饭。\n「我答应过你的，」他把排班表推过来，「但这次我真的想去。」',
    choices:[
      ['让他安心上班，自己试试掌勺','第一次炒饭粘了半锅。周予安回到家，看到灶台上的纸条，「锅我来刷，你负责教我翻面。」',{trust:4,bond:-3,cook:.7,stress:2,flag:'eMyTurn'},null,'love'],
      ['把相处时间挪到早晨，晚上各自吃','两人第一次坐在阳台上吃早饭。天亮得慢，反倒能把昨天没说完的话说完。',{spark:4,discipline:2,trust:1,flag:'eEarly'},null,'fit'],
      ['约可可一起试试附近的食堂','可可高兴得秒回，「能不能也把你男朋友外借两天？我妈也想学做宴席。」',{ke:4,bond:-2,taste:.3,mood:3},null,'friends']
    ]
  },
  {
    id:'eTurn', title:'晚餐的第一位客人', where:'家里的厨房',
    when:s=>s.flags.together && s.flags.eMyTurn,
    body:'周予安拎着一只饭盒进门，里面只有两朵萝卜雕的小花。\n「今天宴席上剩的。听说这里有位新厨师，来给她捧个场。」',
    choices:[
      ['给昨天的练习菜摆个漂亮的盘','两朵花配一盘蛋炒饭。周予安拿手机拍了半天，说自己在饭店都没这么舍不得动筷。',{cook:.5,style:.3,spark:4},null,'love'],
      ['把最后一步交给他教，自己动手','他站在两步以外，全程只说了两句。第二句是「夏师傅，再给我来一勺」。',{cook:.8,trust:3,discipline:1},null,'study'],
      ['按阿姨的纸条复刻葱油拌面','周予安夹起一口就认出了二食堂的味道。他找出笔，管你要了份配方。',{cook:.8,taste:.5,mood:4,zhou:2},s=>s.flags.eOnion,'enjoy']
    ]
  },
  {
    id:'eRemote', title:'先别点下一集', where:'客厅沙发',
    when:s=>s.flags.newHome && s.flags.together && s.lazy>=65,
    body:'投影刚放完片尾，周予安按住了遥控器。你这才发现他端来两杯茶，已经凉透了。\n「你刚才笑得挺开心的。我今天有件挺丢脸的事，也想讲给你听。」',
    choices:[
      ['关掉投影，听他慢慢讲','他把师傅的生日惊喜端去了隔壁包间。说完自己先笑弯了腰，你连茶都没喝成。',{trust:4,spark:2,mood:4},null,'love'],
      ['问他介不介意自己也讲件糗事','两人轮流讲到茶杯见底，最后一致同意谁都不许把对方的故事拿去当视频素材。',{spark:5,bond:1,mood:3},null,'enjoy'],
      ['坦白今天没力气聊天，先抱一会儿','他把背垫往你这边推了推。屋里安静下来，遥控器被扔到了够不着的扶手上。',{stress:-3,trust:2},s=>s.stress>=65||s.mood<55,'enjoy']
    ]
  },
  {
    id:'eCaption', title:'被字幕盖住的那只手', where:'视频剪辑群',
    when:s=>s.flags.channel && s.mian>=25,
    body:'最新一期下面，有人留言说字幕正好挡住了厨师捏褶的手。雨眠试了三个位置，可可还在催着发下一条。\n「重剪得再花一晚，谁有空？」',
    choices:[
      ['接手这一版，让雨眠早点休息','你剪到手机没电，终于把每个捏褶都留全了。那位观众回了一张自己包的饺子。',{stress:4,mian:4,edit:.6,fans:270,flag:'eDumpling'},null,'career'],
      ['先置顶一张分解图，跟可可定好新模板','图上的小箭头画得有点歪。可可把它存成了常用贴纸，给这招取名「一图救急」。',{ke:3,mian:1,biz:.3,flag:'eDumpling'},null,'friends'],
      ['剪出手部特写，做一段无声教程','观众跟着慢动作学会了包月牙饺。雨眠终于可以关电脑去看电影了。',{stress:2,mian:3,fans:820,edit:.4,flag:'eDumpling'},s=>s.edit>=5&&s.photo>=5,'study']
    ]
  },
  {
    id:'eDough', title:'三十七种月牙', where:'粉丝私信',
    when:s=>s.flags.eDumpling && s.flags.channel,
    body:'从上次那张饺子照片开始，私信里攒了三十七张作业。最小的捏成了星星，最大的一只横跨半张餐盘。可可想剪个合集，雨眠提醒她，很多人只发在私信里。',
    choices:[
      ['逐个询问，只用明确同意公开的照片','最后能用的只有十一张。星星饺子的主人还特意补拍了一张煮熟后的样子。',{stress:2,mian:3,fans:670},null,'career'],
      ['做三十七张手写小奖状，挨个私发','「最像南瓜奖」「最像水母奖」一路写到半夜。你把最后一张「很会捧场奖」发给可可。',{stress:2,ke:4,mood:5},null,'friends']
    ]
  },
  {
    id:'eSolo', title:'可可的另一个账号', where:'唐可可的语音通话',
    when:s=>s.flags.channel && s.ke>=60 && s.fans>=8000,
    body:'可可把一个只有三十多个粉丝的账号发来，里面全是她独自探访旧书店的片段。\n「我想自己把它做下去。以后周五不跟你拍了，咱们得挪挪时间。」',
    choices:[
      ['把拍摄合到同一天，留出周五','第一回连拍两条，你嗓子都快哑了。周五，可可给你寄来一张照片，书店的猫趴在收银台上。',{ke:5,stress:3,biz:.4,flag:'eBooked'},null,'friends'],
      ['保留周五，试着独自拍一期','你连问了两遍「可可你觉得呢」，才想起旁边没人。好在一人食那一期有人认真看完了。',{camera:.5,stress:2,fans:410,flag:'eSoloCut'},null,'career'],
      ['请雨眠轮流挑选周五的题材','雨眠挑了一个没有对白的早餐摊。可可在群里回了一张举双手赞成的自拍。',{ke:3,mian:4,edit:.3,flag:'eBooked'},s=>s.flags.fair&&s.mian>=65,'study']
    ]
  },
  {
    id:'eBookfair', title:'请写上唐可可三个字', where:'旧书市集',
    when:s=>s.flags.eBooked||s.flags.eSoloCut,
    body:'可可的小号收到第一封独立邀请。海报却把她写成了「夏知晴的探店搭档」。\n「我已经让他们改了。」可可给你发来一张空白嘉宾证，「你今天想以什么身份来？」',
    choices:[
      ['写「唐可可的朋友」，坐第一排','她第一次独自拿起话筒，开场白磕巴了两次。你把那张嘉宾证举起来，她立刻笑了。',{ke:5,mood:4},null,'friends'],
      ['写「普通读者」，逛完再去和她碰头','你挑了本书坐在窗边。散场时可可轻轻敲了敲玻璃，身后是印着她全名的海报。',{study:2,ke:2,stress:-2},null,'enjoy'],
      ['写「现场摄影」，让可可自己选发布的照片','可可挑走了最不正经的一张，照片里她举着一本叫《如何保持严肃》的旧书。',{photo:.5,ke:4,aura:1},s=>s.photo>=5,'career']
    ]
  },
  {
    id:'eFair', title:'样衣口袋里藏着什么', where:'苏雨桐的工作室',
    when:s=>s.flags.modelJob && s.su>=55,
    body:'裙子的口袋只能放下两枚硬币。你刚想吐槽，雨桐就摊开了工厂的报价单。\n「加深十厘米，每条裙子贵三块。你觉得值得吗？」',
    choices:[
      ['先借几部手机，一起拍个对比','最大那部手机刚塞进去就滑了出来。雨桐看完，决定把新口袋改成斜插式。',{style:.5,su:3,model:.4,flag:'ePocket'},null,'career'],
      ['问顾客最常把什么装进口袋','投票里，手机排第一，钥匙第二。第三名「无处安放的双手」让两个人笑了好久。',{biz:.4,su:2,flag:'ePocket'},null,'friends'],
      ['换一块布料，保留深口袋','两人从库房里翻出同色的尾布。雨桐单独留了一本小样，封面写着「夏设计」。',{biz:.6,style:.4,su:4,stress:2,flag:'ePocket'},s=>s.biz>=4&&s.style>=5,'study']
    ]
  },
  {
    id:'ePocketMail', title:'一只小小的河马', where:'店铺买家秀',
    when:s=>s.flags.ePocket,
    body:'雨桐转来一张买家秀。裙子的深口袋里探出一只紫色河马，配文是「终于能带着我的吉祥物去上班了」。\n下一季的商品详情页还有一格空白。',
    choices:[
      ['先请买家授权，做一期口袋故事','买家给河马补写了一份简历，职业是「陪主人度过周一」。雨桐把征稿交给了你。',{su:4,model:.4,biz:.3},null,'career'],
      ['用粉笔在地上画一串口袋尺寸','你亲手拍下放入不同物品的对照图。客服说，追问能装多大手机的消息少了大半。',{photo:.4,style:.4,su:2,stress:1},null,'study']
    ]
  },
  {
    id:'eCrop', title:'空着的第四把椅子', where:'寝室群',
    when:s=>s.flags.foursome&&s.flags.privatePic&&s.photo>=4,
    body:'有人想借用一张四人生活照做校园展。群里翻出旧合影，雨眠在下面点了个小小的赞。你还记得，当时说好只在群里看。',
    choices:[
      ['重新拍四只杯子，不借出老照片','四只颜色不同的杯子拍完，雨眠把它设成了群头像。只有你们知道谁拿了哪一只。',{mian:4,ke:2,ruo:2,photo:.3},null,'friends'],
      ['用四个人的声音替代照片','每人录一句日常，展台最后收到一句「我快到了」和三句「你快点」。',{mian:3,edit:.4,wang:2},null,'study']
    ]
  },
  {
    id:'eStudy', title:'没有名字的高分作业', where:'新闻系资料室',
    when:s=>s.study>=71 && s.wang>=42,
    body:'王老师在旧作业里发现一篇匿名的高分报道。值班表、采访笔记都在，偏偏少了作者姓名。\n「你觉得一篇好稿子能不能只靠内容找到主人？」',
    choices:[
      ['照着采访地点重新走一遍','修表铺师傅翻出一本账，里面还夹着老记者的名片。你记下店里的挂钟，全都快三分钟。',{stress:2,wang:3,study:3,flag:'eClock'},null,'study'],
      ['从校报的往期排版查起','落款藏在下一页折过去的报缝里。你把两页拼好，给资料库补了一条索引。',{wang:2,study:2,edit:.3},null,'career']
    ]
  },
  {
    id:'eClocks', title:'快三分钟的钟', where:'修表铺',
    when:s=>s.flags.eClock,
    body:'你又经过修表铺，这回特意停下来问了一句。师傅从柜台后面掏出一只完全准点的表。\n「隔壁电影院散场，大家都看我这儿的钟。挂钟快点，赶末班车的人还能从容把外套穿上。」',
    choices:[
      ['替他拍张与挂钟的合影','快门响的时候，整屋的钟刚好一起报时。师傅说等照片洗出来，要送去给老放映员。',{photo:.6,aura:1,mood:3},null,'friends'],
      ['联系老放映员，核对那段往事','老放映员说他也把片尾字幕放快过一点。两个人隔着电话为这三分钟争了很久。',{study:3,stress:2},null,'study']
    ]
  },
  {
    id:'eDoorNote', title:'窗帘只拉开一掌宽', where:'窗边',
    when:s=>s.lazy>=62 && s.photo>=3,
    body:'你懒得出门，从窗帘缝里拍下一块日光。连着翻了好几张，你才发现对面的白墙每天都在同一时间出现一只纸船的影子。',
    choices:[
      ['把不同天的纸船拼成一段小动画','纸船从墙的一端慢慢游到另一端。可可反复看了好几遍，问你到底蹲了几天。',{photo:.5,edit:.6,mood:3},null,'career'],
      ['去楼下找纸船从哪儿来','风筝店门口挂着只纸船风铃。老板把折法教给你，又让你替自己看了五分钟店。',{sport:1,stress:1,mood:4},null,'fit']
    ]
  },
  {
    id:'eOldCamera', title:'存储卡只剩两张', where:'南川老街',
    when:s=>!s.flags.channel || s.fame<54,
    body:'巷子里有人架起木凳给老街坊拍照。摄影师冲你招招手，「我也想留一张，你帮我拍行不行？」\n他的老相机只够再拍两张。',
    choices:[
      ['拍他摆凳子，再拍他坐下','他盯着第一张看了很久，「平时他们看到的我，原来是这个样子。」',{photo:.5,mood:3},null,'study'],
      ['第一张留给他，第二张用定时器一起拍','计时器只有三秒。两个人慌慌张张挤在一张凳子上，照片里倒是笑得很齐。',{photo:.2,mood:4},null,'friends']
    ]
  },
  {
    id:'eTicket', title:'离站还有十二分钟', where:'末班车站', repeat:true,
    body:'站牌上的预计时间又跳回十二分钟。你看了看地图，沿河走一段，能到两站之外的换乘点。',
    choices:[
      ['戴上耳机，留在原地等车','一首歌没听完，末班车就进站了。你挑了靠窗的位置，把脑袋轻轻往玻璃上一靠。',{stress:-2,mood:2},null,'enjoy'],
      ['走到下一处换乘点','沿河步道亮起一排小灯。你赶在车来之前到站，还顺路记住了一个拍夜景的角度。',{sport:1,stress:1,photo:.2},null,'fit'],
      ['叫一辆车回去 · 24 元','下车时离平常到家的时间还早。你决定把省下的这点时间全用来睡觉。',{cash:-24,stress:-4},s=>s.cash>=24,'enjoy']
    ]
  },
  {
    id:'eQuiet', title:'群消息还在跳', where:'聊天列表', repeat:true,
    when:s=>s.stress>=55||s.mood<65||s.discipline<40,
    body:'群消息从个位数跳到两位数。你刚打好「我在」，又删掉了。手边还有半页没理完的笔记。',
    choices:[
      ['先静音半小时，把笔记理清楚','桌面终于只剩一张清单。那些没回的消息里，十条有八条是表情包。',{study:2,discipline:1,stress:1},null,'study'],
      ['问可可要个三句话总结','可可发来三条语音，前两条都在笑。听完第三条，你也跟着笑了。',{ke:2,mood:4,stress:-1},null,'friends']
    ]
  },
  {
    id:'eShift', title:'空出来的一个钟头', where:'校内兼职群', repeat:true,
    when:s=>jobHunt813(s)&&(s.discipline>=68||(s.job813?s.wang>=70:s.cash<2300)),
    body:'图文店想找人帮忙把一批样书按编号上架，工钱日结。你本来打算把这一小时留给自己。',
    choices:[
      ['帮忙上架，收工领 35 元','店门落锁时，样书已经排得整整齐齐。你揉揉肩膀，确认零钱到账。',{cash:35,stress:3,discipline:1},null,'career'],
      ['保留空档，整理最近的开销','最后一笔账对上，脑子里的杂音也小了些。你给自己留出了休息时间。',{biz:.2,stress:-2,mood:2},null,'enjoy'],
      ['接下样书摄影，按件收 90 元','你用白纸挡住书封的反光。店主当场挑完照片，结清了费用。',{cash:90,stress:3,photo:.3},s=>s.photo>=5&&s.biz>=2,'career']
    ]
  },
  {
    id:'eStand', title:'光刚刚好', where:'街角花铺', repeat:true,
    body:'花铺收摊前，彩色玻璃把夕阳切成一片一片。老板说可以拍照，只要别挡着出口。',
    choices:[
      ['拍一组花和影子','花枝晃了一下，影子从玻璃里跑到了白墙上。你把最后那张留了下来。',{photo:.3,aura:1},null,'study'],
      ['把手机留在口袋里，看太阳落下去','直到最后一块橘色也消失，你才站起来伸了个懒腰。',{stress:-2,mood:4},null,'enjoy'],
      ['带一小束花回去 · 16 元','老板替你把花枝剪短。回家找个玻璃杯一插，桌面上立刻多了点颜色。',{cash:-16,style:.2,mood:6},s=>s.cash>=16,'enjoy']
    ]
  },
  {
    id:'eDye', title:'镜头里的颜色不对', where:'试衣镜前', repeat:true,
    when:s=>s.style>=2||s.flags.modelJob,
    body:'同一件衣服，站在窗边和顶灯下拍出来差了一大截。可可隔着屏幕坚持两张图里有一张加了滤镜。',
    choices:[
      ['借一张白纸重新校准颜色','这回两张照片放在一起，终于看得出是同一块布料。可可把步骤记进了备忘录。',{photo:.3,style:.3,ke:1},null,'study'],
      ['直接拍个从窗边走到镜前的短片','颜色一路从冷调走到暖调。可可又看了一遍，表示愿意撤回刚才的发言。',{camera:.3,edit:.2,mood:2},null,'friends']
    ]
  },
  {
    id:'eNightCut', title:'片尾还剩八秒', where:'工作群', repeat:true,
    when:s=>s.flags.channel&&s.edit>=2,
    body:'定稿前，片尾空出了八秒。可可想放花絮，雨眠觉得应该留一点环境声，两个版本都已经发到了群里。',
    choices:[
      ['选可可剪的花絮','最后八秒里，镜头绕回开头，把拍摄时闹的笑话交代清楚了。',{ke:2,camera:.2,fans:160},null,'career'],
      ['选雨眠留的环境声','碗筷叠好，门帘轻响。画面暗下去以后，你还多坐了几秒。',{mian:2,edit:.2,mood:2},null,'friends'],
      ['重剪一版，把笑声藏在片尾字幕后面','片尾悄悄多了个彩蛋。有人专门倒回去，把前后两段听了个遍。',{stress:2,edit:.4,fans:270},s=>s.stress<85&&s.edit>=5,'study']
    ]
  },
  {
    id:'ePace', title:'借你的耳朵用一下', where:'语音通话', repeat:true,
    when:s=>s.flags.dating,
    body:'周予安下班路上打来电话。听筒里有自行车铃声和树叶被风吹动的声音。\n「今天你想听我说，还是我听你说？」',
    choices:[
      ['问他今天哪一刻最想下班','他从洗不完的锅说到比自己早下班的店猫。最后听筒里只剩两个人的笑声。',{zhou:2,trust:2,mood:2},null,'love'],
      ['选今天最喜欢的一件小事讲给他听','他听得很仔细。挂断前，还把你讲到一半忘掉的那个名字想了起来。',{spark:2,bond:1,mood:3},null,'enjoy']
    ]
  },
  {
    id:'eLine', title:'长队拐了个弯', where:'校门外小吃街', repeat:true,
    body:'同一条巷子口，两家店的队伍挤在了一起。排队的人也分不清自己究竟在等什么。你闻到一股刚烤过的芝麻味。',
    choices:[
      ['顺着香味找源头','香气来自后巷一家磨芝麻酱的小铺。店主晃了晃铁锅，教你认出刚刚好的火候。',{taste:.4,cook:.2,stress:1},null,'enjoy'],
      ['问问排在最前面的人','有人等烧饼，有人取快递。你顺手让两条队伍分了家，过路的同学也能进巷子了。',{mood:2},null,'friends'],
      ['问过店家，拍一条寻味短片','镜头从两条长队的交点穿过去，最后停在盛满芝麻的铁锅上。有人在评论区认出了童年的老铺。',{fans:620,taste:.3,photo:.3,stress:2},s=>s.flags.channel&&s.greed>=65&&s.photo>=5,'career']
    ]
  }
];

;
// Short memories tied to actual actions. These consume no random numbers.
function memoryLine(s,log){
 const stories={
 class:['你终于在图书馆找到一个靠窗又有插座的位置。','翻开笔记本，昨天看不懂的那段话今天只剩两个问号了。'],
 workout:['跑道上有只不紧不慢的橘猫。你绕了一圈，它连姿势都没换。','最后一圈正好碰到若曦收操。她倒着走，陪你到了终点。'],
 review:['你把今天的要点写成三句话，夹在学生证背后。','课件右下角居然标着老师上课提到的那家小店。'],
 dinner:['上菜时谁都没碰筷子，等你按下快门。可可说这是全寝室最默契的时刻。','最先到的若曦总是把靠里的座位留给雨眠。','散场时谁都没急着走，四双鞋停在路灯下又聊了二十分钟。'],
 cafe:['可可拿吸管敲了敲杯子。「下次找家背景音乐没这么响的，我想听你说话。」','你俩轮流描述第一口的味道，最后一致把「像小时候」写进了备忘录。'],
 home:['你在片尾字幕里看见熟悉的街名，倒回去确认了三遍。','明明说好只看一集，片尾又冒出了一个失散多年的妹妹。','你关掉了自动连播。十秒后又很诚实地点了下一集。'],
 partner:['片尾字幕开始滚动，予安才发现你一直攥着他的袖子。','予安赌自己能猜出结局。看到最后，连男主是谁他都猜错了。','两个人各选了一部想看的电影，最后重看了第一次约会那天拍的短片。'],
 cook:['予安负责刀工，你负责把火关小。他夸你今天这一步做得恰到好处。','你把调味的过程录了下来，回放时才发现予安一直在对镜头做鬼脸。','锅里响起第一声油花，予安问你今天想先讲哪一件事。'],
 date:['你们沿着河堤走到路灯亮起来。回去时，他特意把步子放得比你慢一点。','路过自动拍照亭，予安比了个很土的剪刀手。你说这张绝对要留着。'],
 talk:['雨眠摘下一边耳机递给你。她昨天新录的声音，是校门口下雨时的车铃。','今天雨眠主动讲了一个笑话。你笑了半天，她脸红到耳朵尖。'],
 walk:['若曦趁你没注意，又带着你绕了一次小花园。','若曦指给你看跑道旁那棵像西兰花的树。'],
 friends:['门缝底下塞着四份电影票根。可可说是她新发明的书签。','四个人的合影还在书架上，有人给照片里的每个人都画了顶小帽子。'],
 photo:['照片里最有意思的是玻璃上的倒影。镜头外有人在追一顶帽子。','今天拍了二十几张，最喜欢的是一把靠在长椅上的透明伞。'],
 job:['你已经认得常客要喝什么。今天那位阿姨说，还是你打的奶泡最好看。','交班前你在围裙口袋里摸到一张写着「谢谢」的收据。'],
 family:['妈妈问你有没有吃饭。等你说完今天的菜名，她才提起自己的新爱好。','爸爸把手机拿远了点，好让你看清阳台上第一朵花。'],
 travel:['海边的风把头发吹得一团乱。你在回程车上挑出了今天最喜欢的照片。','退潮后沙滩上全是小脚印，一排往海里，一排往家走。']
 };
 const keys=runKeys821(log.keys).filter(k=>stories[k]);if(!keys.length)return '';
 let k=keys[(s.seed>>>4)%keys.length],a=stories[k];
 return a[((s.habit[k]|0)+dow(s.date))%a.length]
}


;
// 南川，九月。对白与玩家选项分开存放，回看时不会再执行 fx。
function commonStories(){
 const dorm='306 全员到齐';
 function chapter(day,slot,id,title,where,body,lines,options,chat,contact){
  const choices=options.map(([caption,result,effect,goal,points])=>[caption,result,effect,null,goal,points]);
  return {date:'2026-09-'+String(day).padStart(2,'0'),slot,id,title,where,body,lines,choices,
   answers(s,i){const a=options[i][5];return typeof a==='function'?a(s):a;},
   ...(chat?{chat,contact}:{})};
 }
 return [
 chapter(1,1,'common01','第一次走进南川','南川大学正门','报到才十分钟，就有人认出了高中那张照片。',s=>[
  ['','九月一日，南川大学。我十八岁，一个人，带着一只在车站坏了半边轮子的行李箱。'],
  ['','白衬衫贴着后背。每走三步，箱子就要往左拐一次，冲着树荫底下去。'],
  ['me','早知道就少带两件衣服了。'],
  ['mom','到学校了吗？记得先去宿舍收拾东西。中午好好吃饭，别嫌麻烦。'],
  ['','我把格裙上坐出来的褶子抚平，正想拍张校门的照片报平安，一把小黄伞递到了头顶。'],
  ['新生','学姐，女生宿舍怎么走呀？'],
  ['me','啊？我也刚到。怎么就成学姐了？'],
  ['新生','因为你看起来特别……'],
  ['qing','漂亮？'],
  ['','一个盘着低发髻的女生扶住了又要开溜的箱子。浅蓝色西装前，志愿者证还在晃。'],
  ['qing','女生宿舍，顺着香樟路走到底。我是学生会的许清妍，来，先在这儿签个名。'],
  ['me','新闻系，夏知晴。这个晴。'],
  ['qing','夏知晴？等一下。'],
  ['','她在手机里翻了一会儿。塑胶跑道，蓝天，我在接力区回过头，一只手还举在半空。'],
  ['qing','去年高中运动会这张，传到我们班群里，好多人都拿来当过头像。原来你也来南川了。'],
  ['','昨晚还在想，到了一个谁都不认识我的地方，第一句话要怎么介绍自己。'],
  ['','进校门才十分钟，那张照片就又跑到了我前面。']
 ],[
  ['是我呀。学姐，南川哪家食堂最好吃？','清妍翻过地图，在空白处给我画了一条通往食堂的小路。',{flag:'newStart',mood:2},'enjoy',{A:2},[
   ['qing','那得先问问你，第一顿想吃甜的还是咸的？'],
   ['me','这题我会。糖醋小排，两边都沾！'],
   ['','她把地图翻过来，从宿舍楼画了一条歪歪扭扭的线，一直画到二食堂的糖醋小排。'],
   ['qing','近路。一般人我可不告诉她。']]],
  ['本人和照片比起来怎么样？帮我拍张新头像呗。','清妍加了我的微信，发来的第一条是两秒的语音。',{flag:'qingFocus',camera:.3,qing:5},'career',{B:2},[
   ['qing','站树荫底下吧。至于哪张好看，你确定要我在这儿说？'],
   ['me','那私下说。扫我？'],
   ['','我按她的手势侧过身，试了两次才没眯眼。走出好几步，手机震了一下。新头像下面还有条语音。'],
   ['qing','本人更好看。这句话我只说一次。']]],
  ['那场接力我拿了奖。学姐，校队还招人吗？','清妍替我圈出校田径队招新的日期。',{flag:'oldRunner',mood:3},'fit',{C:2},[
   ['qing','怎么没人把这个也写上去？跑的哪一棒？'],
   ['me','最后一棒。照片里回头是在等队友。我们那天破了校纪录。'],
   ['','说到最后十米，我下意识攥紧了空出来的那只手。'],
   ['qing','操场从东门进。校队招新，日期我帮你圈上了。']]],
  ['能把原帖发我吗？我想查查拍这张照片的人是谁。','清妍把旧帖地址传给了我。最早的那条转发没有署名。',{flag:'photoAuthor',major:1},'study',{D:2},[
   ['qing','你也不知道？我以为是你们学校请的摄影师。'],
   ['me','我问过老师。学校摄影队都站在终点，这张是从弯道外边拍的。'],
   ['qing','旧帖发你了。找到了，替我问问那天还拍了谁。'],
   ['','我翻到最早一条转发，没找到署名，又把照片放到最大。画面左下角，露着半截很旧的红色相机带。']]]
 ]),
 chapter(1,3,'firstTable','四个人的第一张合照','女生宿舍 306','倒计时还剩三秒，行李箱自己跑了。',s=>[
  ['','门牌上写着 306。我推开门，一只粉拖鞋迎面飞来。'],
  ['ke','当心！'],
  ['','拖鞋啪嗒一声落在行李箱上。一个穿着黄毛衣背心的女孩从床边探出头，短卷发上的小黄花跟着晃了晃。'],
  ['ke','对不起对不起。我叫唐可可。我在研究一个不用弯腰就能把拖鞋穿上的办法。'],
  ['mian','试了七次了。'],
  ['ruo','八次。上次飞进我床底下，你没看见。'],
  ['','绿开衫的女孩推推眼镜，摘下一边耳机。她叫陈雨眠。高马尾的女孩正挽起运动外套的袖子，往床底下捞另一只拖鞋。她叫林若曦。'],
  ['','若曦的桌下摆着三双跑鞋、一副哑铃。可可的桌下，满满一箱吃的，也码得整整齐齐。'],
  ['me','我是夏知晴。以后……开门之前，我会先敲一下。'],
  ['ke','好，齐了！拍一张，四年后咱们在这儿再拍一张，一人一个位置，谁都别换。'],
  ['','可可把手机靠在我的行李箱拉杆上。十秒倒计时。我刚挤进画面，想起一件特别要紧的事。'],
  ['me','那个，我的箱子……'],
  ['','三。箱子往左拐了。'],
  ['ruo','手机！'],
  ['','咔嚓。四只手从四个方向伸向镜头，可可嘴里还叼着半块没咽下去的饼干。'],
  ['','我第一次听见雨眠笑。她笑得要靠着桌子，耳机都挂到了下巴底下。'],
  ['mian','等一下，照片能发我一张吗？还有……能不能别把我的脸发到网上？']
 ],[
  ['放心，雨眠。原图只发咱们寝室群。','雨眠挑中了未来的聊天背景。可可提议建个四人寝室群。',{flags:['foursome','privatePic'],mian:6},'friends',{},[
   ['mian','我想拿它当聊天背景。你们看，把气泡放到可可嘴边……'],
   ['me','就像那半块饼干在说话。'],
   ['','可可低头看了看自己的手机，又抬头看了看我们。'],
   ['ke','哎，饼干都说上话了，咱们还没加微信呢！来，建个寝室群，照片只传给咱们四个。']]],
  ['可可，咱们再演一遍？雨眠掌镜，发不发大家一起定。','雨眠让我们三个人重演了一次抢救手机的现场。',{flags:['foursome','groupPic'],ke:4,mian:2},'friends',{},[
   ['mian','那……能听我指挥吗？知晴，你再往左边挪一点点。'],
   ['ke','饼干还要吗？我能再贡献一块。'],
   ['','这回箱子没动，倒是我们三个笑得东倒西歪。'],
   ['','雨眠举起手机，我们三个脑袋挤在她肩膀上，谁也看不全。'],
   ['ke','别挤啦，咱们先加个微信，建个群传照片吧。等四个人都说可以，咱们再往外发。']]],
  ['若曦，咱们印四张拍立得，背面互写第一印象吧。','四张相纸背面都写上了同一个日期，四年后的今天。',{flags:['foursome','paperPic'],ruo:5,ke:1},'friends',{},[
   ['ruo','别甩。平放，等它自己显出来。'],
   ['','四张脸在白纸上一点点浮起来。我们轮流在相纸背面写下对彼此的第一印象，又约好四年后的今天再拍一次。'],
   ['me','谁在我这张背后写的「笑点很低」？'],
   ['ruo','我。你现在又在笑。'],
   ['ke','等等，我也想看你们那三张背面写了什么！'],
   ['ke','咱们加个微信，建个群，把正反面都拍下来互相传一下吧。']]],
  ['只截下四只手给大家看看。都点头，再投新生相册？','雨眠替我调平画面。可可想把原图留给我们四个。',{flags:['foursome','handsPic'],ke:2,ruo:2,mian:2},'friends',{},[
   ['mian','可以。右边多留一点，可可手里的饼干要留住。'],
   ['ruo','要是编辑问这四个人在抢什么呢？'],
   ['ke','抢救咱们寝室第一笔共同财产。我的手机。'],
   ['','四个人凑在屏幕前挨个确认。雨眠点了头，可可才把裁好的那张加进投稿邮件。'],
   ['ke','咱们加个微信，建个群传照片吧。原图留给自己，投稿就用四只手那张。']]]
 ]),
 chapter(1,5,'common03','今天不用算了吧','大学路甜品店','新生第二份半价。可可已经把菜单发进了群里。',s=>[
  ['ke','[照片] 新生凭录取通知书，甜品第二份半价！'],
  ['ke','各位，咱们是不是刚好四个人？'],
  ['ruo','你才吃完晚饭。'],
  ['ke','所以才有资格吃饭后甜点啊。'],
  ['me','菜单发全了吗？怎么没看到最后一页的热量表。'],
  ['ruo','我比赛前才看那个。你也要比赛？'],
  ['me','习惯了。高中老有活动要上镜，我妈就让我点单前翻翻。'],
  ['mian','今天第一天。喜欢什么点什么吧。'],
  ['ke','我在柜台啦，报名字！']
 ],[
  ['焦糖千层，我要一整块。','可可给我们俩起了个名字，甜品探索小组。',{flag:'sweetPair',cash:-32,mood:5,greed:.5,ke:5,full:15},'enjoy',{A:2},[
   ['ke','[照片] 你的那块有个特别脆的角，我让她给你留了。'],
   ['me','好吃……真的好好吃。'],
   ['ke','我宣布，南川甜品探索小组今天成立！'],
   ['mian','成员几人？'],['ke','目前两人，但前景广阔。']]],
  ['点两份，咱们四个分着尝？','四把叉子在同一块千层蛋糕上划出了四片大小不一的地盘。',{flag:'sharedCake',cash:-16,mood:3,full:8},'friends',{},[
   ['ruo','同意。我拿四把叉子。'],['ke','[照片] 先说好，哪个人画的分界线这么歪？'],
   ['mian','你。视频为证。']]],
  ['帮我带杯果茶。若曦，明早跑步带我一个？','若曦把清晨开门的那家早餐店发给了我。',{flag:'earlyTea',cash:-12,ruo:3,full:4},'fit',{C:1},[
   ['ke','收到，果茶。'],['ruo','[位置] 东门豆浆铺。六点半就开。'],
   ['ruo','六点操场见。跑完咱俩去占座。']]],
  ['我分半块。先让我拍张特写，给这家店写个小评！','千层边上的糖壳在镜头里亮了起来。',{flag:'foodPhoto',cash:-16,photo:.3,taste:.2,full:8},'study',{A:1,D:1},[
   ['ke','给你三十秒，我的叉子很难管住。'],
   ['me','[照片] 糖壳敲起来脆，底下的奶油有点苦，刚好解腻。旁边那把等不及的小叉子是可可的。'],
   ['mian','等我存完这张，借我当壁纸。']]]
 ],dorm,'306'),
 chapter(2,4,'namePhoto','第一份摄影作业','新闻楼天台','王老师给出题目。天黑前只剩十分钟。',s=>[
  ['wang','[照片] 今天的题目写在黑板上了。「有人在等你」。'],
  ['wang','只交一张，不能摆拍，不写说明。拍人要先征得同意。'],
  ['me','老师，我在新闻楼顶上。楼下有个端布丁的学长，每过来一个人他就抬一次头。'],
  ['me','对面有个等朋友的女生，借橱窗整理了三次刘海。'],
  ['me','操场上，室友在起跑线等发令。长椅上还有个阿姨，身边摆着两杯水。'],
  ['wang','你这就已经拿了四张回来。'],
  ['me','电池剩一格了，天也快黑了。哪张更切题呀？'],
  ['wang','十分钟后就看不清了。你最舍不得错过哪一张？']
 ],[
  ['想拍端布丁的学长，等有人喊他名字的那一刻。','07 号布丁和周予安一起回了头。定时拍下的第二张叫《慢了半步》。',{flags:['met','photoPair'],zhou:15,photo:.5,taste:.2},'love',{A:2},[
   ['me','[照片] 《听见名字》。美食社的周予安。那杯焦糖布丁上写着 07。'],
   ['me','拍之前约好只交课堂。还说前六份都失败了。等我吃完才说是开玩笑的。'],
   ['wang','他在看你？'],
   ['me','嗯，他问我是不是眨眼了，还说要拿定时快门拍张合影。'],
   ['me','结果慢了半步没坐稳，我去扶他，两个人都笑得低下了头。那张叫《慢了半步》，我们自己留着。']]],
  ['问问橱窗边的女生能不能拍她。交完作业，换她拍我。','朋友刚进画面，她就忘了整理刘海。',{flag:'portraitPic',camera:.3,photo:.3},'career',{B:2},[
   ['me','[照片] 《等到你了》。她点头后我就一直等着。她朋友一来，她就把刘海全撩上去了。'],
   ['wang','玻璃里还有半张笑脸。看见没？'],
   ['me','啊，那是我。原来我按快门的时候也在笑。'],
   ['me','作业交完，换我站到橱窗前，试了好几个姿势，她才说这回自然了。她还问我愿不愿去清妍学姐的宣传部试试。']]],
  ['我去拍若曦起跑。想赶在枪响之前。','照片里，若曦的指尖还抵着起跑线。',{flag:'startLine',ruo:6,photo:.5},'fit',{C:1,D:1},[
   ['me','[照片] 《预备》。若曦让我拍的。她的指尖把跑道上的一小粒胶都压扁了。'],
   ['wang','你也跑过？知道该看手。'],
   ['me','跑过。其实等枪的那一小会儿，才最让人紧张。若曦看了预览，说想洗一张夹进训练日记。']]],
  ['我想问问那位阿姨，第二杯水是给谁的。','阿姨挪开保温杯，给来接她下班的人腾了个位置。',{flag:'benchCups',photo:.5,major:2},'study',{D:2},[
   ['me','[照片] 《长椅上的两杯水》。拍前先问过阿姨了。她说每天收工，她爱人都来接她。'],
   ['me','人还没出现，她就把杯子挪到旁边了。'],
   ['wang','她怎么知道人到了？'],
   ['me','听自行车的响儿。那辆车链条有点松。']]]
 ],'王老师','wang'),
 chapter(3,0,'breakfastNote','七点四十的消息','周家小馆','七点四十，一张早餐照片把寝室群叫醒了。',s=>[
  ['ke','[照片] 厚蛋烧三明治两个，角落还有一杯写着 08 的布丁。'],
  ...(s.flags.met?[
   ['ke','知晴，看看私信！美食社的学长以为你还睡着，托我叫你。'],
   ['me','[聊天记录] 周予安说他妈妈看了昨天的照片，非让他给我带两个三明治。'],
   ['me','怎么已经做到 08 号了。'],
   ['ke','你平时这个点醒来，表情可没这么好。']
  ]:[
   ['ke','美食社在东门周家小馆搞早餐试吃。免费！'],
   ['ke','[名片] 周予安，大二。这家店就是他家开的。'],
   ['mian','你昨晚是几点进的美食社？'],
   ['ke','我还没进呢。群公告上的电话，我直接打了。']
  ]),
  ['ke','学长说可以去店里，也可以帮忙带。知晴怎么说？']
 ],[
  ['去小馆一起吃吧。顺便请学长教我做厚蛋烧。','周妈妈听到铃响，脱口而出一句「回来啦」。',{flags:['met','bellStory'],zhou:10,cook:.3,mood:4},'love',{A:2},[
   ['ke','他说靠窗的位子空着。'],
   ['me','[语音转文字] 我刚一推门，铃叮咚一响，阿姨就喊回来啦。抬头一看，哎呀，认错人了。'],
   ['me','周予安说妈这是我同学，阿姨就哦了好长一声，让他忙自己的去。'],
   ['ke','他的事情具体指？'],
   ['me','现在是教我怎么把蛋卷得四四方方。门铃是从他小学放学那会儿就挂着的。']]],
  ['我直接给他发微信，麻烦留一份，晚点自己去拿。','冰箱里有一杯写着我名字的 09 号布丁。',{flags:['met','savedBreakfast','pudding09'],zhou:5},'friends',{},[
   ['ke','名片推你啦，报我的名字。'],['me','报完了。他说你那份已经给你装双倍了。'],
   ['me','[照片] 他刚发来的，冰箱第二层。09 号布丁，便签上写着我的名字。'],
   ['mian','我看看。怎么你的那份还有名字。']]],
  ['不用留啦，我先跑一圈，回来吃食堂。','若曦在食堂靠窗的位置给我留了座。',{flag:'breakfastPlan',sport:1,ruo:2,stress:-1},'fit',{C:2},[
   ['ruo','我快跑完了。二食堂等你？'],['me','好，先帮我占个座。'],
   ['me','跑完了！靠窗那个朝我挥手的是你吧？'],['ke','那你们也给我留个座。我可以带三明治去吃。']]],
  ['帮我问问，能去拍他们店里的早晨吗？','从开门到第一盘三明治端上桌，刚好三分半钟。',{flags:['met','morningShop'],zhou:4,photo:.4,major:1},'study',{D:2},[
   ['ke','他同意啦，说你快来，第一锅刚开火。'],
   ['me','[照片] 周予安掀锅盖的那一秒，整块玻璃都白了。'],
   ['mian','这张留好。空白那块刚好可以放片名。']]]
 ],dorm,'306'),
 chapter(4,5,'common06','新生群里的照片','南川校园论坛','开学第四天，一张报到照被转进了新生群。',s=>[
  ['ke','知晴！你上学校论坛了！'],
  ['me','我又干什么了？'],
  ['ke','什么都没干，所以才离谱！'],
  ['ke','[截图] 今年新闻系的新生也太漂亮了吧？  浏览 2,381  ·  回复 126'],
  ['ke','[截图]「跟我一所高中，运动会那张就是她。」「跟许清妍比呢？」「又开始比了，人家知道吗？」'],
  ['me','这张是我在校门口签字的时候拍的吧。怎么连我哪个系都写出来了。'],
  ...(s.flags.privatePic?[['mian','说好了合影只留群里，我们都没往外发。']]:[]),
  ['me','说实话，看见前两句有点高兴。往下划就有点不敢看了。'],
  ['mian','要我帮你找版主吗？']
 ],[
  ['先不看了。可可，咱俩挑挑明天要去吃的店？','可可很快把论坛截图顶出了聊天窗口。',{flag:'snackChat',mood:3,ke:4},'enjoy',{A:1},[
   ['ke','[图片] 鲜虾馄饨。'],['ke','[图片] 葱油拌面。'],['ke','[图片] 照烧鸡肉饭团，不放葱。我记得！'],
   ['mian','谢谢。现在屏幕上已经看不到那张截图了。']]],
  ['我自己发一张喜欢的吧，顺便介绍一下。','我发了张自己选的照片，收到了清妍的私信。',{flag:'forumPost',fame:6,qing:4},'career',{B:2},[
   ['me','[截图] 大家好，我是夏知晴。那天在研究行李箱怎么修。修好了，谢谢关心。'],
   ['ke','我投行李箱一票。'],
   ['me','清妍学姐给我发消息了。她问我有没有兴趣去宣传部拍迎新视频。']]],
  ['帮我找下版主吧。我想请楼主把照片撤掉。','帖子撤了。雨眠把联系版主的方法置顶在群里。',{flag:'forumDown',mian:4,stress:-3},'friends',{},[
   ['mian','[名片] 联系这个就行，不用解释理由。'],
   ['me','撤掉了。楼主说没想过我能看见，跟我道歉了。'],
   ['mian','好。下次谁遇到这种事，也可以来找我。']]],
  ['雨眠，能帮我找找高中那张照片最早是谁发的吗？','一条旧帖里留下了老街冲印店的名字。',{flag:'firstAuthor',major:2,mian:3},'study',{D:2},s=>[
   ['mian',s.flags.photoAuthor?'把清妍发给你的旧帖转我一下。':'你还有最早存的那个版本吗？发原图给我。'],
   ['me','[图片] 左下角有截红带子的这张。'],
   ['mian','找到了。最早那条写着「在老街冲印店看见的样片，谁认识这个女生？」'],
   ['mian','奇怪，样片上的人是你，怎么没人提拍照的人。']]]
 ],dorm,'306'),
 chapter(5,5,'ferryDate','末班渡轮还剩八分钟','南川渡口','渡轮快开了。长椅上多出来一只温热的鸡肉饭团。',s=>[
  ['','我举着相机追了半条江堤的晚霞。等我放下相机，上一班渡轮的尾灯已经小得像两粒盐。'],
  ['','售票窗里啪地翻过一块小木牌。末班，还剩八分钟。'],
  ...(s.flags.met?[
   ['zhou','摄影师，这张票是你的吗？'],
   ['','周予安一脚踩住被风吹走的船票，弯腰把它捡起来，拿围裙的边角蹭了蹭上面的灰。'],
   ['me','谢谢。你怎么也在这儿？'],
   ['zhou','替家里送餐。刚才看你跑那么快，以为你要赶船，跟着跑了半天。'],
   ['me','那怎么不叫我？'],
   ['zhou','你看起来快拍到了。']
  ]:[
   ['','江风把我的票吹到一个系着围裙的男生脚边。他蹲下去捡，胸前的美食社挂牌翻了过来。'],
   ['me','周……予安？'],
   ['zhou','嗯？'],
   ['me','我是唐可可的室友，夏知晴。见过群里那张早餐照片，刚才看见你的名字了。'],
   ['zhou','哦！替你问了三遍「试吃能不能吃饱」的那位说的就是你啊。'],
   ['me','那三遍，我怀疑都是她替自己问的。'],
   ['','他笑着把船票递还给我。第一次正式认识周予安，我手里攥着一张被他踩了半个鞋印的票。']
  ]),
  ['','肚子很不凑巧地响了一声。他把外卖包搁到长椅上，从最里面摸出两个纸包。'],
  ['zhou','鸡肉饭团。照烧的，这个没放葱。'],
  ['me','这也是要送的吗？'],
  ['zhou','嗯，给明天早上的我。'],
  ['me','那明天早上的你怎么办？'],
  ['zhou','再做两个呗。'],
  ['','饭团还有一点温度。我咬到里面那块煎得焦焦的鸡肉，忽然想起来。'],
  ['me','你怎么知道我喜欢吃这个？'],
  ['zhou',s.flags.bellStory?'那天在我家店里，你翻菜单，翻到这一页又翻回来两次。':s.flags.snackChat?'可可把菜单发给我了。她在这一行打了三个星，还写了你的名字。':'可可问我照烧饭团能不能单做一份不放葱的。说她室友很喜欢。'],
  ['','以前总有人记得我上台要穿多大的裙子，拍照时哪边脸好看。很少有人记得我爱吃什么。'],
  ['','检票口的铁链哗啦一声拉开了。他把剩下那个饭团分成两半，较大的那半朝我递过来。']
 ],[
  ['鸡肉边上焦焦的，真香。以后还能来试吃吗？','我收好了两张船票。晚上十点十六分，予安又发来一条消息。',{flags:['met','ferry','slowDate'],zhou:12,taste:.3,mood:5},'love',{A:2},[
   ['zhou','可以。规矩就一条，不喜欢要说。'],
   ['me','那我先说一句。这个我还想再吃半个。'],
   ['','他把自己手里那半个也递了过来。船靠岸的时候，我把两张票夹进相机包。'],
   ['','晚上十点十六分。'],
   ['zhou','到寝室了吗？'],
   ['zhou','还有，明天早餐想吃什么？']]],
  ['下次换我请你。你喜欢吃什么？','我欠周予安一碗小馄饨，凭两张船票兑现。',{flags:['met','ferry','slowDate'],zhou:7},'friends',{},[
   ['zhou','校门口那家小馄饨。多放虾皮，少放醋。'],
   ['me','就这？那可得给我开个收据。'],
   ['','他把两张船票叠在一起，在背面写下「小馄饨一碗」。我小心地把它们夹进相机包。'],
   ['','晚上十点十六分。'],
   ['zhou','到寝室了吗？'],
   ['zhou','刚才忘了问，你明天早餐想吃什么？']]],
  ['下船以后，陪我沿江走一段吧。','从码头走回学校要三千八百步。我们走了四千一百步。',{flags:['met','ferry','riverWalk'],zhou:6,sport:.5,stress:-3},'fit',{C:1},[
   ['zhou','可以。上次我数过，三千八百步就能到。'],
   ['','我们绕过夜跑的人群，沿着江岸走到学校。手机上是四千一百步。'],
   ['me','你上次走的哪条路？'],
   ['zhou','同一条。可能今天步子迈小了点。'],
   ['','我把两张票夹进相机包。总觉得以后还会想起这多出来的三百步。']]],
  ['能让我录一会儿吗？我想给渡口做篇声音日记。','船笛、江水和一声很轻的笑，我都留了下来。',{flags:['met','ferry','ferryAudio'],zhou:3,major:1},'study',{D:2},[
   ['','他点点头，连剥饭团包装纸的动作都停在了半空。'],
   ['','江水轻轻拍着船舷，背后有人拖着小车过跳板。一声长笛。接着，是我的肚子又响了一声。'],
   ['zhou','噗。对不起，这段能剪掉吗？'],
   ['me','不剪了。以后听到这里，我就知道那天是跟谁一起坐的船。'],
   ['','我把两张票夹进相机包。文件名里写了两个名字。']]]
 ]),
 chapter(7,0,'common08','早晨六点的操场','田径场','若曦发来一张清晨的终点线。',s=>[
  ['ruo','[照片] 六点整，今天的终点线。'],
  ['ruo','今天第六天了。总算有室友陪我跑完最后一圈！'],
  ['me','我就是想看看每天这个点起来的人都在想什么。'],
  ['ruo','所以最后一个直道你突然加速，把我超了？'],
  ['me',s.flags.oldRunner?'接力赛跑最后一棒的毛病，前面有人就想追。':'以前练过接力。听见后面有脚步声，腿自己就动了。'],
  ['ruo','后来怎么不练了？'],
  ['me','主持、礼仪、拍宣传照，排着排着就把训练的时间排没了。'],
  ['ruo','刚才你跑起来的时候，好像比照片里开心。'],
  ['ruo','明早还来吗？']
 ],[
  ['偶尔来。今天先带我去尝尝东门那家早餐？','若曦把东门早餐铺的隐藏菜单告诉了我。',{flag:'morningRun',ruo:3,mood:3,taste:.1},'enjoy',{A:1},[
   ['ruo','东门。跟老板说要刚出锅的咸豆花，加一勺脆萝卜。'],['me','[照片] 萝卜脆，豆花嫩，再加一点辣油就完美了。']]],
  ['来呀。你看我上镜总耸肩，能教我怎么放松吗？','若曦拿手机帮我试了两个机位，这回我总算放下了肩膀。',{flag:'keepFit',camera:.2,ruo:2,stress:-2},'career',{B:2},[
   ['ruo','拿毛巾往后拉，再慢慢松开。'],['me','[照片] 按你说的试了试，这张呢？'],['ruo','这回肩膀放下来了。明天把毛巾也带上。']]],
  ['明天也叫上我。趁现在，再比一趟一百米？','我的手机里多了一个清晨五点五十的闹钟。',{flag:'trainingDate',ruo:8,sport:2,discipline:.5,stress:2},'fit',{C:2},[
   ['ruo','五点五十，楼下等。'],['ruo','[视频] 刚跑完这一趟，我只赢你半步。先说好，明天我会认真跑。'],
   ['me','[截图] 闹钟已设。名字叫赢林若曦。']]],
  ['我想拍《清晨六点》。先拍跑道，明天再跟你拍一组？','若曦给我的取景清单补上了每天来画线的师傅。',{flag:'dawnPic',ruo:4,photo:.4},'study',{D:2},[
   ['me','[照片] 第一张。跑道上这条线怎么每天都这么白？'],
   ['ruo','那你明天得再早一点。'],
   ['ruo','五点半，师傅推着石灰车从这头走到那头。从来没人给他拍过照。']]]
 ],'林若曦','ruo'),
 chapter(9,3,'common09','这是你拍的吗','新闻楼摄影教室','王老师在作业里挑出了一张照片。',s=>[
  ['wang','[图片] '+(s.flags.photoPair?'《听见名字》':s.flags.portraitPic?'《等到你了》':s.flags.startLine?'《预备》':'《长椅上的两杯水》')],
  ['wang','这是你拍的吗？'],
  ['me','嗯。老师，哪里要改吗？'],
  ['wang',s.flags.photoPair?'很少有人拍得出听见自己名字那一刻的表情。眼神先动，嘴角晚了一点。':s.flags.portraitPic?'第一眼只觉得这姑娘漂亮。再看一眼，才发现玻璃里有人也在跟着她笑。':s.flags.startLine?'明明是张静止的照片，看着看着，耳朵里倒像响了一声枪。':'你肯等第二个人来，这张照片才有了意思。'],
  ['wang','校刊摄影组还缺一个人。要不要试试？'],
  ['me','我才上了几天课，也可以吗？'],
  ['wang','又没说要招个有三年工作经验的应届毕业生。'],
  ['wang','校园里好多人，做了四年的事也没一个观众。你会想把镜头对准谁？']
 ],[
  ['想做食堂专栏。我能先申请采访后厨的师傅吗？','王老师把一张食堂后厨的采访申请表发给了我。',{flag:'foodColumn',wang:3,major:1},'enjoy',{A:1,D:1},[
   ['wang','[文件] 二食堂后厨采访申请表。'],['me','[文件] 填好了！我想从师傅们的第一顿饭问起。'],['wang','问问做糖醋小排的师傅，每天第一块出锅的小排给谁尝。']]],
  ['我想拍校园穿搭，也想试试自己站在镜头前。','第一次拍摄练习从交换相机开始。',{flag:'fashionColumn',camera:.3,photo:.3,wang:2},'career',{B:2},[
   ['wang','两人一组，拍到一半交换相机。'],
   ['wang','站到那头，才知道摄影师说的「自然一点」有多难办。'],['me','[组图] 我们交换相机试完了。她让我假装赶八点的课，那张最自然。']]],
  ['我想跟拍校队。先找队员聊聊训练，再列拍摄清单。','若曦把一张被汗水洇开的训练表发给了我。',{flag:'teamPhoto',ruo:3,major:1,wang:2},'fit',{C:1,D:1},[
   ['wang','可以。最要紧的是没比赛那几天，你还肯不肯去。'],
   ['me','[照片] 已经找室友要到训练表啦。她说最上面糊掉的两个字是休息。我把这天也列进清单了。']]],
  ['想跟您去老街采访。我先写份提纲，您帮我看看？','校刊的实习采访证上，多了我的名字。',{flag:'traineePress',wang:7,major:2},'study',{D:2},[
   ['wang','[图片] 实习采访证。核对下名字。'],
   ['me','夏知晴，没写错。谢谢老师！[文件] 老街采访提纲，第一问是「在这条街上，您最想给谁留张照片？」'],
   ['wang','先别谢。第一次去老街，得替我提一下午脚架。']]]
 ],'王老师','wang'),
 chapter(12,5,'common10','第一次没有人催我睡觉','女生宿舍 306','周六深夜，寝室群里闪出一张外卖拼单。',s=>[
  ['ke','[拼单] 还有七分钟打烊。谁吃炸鸡？'],
  ['ruo','没有人。'],
  ['mian','什么口味？'],
  ['ke','蒜香和蜂蜜芥末，双拼。'],
  ['mian','那我要两块。'],
  ['ruo','……'],
  ['me','都十一点二十了。高中这个点，我妈已经进来关我三次灯了。'],
  ['ke','我第一晚在这儿熬到两点，翻来覆去等人催我睡觉。'],
  ['ke','后来想起来明天是星期天，后天才有课。那你呢，拼不拼？']
 ],[
  ['拼！加杯少冰奶茶，咱俩边吃边追剧。','我第一次在深夜给自己点了一份外卖。',{flag:'firstDelivery',cash:-39,full:22,mood:5,greed:.8,ke:6},'enjoy',{A:2},[
   ['ke','已下单。等会儿来我这儿追剧，耳机分你一边。'],
   ['me','第一集才演完，炸鸡就见底了。怎么感觉像明天要放暑假一样高兴。'],
   ['ke','因为没人替我们规定下一件事该做什么了呀。']]],
  ['我也尝两块吧。雨眠，还睡不着吗？','那一晚，我们在相隔不到两米的床上聊了很久。',{flag:'nightTalk',cash:-10,full:8,mian:4},'friends',{},[
   ['mian','嗯。家里窗户对着火车道。这个点会有一辆货车开过去。'],
   ['mian','以前嫌它吵，来了这儿居然觉得太安静。'],
   ['me','我吃完这两块也睡不着。下次回去录一段吧。我还没听过夜里开过窗边的火车。']]],
  ['我先睡啦。若曦，明早一起去操场跑步？','我把手机扣在枕边，听见对床的闹钟也调到了同一刻。',{flag:'nightRest',discipline:.8,ruo:4},'fit',{C:1},[
   ['ruo','好，起得早的那个负责叫人。'],['ke','我开着小台灯等外卖，保证不出声。'],
   ['ruo','你刚才那句已经念出来了。']]],
  ['别关灯，我想拍张《寝室夜宵》，留在咱们群里。','一盏台灯，四张床，照片里还藏着一只举高的鸡翅。',{flag:'nightPic',photo:.3,mood:2},'study',{},[
   ['ke','需要模特吗？'],['me','需要一只手，帮我把灯举高点。别照到大家的脸。'],
   ['mian','[照片] 拍夜景的人。也留在咱们群里。'],
   ['me','[照片] 《寝室夜宵》。'],['ke','左下角那只鸡翅是我友情出镜。']]]
 ],dorm,'306'),
 chapter(15,3,'oldFinish','没有跑完的那一圈','田径场看台','若曦在最后一圈停了下来。跑道外侧留着一小片脱落的鞋底。',s=>[
  ['','第四圈，若曦在弯道前突然停了。后面的人绕过她，一圈一圈跑远。'],
  ['','我在看台第一排找到她。她正用拇指用力压着鞋尖，手指一松，那道口子就跟着张开。'],
  ['me','脚疼？'],
  ['ruo','脚没事。鞋可能有点。'],
  ['','她想把鞋往座位底下藏。直到我挨着她坐下，才把手机递过来。'],
  ['phone','田径队选拔时间调整至明日下午四时。请各位同学提前到场热身。'],
  ['me','我记得你还有两双。'],
  ['ruo','一双是旧钉鞋，小了。还有一双走路穿，跑弯道会打滑。新鞋周五才到。'],
  ['','她低头把翘起来的鞋底又按了回去。'],
  ['ruo','高二最后一次选拔，也是在这儿。脚踝扭了，我还想跑完最后一圈，结果让人抬出去了。'],
  ['ruo','刚刚那一下，我自己停的。'],
  ['me','嗯。我看见了。'],
  ['ruo','来上大学之前，我爸把家里挂的奖牌全收进柜子了。说省得我每次进门都要想起那一圈。'],
  ['ruo','可我每次一进门，只看见墙上空着那么大一块。'],
  ...(s.flags.startLine?[
   ['','我从书里抽出那张起跑照。照片里，若曦的手指紧紧抵在白线后面。'],
   ['me','一直想给你。这张特别像你。'],
   ['ruo','……那就别让它成为最后一张。']
  ]:[]),
  ...(s.flags.trainingDate?[['ruo','我还等着跟你比下一趟一百米呢。']]:[]),
  ['','她终于把手松开了。我摸了摸口袋里的手机。离明天下午四点，还有一整天。']
 ],[
  ['我问问予安。他给校队送过餐，应该认识人。','我们在器材室的最后一个箱子里找到了合脚的备用跑鞋。',{flags:['ruoPromise','shoeZhou'],zhou:4,ruo:5},'friends',{},[
   ['','电话接通的那一刻，听筒里的声音和看台底下的声音重在了一起。'],
   ['zhou','抬头。左边。再左一点。别给我打电话了，我就站在你面前。'],
   ['','周予安领我们找到了看器材室的师兄。最后一个箱子里，正好有一双合脚的。'],
   ['ruo','明天跑完，我请你们吃饭。'],
   ['zhou','好，几点？'],
   ['ruo','等我跑完。多久都要等。']]],
  ['我找清妍问问，学生会能调到备用鞋吗？','清妍借来三双样鞋，若曦在借用人一栏签了自己的名字。',{flags:['ruoPromise','shoeQing'],qing:4,ruo:5},'friends',{},[
   ['qing','运动品牌上周来办过试穿活动，样鞋还没收走。尺码发我。'],
   ['','二十分钟后，清妍拎着三只鞋盒出现在看台下，借用单上只空着最后一栏。'],
   ['ruo','我自己来签。明天我也会自己拿去还。'],
   ['','她写得很慢，最后那个「曦」字几乎占满了半张纸。']]],
  ['去找教练借一双吧。借到了，我陪你跑。','我们一起越过了那条终点线。若曦说，明天她还要再来一次。',{flags:['ruoPromise','shoeCoach'],ruo:12,sport:2,discipline:.5,stress:2},'fit',{C:2},[
   ['ruo','见了教练让我自己说。你在门口等我一下。'],
   ['','门开了。她把一双训练鞋抱在怀里，朝我挑了挑眉。'],
   ['ruo','慢一点。今天就把剩下那圈补完。'],
   ['','最后一个弯道，她看了我一眼。我们肩并肩跑过去，白线轻轻滑到了身后。'],
   ['ruo','知晴，明天也来吧。我想冲过终点的时候，一抬头就能看见你。']]],
  ['从借鞋这一步开始，我能拍一段你的参赛日记吗？','镜头里，若曦把开胶的旧鞋轻轻并拢，敲响了教练的门。',{flags:['ruoPromise','shoePhoto'],ruo:6,major:2,photo:.3},'study',{D:2},[
   ['ruo','可以。万一明天没选上呢？'],
   ['me','那也给你留一张。要不要给别人看，由你决定。'],
   ['','若曦把旧鞋并排放好，只穿着袜子去敲教练的门。不久，门缝里递出来一双鞋。'],
   ['ruo','这一段也要留。好让我爸看看，这回我自己知道停，也知道去借。']]]
 ]),
 chapter(17,5,'common12','高中同学的来电','苏雨桐的工作间','老同学把镜头转向一屋子的纸箱。',s=>[
  ['su','[照片] 粉衬衫的我，和我刚到的货。最后一排已经快比窗台高了。'],
  ['me','你这是搬家，还是把快递站盘下来了？'],
  ['su','创业。你别笑。'],
  ['su','女装网店，进了第一批样衣。衣服倒是好看，我给它拍完照就像待处理的失物招领。'],
  ['su','最近有空帮我试拍一下吗？先拍一组，发不发等你看过再定。'],
  ['me','怎么想起找我了？'],
  ['su','高中学校每次有活动，都给你安排特别端正的衣服。'],
  ['su','我一直想看看，要是衣架推到你面前，让你自己挑，你会挑哪件。']
 ],[
  ['我来试拍，报酬就定一顿晚饭。店我来挑！','雨桐在试拍预算里郑重加了一项晚饭。',{flag:'mealShoot',su:5,mood:3,biz:.2},'enjoy',{B:1},[
   ['su','[截图] 模特费用，晚饭一顿。'],['su','你看一下，这个小数点后面我应该留几位？'],
   ['me','你把甜点单独列一行就行。']]],
  ['把要求发来吧。我搭一套，先录段试镜给你。','雨桐看完试镜片段，选中了我自己搭的那件衬衫。',{flag:'modelInvite',su:9,camera:.5,style:.4},'career',{B:2},[
   ['su','[文件] 秋季样衣试镜邀请。'],
   ['me','你连邀请函都准备好了？'],
   ['su','嗯。写了一个礼拜，怕你觉得我在开玩笑。'],['me','[视频] 我搭了两身，第二段没看镜头，能用吗？'],['su','就它！白衬衫那段我看了三遍。']]],
  ['有运动系列吗？想试试穿着它跑接力，口袋会不会晃。','雨桐特意留了一套带口袋的运动服。',{flag:'sportShoot',su:5},'fit',{B:1,C:1},[
   ['su','[照片] 这套。口袋是有拉链的，放得下手机。'],
   ['su','你高中跑接力前找人替你拿手机那回，我举着手追了你半个操场。']]],
  ['我来试拍产品图。先用手边的衣服试试光线？','照片上，雨桐用胶带在地板上标出了下午的光。',{flag:'productPhoto',su:6,photo:.4},'study',{},[
   ['su','[照片] 昨天下午四点，床脚到衣架这一条都是太阳。'],
   ['me','[照片] 我在窗边试过了，侧光能看清绒面。你拿胶带贴一下光落在哪儿，明天同一时间再看。'],
   ['su','贴好了。夏老师，现在我那个房间看着像个正经工作室了。']]]
 ],'苏雨桐','su'),
 chapter(20,3,'common13','衣柜里的那套衣服','女生宿舍 306','清妍想补拍报到那天的画面。我翻出了那条学院格裙。',s=>{
  const item=s.closet.find(a=>a.i===39);
  const fit=item?fitInfo(s,item).label:'已收起',d=Math.round((s.weight-startKg979(s))*10)/10;
  return [
   ['me','[转发] 许清妍「迎新视频还差一个镜头。知晴，能穿报到那天的衣服，拖着箱子再走一次吗？」'],
   ['ke','那条学院格裙！我还记得你的箱子往左拐。'],
   ['me','[照片] 报到那天和今天。学院格裙 · '+fit+'。'],
   ...(!item?[['me','那套已经收起来了。我问问清妍换一套行不行。']]:
     fit==='穿不上'?[['me','原来这个尺码现在穿不上了。'],['mian','可以问问清妍有没有能借的，或者换一套你现在喜欢穿的。']]:
     fit==='偏紧'?[['me','扣得上。坐下来腰那儿有点紧。']]:
     fit==='宽松'?[['me','裙腰还有一点空，走起来会跟着晃。']]:[['me','这套现在穿着还挺合身。']]),
   ...(d<=-1?[
    ['ruo','你最近好像清瘦了些。昨天一口气上六楼，气都没怎么喘。'],
    ['me','是谁每次说再跑一圈，过了弯道又说再来一圈的？'],
    ['ruo','……我。']
   ]:d<1?[
    ['me','翻了半天照片，怎么觉得这二十天，我好像没变多少。'],
    ['ke','你看看你的桌子。'],
    ['ke','[照片] 零食、相机、电影票，还有不知道谁喝剩的半杯奶茶。第一天可就只有一串钥匙。']
   ]:d<=3?[
    ['me','和报到那天比，脸好像圆了一点。'],
    ['ke','还有嘴角。跟我一起去吃东西的时候，总是翘着的。'],
    ['me','嗯。最近跟你出去吃饭，确实挺开心的。']
   ]:[
    ['me','两张放一块才发现，脸和身形变化都挺明显。'],
    ['me','我妈刚刚还问，在学校有没有好好吃饭。'],
    ['ke','你怎么回的？'],['me','我说，这个倒是不用担心。']
   ]),
   ['mian','我给这两张建了个成长相册。以后翻回今天，你想在底下看见一句什么话？']
  ];
 },[
  ['「今天这顿饭和这张笑脸，我都想留着。」','可可在相册旁边添了一张我们一起吃饭的照片。',{flags:['growthAlbum','todayMe'],mood:5,ke:4},'enjoy',{A:1},[
   ['ke','[照片] 那我投这张。你在笑，我在努力接住筷子上这颗丸子。'],['me','好，就它了。']]],
  ['「今天这身，换条围巾会不会更搭？」','我把今天的照片发给了雨桐，请她替我看看配色。',{flags:['growthAlbum','newStyle'],style:.5,su:3},'career',{B:2},[
   ['mian','光看一条猜不出来。多换几条，站同一个地方拍。'],
   ['me','我搭了三条围巾，给雨桐发过去了。我俩都挑了那条浅蓝的。']]],
  ['「把晨跑排进下周的作息表，和若曦一起。」','若曦和我把一周的作息表贴到了门后。',{flags:['growthAlbum','newPlan'],discipline:1,ruo:4},'fit',{C:1},[
   ['ruo','我有空白表格。起床时间给你填几点？'],
   ['me','周二、周四六点跑。表贴门后了，你看这样成吗？']]],
  ['「每月同一个角度拍一张，今天就拍第一张定点照。」','雨眠在窗边贴了一小段胶带，用来记住相机的位置。',{flags:['growthAlbum','monthPic'],photo:.5,mian:3},'study',{},[
   ['me','[照片] 机位调好了，第一张定点照归档！'],['mian','[照片] 窗边地上这个小十字别揭。我拿它对机位。'],
   ['mian','四年，四十八张。到时候我帮你剪。']]]
 ],dorm,'306'),
 chapter(22,5,'common14','如果不用考虑别人','306 的阳台','雨眠递来一只耳机。里面是来南川以后，我们每天发出的声音。',(s,leader)=>{
  const f=s.flags,lead=leader||['A','B','C','D'].sort((a,b)=>(s.vn?.points?.[b]||0)-(s.vn?.points?.[a]||0))[0];
  return [
   ['','晾衣绳上挂着刚洗好的床单，风一吹，阳台就成了一间只坐得下两个人的小放映厅。'],
   ['mian','过来。耳机分你一边。'],
   ['','沙，沙，咯噔。沙，沙，咯噔。接着传来「啪」的一声。'],
   ['me','我的箱子？最后那声是……'],
   ['mian','唐可可的拖鞋。报到那天我在试录音笔，刚好录进去了。'],
   ['','接着是食堂窗口刷卡的嘀嘀声，清晨楼道里跑鞋落地的声音，晚自习散场时隔壁教室拖椅子的声音。'],
   ...(f.ferryAudio?[['','江水轻轻拍了两下船舷。我听见一声很轻的笑。'],['me','你把渡口那一段也放进去了？'],['mian','嗯。你说过，听到这里，就知道那天跟谁一起坐的船。']]:[]),
   ...(f.nightTalk?[['','录音里响起一声火车汽笛。'],['mian','我妈在家里窗边录的。你看，隔着耳机听，也没那么吵。']]:[]),
   ['me','你什么时候攒了这么多？'],
   ['mian','想剪一部四年的纪录片。今天刚好缺一段采访。夏知晴同学，能占用你一分钟吗？'],
   ['me','好。要不要坐直一点？'],
   ['mian','别动。就现在这样。'],
   ['','她把录音笔放在我们中间。小红灯亮起来。'],
   ['mian','假如这里没有人认识你。没有人知道你以前是校花，也没有人会评价你现在过得好不好。'],
   ['mian','你最想做什么？'],
   ['me','等一下。这题……有选项吗？'],
   ['mian',{
    A:'我发现，一张桌子坐满了人，大家分着吃东西的时候，你最高兴。最后那口总要问一句，还有谁想吃。',
    B:'别人喊你看镜头，你总说等一下。可只要轮到你自己挑地方、挑衣服，你站到镜头前面，比谁都快。',
    C:'从食堂回寝室，走西门要多绕五分钟。你每次都走那边，因为能从铁丝网外头看一眼操场。',
    D:'你给我看过你的相册。翻到最后，才想起来里面好像没几张你自己。可南川的好多人，我都已经认得了。'
   }[lead]],
   ['me','……你怎么连这个都知道。'],
   ['mian','我猜的。还有半分钟，想说什么都行。'],
   ['','一阵风把床单吹了起来。对面宿舍楼的灯一盏盏亮着。我忽然很想知道，四年后的我会怎么回答。']
  ];
 },[
  ['我想和喜欢的人吃遍街角小店，把每顿饭都拍下来。','雨眠存下了我的答案。明天，可可想拉我一起试拍。',{flag:'lastTape',mood:4,mian:4},'enjoy',{A:2},[
   ['me','像今天这样。饭都吃完了，可谁也不想第一个站起来收盘子。'],
   ['mian','那我明天带上相机？可可挑了家馄饨摊，想试着拍一段。'],
   ['me','刚才那句，也录进去了？'],
   ['mian','嗯，录下来了。毕业那天，再放给你听。']]],
  ['我想去试镜。让人看见我自己挑的样子。','录音笔亮着红灯。我点开了雨桐发来的线上试镜时间。',{flag:'lastTape',mood:4,mian:4},'career',{B:2},[
   ['me','以前我站上台，只能念别人写好的稿子。下次第一句话，我要自己说。'],
   ['mian','明天雨桐要线上试镜吧？你要是去，我帮你看着光。'],
   ['me','刚才那句听起来会不会有点狂？'],
   ['mian','我挺喜欢。录下来了，毕业那天再放给你听。']]],
  ['我想重新上场跑接力，看看自己还能跑多远。','明天田径场有接力试训。录音笔里留下了我说这句话时的呼吸。',{flag:'lastTape',mood:4,mian:4},'fit',{C:2},[
   ['me','高中最后一场，我一直在回头看队友。现在想试试，把棒接到自己手里以后，能跑多远。'],
   ['mian','明天有接力试训。若曦替你留了个位置。'],
   ['me','我刚才说这句话，好像有点喘。'],
   ['mian','听出来了。录下来了，毕业那天再放给你听。']]],
  ['我想去采访那些平时没人注意的人，拍下他们的生活。','明天王老师去老街采访。雨眠给我留了一张空白的存储卡。',{flag:'lastTape',mood:4,mian:4},'study',{D:2},[
   ['me','说起来，我还没好好拍过你呢。连拖鞋都出场了，摄影师藏哪儿去了？'],
   ['mian','那等毕业的时候，你替我拍最后一个镜头。'],
   ['','她从口袋里摸出一张新的存储卡，塞进我的手心。'],
   ['mian','明天王老师去老街，你想跟就带上。今天这段我另存，毕业那天再放给你听。']]]
 ]),
 chapter(24,2,'channelStart','写在收据背面的未来','第二食堂','一张写满店名的收据，几条等待回复的消息。今天下午，我要去哪儿？',s=>{
  const offers=vnOffers(s),trial=s.vn?.trial;
  return [
   ['','太阳晒到第二食堂靠窗的长桌上。唐可可把一张卷了边的收据摊开，用四只筷子压住。'],
   ['ke','先说好，不许笑我字丑。那会儿老板已经在赶人了。'],
   ['','收据背面，十家小店。店名、价格、开门时间，有两家还画了手写的路线图。'],
   ['me','你今天早上六点半出门，就为了去问豆浆铺几点开门？'],
   ['ke','还问了他们家油条几点炸第二锅。第一锅我没赶上。'],
   ['mian','耳机戴一下。十五秒就好。'],
   ['','清晨的大学路。面包房推开第一扇窗，白汽从馄饨锅里冒出来。画面最后，两个背影挤在一张窄板凳上。'],
   ['','片名从两个人的肩膀之间升起来。《可可与晴天》。'],
   ['ke','我负责介绍，雨眠剪辑，你来拍，也跟我一起出镜。要是没人看，就当给自己留本菜单。'],
   ...(offers.includes('A')?[
    ['ke',trial==='A'?'就从昨天你把馄饨掉回碗里那一条开始。下午有空吗？咱们再去拍一家。':'下午一起去拍第一期吧？第十一家留给你挑。']
   ]:[
    ['ke','我知道你最近忙。片头先给你看，今天我跟雨眠去踩点。等你有空了，咱们再约一顿。']
   ]),
   ['','桌上的手机震了一下。接着，又是一下。'],
   ...(offers.includes('B')?[
    ['su',trial==='B'?'昨天撤了提词板那段，我看了好多遍。今天下午四点，来影棚正式试一次吧。':'今天下午四点，影棚空出来了。样衣带了两箱，你来挑。我想拍你。'],
    ['qing','我把迎新视频的机位图发给雨桐了。现场我去帮忙，你只管来。']
   ]:[]),
   ...(offers.includes('C')?[
    ['ruo',trial==='C'?'昨天你说接稳了，我听见了。教练也听见了。':'我跟教练提过你。他问你愿不愿意跟我们一起练。'],
    ['ruo','今天下午四点，接力组集合。17 号给你留着。']
   ]:[]),
   ...(offers.includes('D')?[
    ['wang',trial==='D'?'昨天采访完卖藕的阿婆，你还问过街口那家冲印店。店主刚回了电话。':'老街口的冲印店要关门了。老板答应在收摊前，做最后一次采访。'],
    ['wang','下午四点，新闻楼门口。想去的话，这回换你来提问。']
   ]:[]),
   ['','我翻过收据，正面是报到那天的日期。底下写着，四位。'],
   ['me','原来第一天吃饭的单子，你一直留着？'],
   ['ke','嗯。那天你说改天再约，我还想，刚认识的人说改天，一般都是哪天啊。'],
   ['mian','然后第二天，第三天，第四天，她都来了。'],
   ['','雨眠伸手，替我把手机翻到正面。'],
   ['mian','你下午想去哪里？自己选。晚饭还坐这儿，给你留位置。'],
   ['','靠窗那排树的影子慢慢移过桌面。我把收据又翻了回来，在第十家店后面，还剩一行空白。']
  ];
 },[
  ['在探店收据上签名。「第十一家，周家小馆。」','《可可与晴天》第一期在深夜发了出去。',{flag:'channel',ke:12,mian:8,mood:8,taste:.5,edit:.3},'enjoy',{A:30},[
   ['ke','等一下！你签这么靠边，给谁留这么大块地方？'],
   ['me','给你和雨眠呀。签一个人的名字算怎么回事。'],
   ['','下午四点，周家小馆门口。门铃卡了一下，画面里伸来一只手，轻轻替它补了一声叮。'],
   ['zhou','今天想吃什么？'],
   ['me','今天想请你教教大家，那个 07 号到底是怎么做的。'],
   ['','焦糖刚好有一点苦。我剪完试吃那一段，已经是晚上十一点四十七分。我们三个人一起按下了发布。'],
   ['','雨眠把桌面上那个叫「试试看」的文件夹，改成了「第一期」。']]],
  ['回复雨桐。「我来试镜，把影棚地址发我吧。」','第一张试镜照里，我刚刚抬起眼睛。',{su:12,qing:5,camera:.8,style:.5,aura:2},'career',{B:30},[
   ['su','给你发了！我到楼下接你。'],
   ['','下午四点。更衣帘外，两只衣架轻轻碰在一起。我自己挑了白衬衫和牛仔裤，对着镜子练了几次转身。'],
   ['qing','紧张？'],
   ['me','有点。以前站在哪儿，怎么笑，都有人事先告诉我。'],
   ['su','那今天就一句。知晴，看着我。'],
   ['','我循着声音抬起眼睛。快门响了。'],
   ['','回去的路上，雨桐发来第一张试镜照。照片里我还没来得及笑。我点了保存。']]],
  ['拎起运动包。「若曦，接力试训的 17 号给我。」','17 号贴在我的背上。发令枪响，我迎着风跑了出去。',{ruo:15,sport:3,discipline:1,mood:5,stress:3},'fit',{C:30},[
   ['ruo','收到。别跑过来，热身留到操场做。'],
   ['','下午四点差五分。若曦早就等在看台下。她把号码布最后一枚别针扣好，退后一步。'],
   ['me','你怎么每次都来这么早。'],
   ['ruo','总得有人等你啊。'],
   ['','这一次，我从观众席走到了起跑线。跑道尽头，有人高高举起了一只手。'],
   ['ruo','夏知晴！看前面！'],
   ['','发令枪响。我迈出第一步的时候，背后那块薄薄的号码布轻轻响了一下。']]],
  ['背上相机。「王老师，老街的采访我跟您去。」','老街冲印店最后一只没人认领的纸袋上，写着我高中的校名。',{wang:12,mian:6,photo:.8,major:4},'study',{D:30},s=>[
   ['mian','等我一下。我替你收音。'],
   ['','下午四点，王老师摘下眼镜，拿衬衫下摆擦了擦，把采访本递给我。'],
   ['wang','进去先别急着开机。人家今天要跟这间店告别，咱们得等他准备好。'],
   ['','老街的尽头，冲印店只剩下半面照片墙。老师傅正按年份清点没人来取的纸袋。'],
   ['冲印店老板','小姑娘，这个校名你认识吗？好些年了，留的电话打不通。'],
   ['','纸袋上写着我高中的名字。袋口滑出一角相纸，蓝天，红色跑道，一只举到半空的手。'],
   ['me',s.flags.firstAuthor||s.flags.photoAuthor?'师傅，我找这张照片的摄影师，找了很久了。':'师傅，照片里这个人，好像是我。'],
   ['','师傅点了头，我拍下他整理纸袋的双手，把采访本翻到第一页。准备了一路的问题，一个也没用上。我问他，还记不记得那个来洗照片的人。']]]
 ])
 ];
}

;
// Branch chapters run in the regular calendar. Flags are stored by the game's
// normal choice resolver, so rendering or replaying a scene has no side effects.
function vnBranches(){
 const list=[];
 const add=(key,md,slot,title,where,body,script,choices,condition)=>{
  const id='vn'+key;
  list.push({id,date:(md<'09'?'2027-':'2026-')+md,slot,title,where,body,
   when:s=>s.vn?.route===key[0]&&(!condition||condition(s)),
   lines:s=>script.map(([who,line])=>[who,typeof line==='function'?line(s):line]),
   choices:choices.map(([caption,result,fx,axis],i)=>{
    const {flag,flags,...rest}=fx;
    return [caption,result,{...rest,flags:[...(flags||[]),...(flag?[flag]:[]),id+'abc'[i]]},null,axis];
   })
  });
 };
 // One carry-over line for each earlier choice. An explicit fallback keeps
 // imported saves without the chapter readable, without inventing a choice.
 const echo=(key,a,b,c,other)=>s=>{
  const f=s.flags,k='vn'+key;
  return f[k+'a']?a:f[k+'b']?b:f[k+'c']?c:other;
 };

 // A · 一桌人间烟火
 add('A01','09-25',0,'第一位粉丝','女生宿舍 306','醒来时，第一条视频下多了条留言。',[
  ['','我的手机贴着脸震了一下。上铺垂下一只手，手里也拿着手机。'],
  ['ke','别划走。看看他几点发的。'],
  ['','昨晚 23:47，视频刚发出去。三次播放，一个赞。那只焦糖布丁点了关注。'],
  ['forum','摄影师推荐的那家店，明天早餐也营业吗？'],
  ['me','他家自己开不开门，他问我？'],
  ['ke','嚯，你光看一只布丁就知道是谁了。'],
  ['mian','还有三分钟七点半。咱们要让第一位观众空着肚子等多久？']
 ],[
  ['和可可用账号回复，顺便推荐座位','可可报时间，我挑座位。「七点半。靠窗第二桌不晒。」十分钟后，他回了张照片。那张桌子上摆着三副碗筷。',{ke:3},'career'],
  ['私聊问予安，07 号布丁还能订吗','周予安发了段语音。开头传来一声锅盖响，接着他压低声音说，「给你留好了。」',{zhou:5,trust:3},'friends'],
  ['跟雨眠去拍开门的第一声铃响','雨眠刚举起收音杆，镜头里的门铃就卡住了。周予安踮脚拨了一下，替它补上一个迟到的「叮」。',{photo:.3,mian:3},'study']
 ]);
 add('A02','09-28',2,'第一次有人记住我的口味','周家小馆 · 收银台','一本被酱油洇湿的点单簿，翻到了写着我名字的那页。',[
  ['',echo('A01','靠窗第二桌今天真没晒到太阳。','冰柜里的小陶盅上，用胶布贴着一个「07」。','门铃修好了。周予安说那天的录音能当维修前的证据。','一阵风把桌上的点单簿翻了几页。')],
  ['zhou','帮我压一下那本子，别又掉汤里。'],
  ['me','夏知晴。不太喜欢香菜。奶茶喜欢少冰。比起巧克力，更喜欢焦糖。'],
  ['zhou','等一下。下面那行……'],
  ['me','说自己吃不下的时候，通常还会问有没有甜点。'],
  ['me','最后一句可以删掉。'],
  ['zhou','那今天的布丁呢？'],
  ['me','……布丁留下。']
 ],[
  ['也给他留一页，记下他爱吃什么','他想了半天才说，「我喜欢锅底那层焦饭。」我在下面加了一句，「要趁热给他。」',{zhou:5,bond:2},'friends'],
  ['尝尝今天的焦糖，跟上回比比','第一口比上次苦。厨房里探出一颗脑袋，「你也觉得火关晚了？」我们一起把定时器往前拨了十秒。',{cook:.3,taste:.4,mood:3},'enjoy'],
  ['告诉他，下回还得再问我想吃什么','他照着新规矩又问了一次。我说下回想试咸的。周予安愣了两秒，认真记了下来。',{trust:4,zhou:3},'friends']
 ]);
 add('A04','10-12',5,'第一条破万的视频','新闻楼剪辑室','可可怕错过一万的瞬间，守着刷新键，最后只截到了 10003。',[
  ['ke','九千九百九十七……欸？刚刚谁又看了六遍！'],
  ['mian','你关掉自动循环再问。'],
  ['','可可的尖叫声穿过两层玻璃。楼下保安也上来分了半包饼干。'],
  ['mian',s=>s.vn.trial==='A'?'那天试拍的时候，可可不肯让我剪掉的那条，这回可派上用场了。':'馄饨摊那天连拍了三碗，老板还以为我们没吃饱。'],
  ['me',s=>s.flags.foodColumn?'九月选栏目时，我还以为给自己留一份校报就够高兴了。':'从前别人转发我的照片，我好像从来没有这么高兴过。'],
  ['ke','评论最多的是你第一口咬空，馄饨从勺子里溜掉那儿。'],
  ['mian','第二多的，问一个人去吃，老板会不会让拼桌。'],
  ['me','一万个人里面，有个问题我也想知道。']
 ],[
  ['我一个人去吃，拍一期给问拼桌的人看','我架好手机，刚坐进画面，老板就递来一只小书架。「一个人也能坐。上回有个同学背单词，两本书都泡坏了。」《一个人坐哪儿》发出去，问拼桌的姑娘第一个留言，「那我也去试试。」',{fans:120,camera:.5,photo:.3},'career'],
  ['和可可把逃跑的馄饨剪成花絮发出去','我把馄饨滑下去那一秒放慢四倍，可可配了一声「再见」。花絮传遍了年级群，连保安叔叔都用它做了表情包。',{fans:180,fame:1,edit:.4,ke:5},'enjoy'],
  ['跟老板核对座位，给雨眠画张图','老板特地标了东边的桌脚不平。图交给雨眠时，她已经画好了十一个店铺的空白页。',{major:2,mian:5},'study']
 ]);
 add('A06','10-24',4,'两个人的日常','南川市场 · 两元小铺','为了凑满十元，两个人站在货架前选最后一样东西。',[
  ['zhou',s=>s.flags.dating?'今天约会的预算还剩两块。你男朋友能送你一只漏勺。':'社团报销还差两块。咱俩再凑个什么？'],
  ['me','大哥，你家厨房里至少有八个漏勺。'],
  ['zhou','那就……两只筷架？你拍菜的时候总得扶着筷子。'],
  ['',echo('A02','他弯腰挑筷架时，我闻见隔壁锅巴摊出锅了。','他手里还攥着一只精确到秒的厨房定时器。','他拿起一包咸味饼干，想想，先递给我看了一眼。','小铺门外的热气漫到了玻璃上。')],
  ['me','予安。你挑东西的时候，会想着自己用吗？'],
  ['zhou','会啊。我想要这个。'],
  ['','他指着一只捏起来会叫的小黄鸭。']
 ],[
  ['给他买小黄鸭，捏一声叫大家开饭','第一声吓得整条巷子的猫都跑了。第二声，可可端着碗就来了。',{mood:5,ke:3,zhou:4},'enjoy'],
  ['拿筷架，给他试拍第一张菜单照','他用筷子把一块鱼肉翻来翻去。拍到第十九次才发现，漂亮的那面早就让我吃了。',{photo:.4,zhou:4},'career'],
  ['先不凑单，陪他坐会儿，问问他累不累','他说从早上到现在还没坐下过。我们坐在店门口，两块钱买的车票一直捏在手里，错过了三班车。',{trust:6,stress:-2,zhou:3},'friends']
 ]);
 add('A10','11-20',3,'最近的照片','新闻楼 · 校样台','入学照和新照片摊在同一张桌上。做封面的人想在中间加一道箭头。',[
  ['mian',s=>s.flags.monthPic?'你九月挑的那张月度照，我也洗了一份。':'你入学第一天的照片在这儿。边角卷了，我找本书压一压。'],
  ['',s=>{const d=Math.round((s.weight-startKg979(s))*10)/10;return Math.abs(d)<.5?'从报到到今天，我的体重几乎没变。看得最明显的是后来剪短的刘海。':'报到那天是 '+startKg979(s).toFixed(1)+' 公斤。今天的记录比那时'+(d>0?'多':'少')+Math.abs(d).toFixed(1)+' 公斤。我把两张纸对齐。'}],
  ['me','第一张，我在看摄影师让不让我动。第二张，我在看可可偷偷往汤里倒了什么。'],
  ['ke','白胡椒！你都问我三回了。'],
  ['mian','编辑想写「探店两个月，她变了多少」。他说有箭头的封面，点开的人多一倍。'],
  ['me','那我得想想，我想让别人点进来看什么。']
 ],[
  ['保留原照，我给校报写篇近况','第一句写「最近，我能分清白胡椒和盐了」。校报一发，可可就把那句圈了出来，批了四个字，「有待考察」。',{major:2,fame:1,ke:3},'career'],
  ['先问她俩愿不愿意，一起挑张合照','可可把相册往中间一推，雨眠挑中三双沾了面粉的手。「这个可以。我那天还做了指甲。」',{ke:5,mian:5},'friends'],
  ['把两张照片收回相册，重拍一碗汤','白气把镜头熏成一片雾。等它慢慢散开，桌子另一头的可可正把胡椒瓶塞进书包。',{photo:.5,mood:3},'study']
 ]);
 add('A12','12-03',5,'搬进来一起住吧','晴川公寓 502','予安在水电单背后，重写了一遍过冬的预算。',[
  ['zhou','楼下那家店开始卖双人份的砂锅了。我已经一个人吃了两回。'],
  ['me','所以你准备请我吃第三回？'],
  ['zhou','嗯。还有……搬进来一起住吧。每月房租，你那份九百五。'],
  ['zhou',s=>s.flags.spareKey?'钥匙你已经有了。可拿着钥匙跟搬进来是两回事，我得再问一遍。':s.flags.sundayDinner?'以前说好的周日晚饭照旧。搬不搬都照旧。':'要是你喜欢现在这样，今天就当我请你吃顿饭。'],
  ['','他把铅笔放在账单边上。家务表后留了一大片空白，标题叫「想自己待着的时候」。'],
  ['me','那块空白，我有好多想写的。']
 ],[
  ['约好独处时间，搬过去，每月出九百五','周予安把柜子腾出一半。我搬进去的第一件东西，是一块写着「剪片中，请发消息」的小黑板。',{flag:'together',bond:8,trust:5,zhou:5},'love'],
  ['继续住宿舍，每周一起买一次菜','他把下周的购物单发给我。最后一行写着「别让她一个人拎米」。',{zhou:5,trust:4},'love'],
  ['先攒房租，今晚我洗照片，他试新汤','我把这个月能存的钱记在账单背面。出了暗房，我俩各发了张照片，黑漆漆的两张图居然分不清谁是谁。',{discipline:2,photo:.3,trust:4},'study']
 ],s=>s.flags.dating&&!s.flags.together);
 add('A12x','12-03',5,'留一把空椅子','周家小馆 · 后厨','关店前多出一份砂锅。桌子只够放两张凳子。',[
  ['zhou',s=>s.flags.together?'你那件外套忘在家里了。我出门时给你拿了。':'今天社团试菜只剩咱们两个，够吃吧？'],
  ['','玻璃门外有个穿工服的姑娘，抬头看了看营业时间，又把手收了回去。'],
  ['me','她是不是刚下班？'],
  ['zhou','这三天她都这个点儿来。每次都差五分钟。'],
  ['me','她来不及坐的话，端走也可以啊。'],
  ['zhou','你帮我问。我一开口招呼人，听着像催人点菜。']
 ],[
  ['请她进来，三人分一锅','她把倒扣的空米桶拖来坐下。「我在对面装柜子，坐这个习惯了。」饭后，摇摇晃晃的桌腿被她顺手修好了。',{zhou:4},'friends'],
  ['问她要不要把砂锅带回去慢慢吃','她留下保温桶作抵押。第二天还锅时，锅里盛着红豆汤。予安跟我一人一碗，喝到底才发现，锅底还藏着两颗汤圆。',{mood:4,zhou:3},'enjoy'],
  ['跟她和予安商量，怎么提前留饭','我们商量好，下午报份数，关店后多留一刻钟。姑娘写下明天要留的份数。她走后我们才看到，背面还画了一张能伸缩的小餐桌。',{biz:.4,zhou:3},'career']
 ],s=>!s.flags.dating||s.flags.together);
 add('A15','12-30',5,'去年的那件衣服','女生宿舍 306','整理换季衣物，学院格裙的口袋里藏着一张褪色的收据。',[
  ['ke','这条裙子你去年就有了吧？我在你高中照片里见过。'],
  ['me','嗯。报到那天，我妈怕我穿错了，还打电话来问领结在哪边。'],
  ['',s=>{const item=s.closet?.find(a=>a.i===39);if(!item||typeof fitInfo!=='function')return '我把入学照里的格裙放大。右边口袋鼓着，好像塞了什么。';const fit=fitInfo(s,item);return !fit.ok?'我试了试，裙腰已经扣不上了。我松开手，让它平平整整地铺在膝盖上。':fit.label==='偏紧'?'站着还好，坐下时裙腰有点紧。我起身把口袋翻出来。':fit.label==='宽松'?'裙腰空出了一截。我提着两侧抖了抖，一张纸飘了出来。':'格裙还合身。我随手往口袋里一摸，碰到一张折成小方块的纸。';}],
  ['','一角薄纸从口袋里露了出来。可可凑得太近，发梢在我鼻尖上扫了两下。'],
  ['ke','啊！我写的那十家店！'],
  ['me','还有第十一家。周家小馆快看不清了。'],
  ['mian','热敏纸怕热。要留的话，得快点。']
 ],[
  ['请雨眠帮忙压平收据，连格裙一起拍','雨眠按住卷起的纸角，可可又伸手摆了两枚硬币。她说那天付完饭钱，兜里真的只剩这么多。',{photo:.5,mian:3},'study'],
  ['请可可照原样再写一张','她一口气写完十一家，唯独写错了第一家。对着褪色的原件看了很久，她忽然说，「咱们回去一趟吧。」',{ke:6,mood:4},'friends'],
  ['把第十一家的招牌绣在口袋里，拍给他看','我绣歪了「家」字的最后一笔。我拍给周予安看，他说他爸当年写招牌也是这么歪的。',{style:.4,zhou:5,mood:2},'enjoy']
 ]);
 add('A16','01-09',0,'摊子换了方向','校门口 · 人行天桥','寒假前去找收据上的第一家店，招牌却朝向了另一条街。',[
  ['',echo('A15','我对着格裙上的收据照片，把街角的电线杆认了出来。','可可拿着亲手重写的名单，转了三圈。','绣线勾住了收据的一角。纸上第一行，只剩一个「晨」字。','名单上第一行已经褪色了。')],
  ['ke','我们平时从学校出来，难怪看不到他。'],
  ['摊主','学生放假，得跟着早班车走。你俩七点来，我这都快收了。'],
  ['me','那头一锅是给谁吃的？'],
  ['摊主','你看那辆车。白班往医院去，夜班从医院来。新来的头一回下车，都找不着热的。']
 ],[
  ['跟可可走一遍，给夜班客人写份指路单','我写「别顺着人流上桥」，可可补了句「往有葱花味的方向拐」。老板说第二条还得看风向。',{major:2,ke:3},'study'],
  ['和可可去谈一集早班车特别篇','我跟老板敲定开拍时间，可可记下他唯一的条件。「别让人以为我天天都在，周三我要送孙子去画画。」',{biz:.4,ke:3},'career'],
  ['买两碗，坐下来听客人聊一会儿','刚下夜班的姐姐掰开筷子，说她最怕吃到一半，有人过来把旁边的凳子翻上桌。',{mood:2},'friends']
 ]);
 add('A17','02-15',4,'妈妈下班以后','家里 · 厨房','我打算在夜班早餐地图上补上家乡那一格。妈妈看了很久。',[
  ['mom','这家店还在？我刚上班那会儿也去。'],
  ['me','招牌写的「家的味道」，像吗？'],
  ['mom','傻孩子。那时候我下班一回家就得洗菜做饭，只有在店里才有人端到我眼前。'],
  ['','她把水龙头关小了些。'],
  ['mom','我想吃完了，坐一会儿再走。你做的地图能看出哪家让人坐一会儿吗？']
 ],[
  ['添一栏「吃完还能坐多久」，跟老客核实','妈妈拨通旧同事的电话，我挨个问了三家。第一家答案很精确，「够你听完一整段评书」。',{major:2},'study'],
  ['请妈妈当向导，我来录第一段解说','我按下录音键。试录时她一本正经地报了菜价。正式录的时候，她先告诉大家哪张椅子有靠背。',{major:2,mood:3},'career'],
  ['接过围裙，今天换我端给她','她吃完又坐了二十分钟。最后问我能不能再煎个蛋，边要脆一点。',{cook:.5,mood:4},'enjoy']
 ]);
 add('A18','03-10',0,'六点四十的空桌','附院后街','地图上的第一张空桌，放在一家还没开灯的小店门外。',[
  ['ke',echo('A16','指路单第二条得改。今天吹的是北风，闻着全是消毒水。','老板说的周三，就是今天吧？我还真差点跑空。','就是这条街。那个怕人收凳子的姐姐，在这儿下车。','我看见夜班车进站了。')],
  ['',echo('A17','我把笔尖落在「吃完还能坐多久」那一栏。','我点开妈妈的录音。她说挑个有靠背的位置，我还没看见椅子呢。','早晨吃的煎蛋边缘焦脆，跟那天给妈妈做的一样。','对街有人伸长胳膊冲我们招手。')],
  ['','一位护士拎着保温袋，走到门口，熟练地转过凳子坐下。'],
  ['me','请问，这家几点开门？'],
  ['护士','七点半。老板留给我们等车的。下雨还能避一避。'],
  ['ke','一口吃的也没有。咱们的早餐地图收不收？']
 ],[
  ['跟雨眠画个小屋顶，标出能歇脚的地方','我画屋顶，雨眠在图例里添了一行「不用点单」。我们发出去征集歇脚处，当天就有两家花店发来门前长凳的照片。',{major:1,mian:4},'friends'],
  ['只收开门的店，逐家核实第一锅时间','十家店，四家的开门时间和出餐时间差了半个钟头。我把笔记本的格子重新画了一遍。',{discipline:2,major:3,stress:1},'study'],
  ['跟可可找老板商量，试着提前卖几份','老板说可以试十份。可可一转身，兴奋地在保温袋上写下了一个巨大的「十」。',{biz:.5,ke:4},'career']
 ]);
 add('A19','04-15',2,'照片里的箭头','新闻楼 · 楼梯间','一家赞助商想印一千份早餐地图，封底的示意图却有些眼熟。',[
  ['mian',echo('A10','他们找到了你写白胡椒那篇。想把原来的两张照片拆出来。','他们说那三双手不够醒目。想补两张你的全身照。','你收起来的那组照片，他们还在问能不能补拍。','他们想用一组前后对照照。')],
  ['',echo('A18','我在封底找了两遍，没找着那几个能避雨的小屋顶。','我在封底找了两遍，没找着第一锅出餐的时间。','我在封底找了两遍，没找着每天只卖十份的那家店。','我把样稿翻到背面。')],
  ['ke','封面是你，封底也是你。翻过来的时候，中间有道箭头。'],
  ['me','他们想拿我这一年的样子做广告。可我连那家店都没去过。'],
  ['mian','我还没把文件给人家。我只想先告诉你，校印刷室也能印，最多五十份。'],
  ['ke','我知道你担心我那一千份。老实说，是挺想要的。可我更怕你不想跟我拍下一集。']
 ],[
  ['拿我等车的样片去谈，换掉对比照','我在站牌下出镜，身后第一班车慢慢停稳。对方同意撤下箭头，先试印三百份，署名旁边得写清赞助。',{biz:.6,camera:.3},'career'],
  ['和可可在学校排好版，先印五十份','我把漏掉的那一栏补回去，和可可一人折一半。最后一份纸卡在机器里，变成一架像模像样的小飞机。',{ke:5,major:2},'friends'],
  ['和雨眠做手机地图，约好每周核对一次','我把每周要核对的店名排成表。雨眠用一只手试了十遍，把入口挪到底下。「另一只手留给早餐。」',{major:2,discipline:2,mian:3},'study']
 ]);
 add('A20','05-22',0,'明明写着开门','附院后街 · 雨棚','第一条差评只有六个字。明明写着开门。',[
  ['',echo('A19','三百份试印图发出去的第二天，下起了雨。','第一张退回的折页，已经被水泡软了。','手机地图上，有人把门牌号圈了出来。','有人给地图留了条差评。')],
  ['forum','明明写着开门。'],
  ['','我们到的时候卷闸门落着，隔壁告诉我，老板昨晚陪孩子去急诊了。'],
  ['me','他也不能每天早上专门给我们报个到。'],
  ['ke','可我刚才在这儿站了十分钟，已经有四个人白跑一趟了。'],
  ['me','咱们先管今天。这四个人，往哪儿去？']
 ],[
  ['我冒雨在街口指路，可可去找别家','最后一位客人坐下来时，我鞋里都是水。她从包里掏出一双崭新的袜子，硬要我收下。',{stress:2,ke:5},'friends'],
  ['先打电话留四份早饭，再商量出餐亮灯','卖烧饼的阿姨给四个人留了早饭。我在地图旁加了张出餐表，跟她约好每天出炉就点亮一盏灯。第一回她按了又按，给我打电话，「你看见没有呀？」',{biz:.5,discipline:2},'career'],
  ['带他们改走备用路线，沿途重新计时','我把四个人送到最近的摊子，又往前走了一段，一路数到三家。换班时过街得等两轮红灯，我把五分钟改成八分钟，旁边标上今天的日期。',{major:3},'study']
 ]);
 add('A21','06-10',4,'半勺葱油','周家小馆 · 灶边','周家小馆愿意试做一份能带上早班车的早餐。',[
  ['zhou',s=>s.flags.dating?'来得正好。今天你先当试吃员，等我关了火再当我女朋友。':'试吃员，麻烦先把意见写下来。别让可可偷看到。'],
  ['me','好香。这个得趁热吃吧？'],
  ['zhou','可你刚拿到手就得追车。等到下一站，再吃一口试试。'],
  ['','我攥着纸袋沿街走完一站路。米饭还热，袋底却洇出一个油亮的圆。'],
  ['me','我知道了。你想让我回来替你洗包。']
 ],[
  ['把葱油减半，试试用脆锅巴垫底','他咬了一口，安静了两秒。「我小时候偷吃锅底的事，谁告诉你的？」',{cook:.6,taste:.3,zhou:4},'enjoy'],
  ['跟予安折个双层袋底，葱油一滴也不减','试到第五张，予安的手指和我的拇指同时按住最后一道折痕。这次拆开，桌上一滴油也没有。',{discipline:1,zhou:4},'career'],
  ['和予安请早班车司机试吃，记下改法','司机师傅只提了一个要求，「包装能不能单手打开？停站那会儿，我还得扶着茶杯。」我在本上画了个拉口，予安点了点头。',{zhou:4,major:1},'friends']
 ]);
 add('A22','07-18',0,'今天谁来开门','附院后街 · 食堂窗口','医院愿意借出一扇早间窗口，第一周的排班表上只有我的名字。',[
  ['',echo('A21','早餐单第一行是葱油锅巴饭团。予安在旁边标了个小火苗，提醒大家趁热吃。','柜台上摆着十只叠了双层底的纸袋。予安记得把折痕压平。','司机师傅试过的单手拉口纸袋，今天刚好到货。','菜单贴好了，只剩排班还没定。')],
  ['ke','你七天全来？那你的片子谁剪，你几点睡？'],
  ['me','我就怕哪天又有人白跑。'],
  ['ke',echo('A20','你鞋里灌满水那天，我也在啊。','那个按亮第一盏灯的阿姨，昨天还来问我能不能帮忙。','走备用路线那天你数过，有三家店比我们近。','再怕也不能指望你天天都在。')],
  ['','她拿走了我的笔，第一次没在下面填上她自己的名字。'],
  ['ke','我愿意来一天。还有六天，你得去问。']
 ],[
  ['和可可挨家商量，哪天有空哪天来','第一轮排出了四天。剩下三格，我老老实实写上「休息」。贴出去以后，居然有人拿着笔来认领。',{biz:.5,ke:5},'career'],
  ['每周只开一天，和可可拍下换班的人','可可挑了周五。我刚拍完第一拨下班的客人，她就把手伸进镜头里。「我也想吃。你别每次都把我的份卖了。」',{photo:.5,ke:5,mood:2},'friends'],
  ['把窗口交给食堂，我每周核对一次地图','食堂师傅接过排班表。我定好每周核对地图的日子，删掉七个开门闹钟，只留一个叫「记得去买早饭」。',{discipline:2,stress:-2,major:1},'study']
 ]);
 add('AEnd','08-27',0,'第十二家','南川大学 · 迎新站','又一辆载着新生的车开进了南川。有人在地图边缘写了个小小的十二。',[
  ['',echo('A22','早餐窗口今天轮到烧饼阿姨。她远远扬起夹子，当是跟我打招呼。','今天周五，窗口只开一天。可可老早就把自己那份藏在了台面底下。','窗口交给食堂后，我头一回也成了排队的人。','早餐窗口已经亮了灯。')],
  ['新生','学姐，第十二家店叫什么？这里空着。'],
  ['me','你坐下吃一顿，喜欢哪家就填哪家。'],
  ['ke','你自己呢？九月那段录音里问，要是这里没人认识你，最想干什么？'],
  ['','我的手机又震了一下。一只眼熟的焦糖布丁在第一条视频下面回复了自己。'],
  ['forum','摄影师推荐的那家店，明天早餐也营业吗？'],
  ['me','这回我知道要怎么回了。']
 ],[
  ['「营业。新地图发了，来看看吧。」','我逐条核完第二版，在清样上签下名字。地图发到账号上，当晚多了几十个新关注。有人认出了封面那盏灯，「我下夜班就靠它认路。」',{flag:'breakfastGuide',major:3,fans:60},'career'],
  ['「明天我休息，给我留个座。」','我把机器留在包里。店门一响，予安就替我拉开椅子，把还冒着热气的早饭推到我面前。',{flag:'breakfastSeat',zhou:6,mood:6,stress:-2},'enjoy'],
  ['「等我们一下，我和可可带个新同学来。」','可可把笔递过去。新生一边问能不能写家乡的小店，一边把「十二」写得又重又黑。',{flag:'breakfastRelay',ke:6},'friends']
 ]);

 // B · 镜头里的我
 add('B01','09-26',3,'试镜照的右下角','雨桐穿搭研究所','雨桐把试拍的小样排成三行，右下角那张留了白边。',[
  ['su','选一张给我。店里缺一张秋季招贴，这回有正经印刷费。'],
  ['me','这张怎么还没裁？'],
  ['su','你说鞋里有粒石子，一蹦一蹦往外倒。摄影师没松快门。'],
  ['me','我倒出来了吗？'],
  ['su','没。最后发现是袜子穿反了。'],
  ['','九张照片。我习惯性地去找笑得最好看的那张，手指却停在了右下角。']
 ],[
  ['就用单脚蹦的那张，白边也留着','雨桐在白边写了句「等我一下」。招贴挂进橱窗，路过的人停下来猜这个姑娘接下来要跑去哪儿。',{fame:1,su:4},'career'],
  ['挑一张正面照，自己写招贴文案','我在照片旁写「这双鞋我走了四站路」。雨桐打来电话，坚持让我把第四站的烤地瓜也写上去。',{major:1,su:4},'study'],
  ['这张自己留着，借她的机位试试自拍','倒计时走完，我低头检查袜子的样子落在相纸上。原来连我自己也会抓到这一瞬间。',{photo:.5,camera:.3,mood:3},'enjoy']
 ]);
 add('B02','10-15',4,'校花的使用期限','学生会 · 宣传部','清妍拿着两本相同的招生册。她那本上的人是她，我这本上的人是我。',[
  ['qing','封底是同一句话。「她在南川等你。」'],
  ['me','一共印了多少？'],
  ['qing','都还是样稿。上回我大一，他们在地铁站挂到我大三。我妈天天拍给我看，连哪颗痘都记得。'],
  ['me',s=>s.flags.forumDown?'上回论坛里那张，好不容易才处理完。':'我高中那张照片，现在还有人转。'],
  ['qing','我想换句台词。你先说说看，你在等谁？']
 ],[
  ['「我在等放学。」邀她合拍一张','宣传部收到了一张我和清妍盯着墙上挂钟的照片。老师问几点拍的，清妍说，「您开会拖堂那天。」',{qing:6,model:.4},'friends'],
  ['商量只用一学期，春天再见','我第一次在样稿上写截止日期。清妍抽走我手里的笔，给她自己的那本也补了一行。',{biz:.5,discipline:2,qing:3},'career'],
  ['拉上清妍，去校门口拍一组等人的家长','清妍递话筒，我掌镜。六位家长里，五个人说在等孩子。最后一位说，「我等这学校开门，给自己报个夜校。」',{photo:.5,major:2,qing:3},'study']
 ]);
 add('B03','11-12',2,'被风吹走的红围巾','南川路 · 橱窗外','街区冬季橱窗招募表演者，每场要在玻璃后面重复一个动作。',[
  ['su',echo('B01','招募的人看见你那张单脚蹦的招贴了。','人家看了你写四站路的那张招贴，问你愿不愿意试试。','我还没给他们看你的试拍照。你想去，就当面试给他们看。','这家店十二月要做真人橱窗。')],
  ['me','走进来，站定，围好围巾。然后呢？'],
  ['su','十秒一轮。路人走过这块玻璃，平均只花十秒。'],
  ['','中央空调启动，红围巾被吹落到地上。一个小姑娘隔着玻璃，着急地指给我看。'],
  ['me','我想让她多看一会儿。']
 ],[
  ['把找围巾演成一出哑剧','小姑娘给我指了八次方向。到第九次，她妈妈也蹲下来，指着我背后笑。再抬头，玻璃外已经围了一圈人。',{model:.6,fame:1},'career'],
  ['请她隔着玻璃教我系围巾','她把两根手指交叉，打出一对兔子耳朵。隔着玻璃，我俩各自顶着一只红兔子。',{style:.4},'friends'],
  ['到街上掐表，问问路人为什么停下','停得最久的是个送水师傅。玻璃反光，他说靠近了看倒影，才发现自己帽子歪了。',{major:2},'study']
 ]);
 add('B04','12-14',5,'橱窗里下雪了','南川路 · 冬季橱窗','倒计时还剩九十秒，清妍的提词纸被假雪打湿了。',[
  ['',echo('B03','上个月指挥我找围巾的小姑娘，今天又站到了最前面。','一对熟悉的红兔子耳朵出现在最前排。小姑娘认出了我。','上回照着玻璃扶正帽子的送水师傅，这次带着女儿一起看。','我把红围巾绕上脖子。')],
  ['qing','你那边看得见第一行吗？我现在只能认出来一个「亲」。'],
  ['me','亲爱的顾客朋友？'],
  ['qing','亲爱的……去年把围巾忘在车上的人。我好像记得是封信。'],
  ['','外面的观众已经举起手机。玻璃里只看得见我们俩，外加半截雪人。'],
  ['qing','这下好了，连我要写给谁都不知道了。'],
  ['me','要不我们自己挑个人写？']
 ],[
  ['写给玻璃外的小姑娘，拿围巾演给她看','我把围巾系成两只歪耳朵，朝前排的小姑娘鞠了一躬。清妍念到一半转过头来，笑得雪全掉进领口。',{qing:6,model:.4,mood:2},'friends'],
  ['举起称呼卡，让观众选这封信写给谁','我举起卡片，请大家举手投票。「今晚加班的人」得票最多。清妍念完最后一句，隔壁柜台的店员把两只手都举起来鼓掌。',{fame:1,qing:3},'career'],
  ['跟清妍一起写给去年的自己','清妍朝玻璃哈了一口气，指尖写下「别穿新鞋」。散场她脱了鞋给我看，后跟贴了三层创可贴。',{mood:3,qing:5},'enjoy']
 ]);
 add('B05','01-16',3,'把脸借给春天','新闻楼 · 资料室','活动方发来春季档补充协议，要把橱窗录像用到明年。',[
  ['',echo('B04','文件名里还写着《给小姑娘的信》，点开却是另一段台词。','文件名里还写着《给今晚加班的人》，点开却是另一段台词。','文件名里还写着《给去年的自己》，点开却是另一段台词。','录像的开头被换掉了。')],
  ['me','我记得只答应在街区播一个月。'],
  ['qing',echo('B02','上回拍挂钟的时候你就说，这么长的会谁等得起。现在他们还要我们等一年。','幸好咱们在招生册上写过截止日期。照那份重新谈？','上回夜校那位家长都问了三回片子在哪儿放。咱们自己也得问。','咱俩得把这页看清楚。')],
  ['','对方发来一张新海报。我的嘴边多出一行字，「这是我每天都穿的牌子」。'],
  ['me','可我连它的名字都得翻领标才知道。'],
  ['qing','我也没穿过。你要怎么回？']
 ],[
  ['只用当晚实录，重谈播放期限','对方同意重剪，播到春季档结束。清妍把签过字的那页拍了三遍，最后一张才记得把手指拿开。',{biz:.6,qing:4},'career'],
  ['先戴几天，洗过一回再写感受','三天后我的评语只有一句，「围巾洗完缩水，两只兔耳只能系出一只。」对方居然留了下来。',{style:.4,discipline:1},'study'],
  ['不续，和清妍去拆橱窗','我们各领回一袋假雪。清妍说她这辈子第一次亲手把自己的大头照卷成一根纸棍，心情很爽。',{mood:5,qing:6},'friends']
 ]);
 add('B06','02-17',4,'同一排，隔三个座位','高中门口 · 凉面店','雨桐带来一张旧合照。我的脸被翻得发白，她那边还像新的一样。',[
  ['su','记得吗？运动会那天你被叫去主持，我替你扛了半天反光板。'],
  ['me','你那会儿也报了主持？'],
  ['su','报了。老师问我会不会拿板子，我说会。后来就一直是我。'],
  ['','她把筷子往碗边一搁。'],
  ['su','我现在也老跟别人说，往后站一点，别挡住模特。说完就想起那块板。']
 ],[
  ['递双筷子当话筒，请她主持一场凉面比赛','她站起来一口气念完六位调料的出场词。老板在后厨大喊，「漏了蒜泥！」',{su:7,mood:4},'friends'],
  ['问她愿不愿意当一次我镜头里的主角','她挑的地方就是这排塑料凳。拍完她没先看脸，先看旁边那张空凳，「你也坐进来。」',{photo:.5,su:6},'study'],
  ['跟雨桐商量轮换分工，谁都能试主持','第一条，凡是说「我都会」的人，可以优先选自己最想做的。雨桐抢走了主持。',{biz:.4,su:5},'career']
 ]);
 add('B07','03-12',3,'三分钟的春装秀','南川大学 · 小礼堂','校园创意展借给我们三分钟。清妍拿来一张空白的出场顺序表。',[
  ['qing','走到台口十五秒，停五秒，走回去十五秒。最多五个人。'],
  ['su','那还剩五秒呢？'],
  ['qing','给你鞠躬。'],
  ['me','我想让每个人穿着同一件外套上来。等车、找钥匙、抱一箱书。衣服跟着人走。'],
  ['su',echo('B06','那我负责报幕。这回不用拿筷子了吧？','你说会让我当一次主角。我可以演搬了一箱书的那个吗？','我把咱们那份轮换计划印出来了。你先挑。','你想在里面做什么？')]
 ],[
  ['我先上，练练快迟到的人怎么等车','我把公交卡攥在手里试了三趟。清妍说第三趟终于像快迟到了，前两趟都像来剪彩。',{model:.5,aura:1},'career'],
  ['跟清妍走一遍台，掐表排出场顺序','清妍把表递给我，背面写满了哪一级台阶会响，哪个位置有风。我们掐着表走了三遍，总算给鞠躬留够了五秒。',{discipline:2,qing:4},'study'],
  ['跟雨桐去台下收纸条，问观众想看什么','雨桐递来的第一张写着「下了车才发现坐反了」。我念到一半，三个人已经抢着要演。',{su:3},'friends']
 ]);
 add('B08','04-23',4,'第五件外套','小礼堂 · 化妆间','五份报名表，四个衣架。最后来的阿岑跟我在门口站了很久。',[
  ['me',s=>s.flags.modelJob?'我从拍摄棚赶过来时，衣架上已经只剩四件了。':s.flags.lookbook?'我带来雨桐要的两块补光板。衣架上却只有四件外套。':'我把公告栏上那张报名海报撕下来，仔细数了一遍。确实写了五个人。'],
  ['阿岑','我带了自己的。你们说要同一件，就没拿出来。'],
  ['su','第五件改袖子还没送回来。学校要在五点前录完预告。'],
  ['qing','她的衣服挺好看的，怎么袖口有个洞？'],
  ['阿岑','掏公交卡的。我自己拆的，背着琴不用摘手套。']
 ],[
  ['让她穿自己的，我给袖口拍个特写','阿岑当着镜头刷了三次公交卡。第三次，清妍拿着扩音器在后面喊，「余额不足！」',{photo:.5,qing:3},'career'],
  ['请阿岑教我们改袖口，拿自己的衣服试','针脚歪得不忍看，卡倒是真的掏出来了。雨桐一边拆线一边问阿岑能不能画张图给她。',{style:.6,su:4},'study'],
  ['请阿岑和我换着穿一件，拍个接力镜头','清妍喊了声「换！」我把公交卡塞进袖口，阿岑接过外套，把卡一抽。第五个人也赶上了这趟车。',{model:.3,qing:4},'friends']
 ]);
 add('B09','05-11',2,'封面只够一个人','校刊编辑室','春装秀入围，编辑给了一张封面和一个问题。谁代表你们？',[
  ['',echo('B07','他们先挑中了我攥着公交卡的那张。','他们拍到了我蹲在场边发号施令的样子。','他们认出了收纸条的我，问我能不能坐到台前来。','编辑递来一沓候选照片。')],
  ['qing','我先说，我想上。毕业之前，想让我妈看见一张我自己挑的。'],
  ['su','我也想。这句话练了一路，终于轮到我讲。'],
  ['me','好巧。我也想。'],
  ['','我们仨盯着桌上那一页纸，看着看着，忍不住一起笑出声。']
 ],[
  ['三个人各拍一张，让编辑挑封面','我攥着公交卡又试了几遍。出刊那天，封面上只有我。清妍第一个来道喜，隔了半分钟又说，「容我酸到明天早上。」',{model:.5,fame:2},'career'],
  ['争取一张三人折页，我来排版','编辑匀了两页内文给我。试印一拉，清妍的鼻尖正好卡在折缝里。今晚还得重排。',{biz:.4,major:2,stress:2},'study'],
  ['借橱窗的倒影，把我们仨拍进同一张','清妍站在玻璃里面，雨桐站在街上。我举着相机，脸从她们中间那点空隙冒了出来。',{qing:5,su:5,photo:.4},'friends']
 ]);
 add('B10','06-14',5,'我想重来一遍','小礼堂 · 正式演出','距离闭幕还剩四十秒，最后一位演员突然停在了台口。',[
  ['',echo('B09','前排有人举起单人封面，喊出了我的名字。','折页贴满了过道，清妍路过时还特地摸了一下自己的鼻尖。','那张三人倒影放大在幕布上，连我的镜头盖都看得清。','聚光灯越过观众，落在台中央。')],
  ['阿岑','对不起，我想重来一遍。'],
  ['qing','她话筒开着。全场都听见了。'],
  ['me','她刚才好像把琴盒落在后台了。'],
  ['su','还有三十五秒。要我递给她吗？']
 ],[
  ['我把琴盒送上去，演一个追车的同伴','我边跑边喊「同学，你的琴」，台下一整排跟着喊。她接过去，终于跑完最后一段。',{model:.5,fame:2,mood:2},'career'],
  ['请清妍重报站名，我把琴递给阿岑','「各位乘客，本车回到始发站。」我在侧幕把琴递给阿岑。她第二次出来时，冲我们比了个小小的胜利手势。',{qing:6},'friends'],
  ['给灯光师打手势，留点时间让阿岑自己讲','我示意灯光师别切，盯着倒计时，给阿岑比了个三十秒的手势。她说每天上车前都要回头确认琴在不在。今天第一次忘，居然忘在五百人面前。她自己先笑了。',{discipline:1},'study']
 ]);
 add('B11','07-11',3,'橱窗撤下来的那天','南川路 · 路口','工作人员在拆去年的灯箱。我第一次看见街角没有人的样子。',[
  ['qing',echo('B05','那段实录也到期了。上面写的截止日，居然真的有人记得。','我的兔耳朵只剩一只那条围巾，最后还真有人来买。','你看看，换了春装的橱窗也没撑过夏天。','橱窗在换季了。')],
  ['me','你会舍不得吗？'],
  ['qing','会啊。我绕了两站路过来，就是想看最后一眼。'],
  ['','她从袋子里抽出新一届的招募表。第一行写着「现场指导」。'],
  ['qing','今年我来举板子。你接不接？这回，名字能写在最上面。']
 ],[
  ['继续当模特，请清妍陪我试光','我在模特那栏落了笔。清妍把反光板往上挪，我迎着阳光试了三次转身。总算有一回没眯眼。',{model:.4,qing:4},'career'],
  ['我来当导演，先把第一场戏画成分镜','我在导演栏写下名字，坐公交车绕了一圈，把沿途的光影画进分镜。第一场就借辆真车，司机由第一个报名的人来演。',{study:2,discipline:1},'study'],
  ['和清妍带一轮新人，让每个人都试试','清妍扶着反光板，第一个报名的女孩悄悄问我，可不可以只试十秒。我拿起表，「刚好，十秒一轮。」',{qing:5},'friends']
 ]);
 add('BEnd','08-26',4,'等我一下','南川路 · 新橱窗','向新生开放的第一场试镜开始了。雨桐把九月的照片夹在场记板上。',[
  ['su','还记得你鞋里那粒不存在的小石子吗？'],
  ['me','我现在穿袜子，先检查两遍。'],
  ['',echo('B11','我走进灯里。玻璃外，清妍举起了那块熟悉的白板。','我坐在监视器前，第一次听见有人喊我「导演」。','我将十秒的计时器调好，递给第一个来试镜的女孩。','玻璃后面的计时器亮了起来。')],
  ['qing','准备。三，二……'],
  ['新生','等我一下！'],
  ['','她蹦着脱下一只鞋。这次真的有粒小石子，骨碌碌滚到我脚边。']
 ],[
  ['「别急，你准备好了就叫我。」','清妍和我一起放下了手。没人替她喊最后那个一。她站稳，抬起头，自己说了声「开始」。也就在那一秒，整条街亮起灯来。',{flag:'ownCue',qing:5},'friends'],
  ['「咱们把这粒石子写进新戏里，好吗？」','她点点头。我写开场，她给石子加了个滚下车的结尾。雨桐在第一行署了我们的名字，新戏叫《等我一下》。',{flag:'newWindow',study:2,su:4},'study'],
  ['「借我半边灯光，一起走一次？」','两个人一高一低跳进橱窗，玻璃外传来小朋友的笑声。我选了这张合照做招募册封面。第二天，有人拿着册子来找我们学那一跳。',{flag:'sharedCover',fame:2,model:.6},'career']
 ]);

 // C · 听见发令枪
 add('C01','09-27',0,'十七号，回头','南川大学 · 田径场','我刚别好十七号号码布，就被若曦叫回交接区。',[
  ['ruo','你刚才跑得挺好。怎么听见有人叫你就回头了？'],
  ['me','高中的时候，只要有人喊我，就得转过去看镜头。没反应过来。'],
  ['ruo','可你前面还有个接棒的人。她的手都在空中抓了两把了。'],
  ['','前面那个短头发的姑娘把右手伸到背后，五根手指开花似的动了动。'],
  ['me','抱歉，十七号的老毛病。你叫什么？'],
  ['小满','小满。你要实在想回头，咱们交换一下，换我追你。']
 ],[
  ['小满，再来一趟。这回我看着你的手。','若曦替我们喊了声开始。这回我盯住小满的掌心，直到她喊「有了」。跑出去老远，她还把那只手举给我看。',{sport:2,ruo:4},'fit'],
  ['咱俩换换，你来追我。','我听见她的脚步越来越近，手却不自觉往回缩。又试了两趟，我们才找准彼此的步子。',{sport:1},'friends'],
  ['架好手机，拍下来看看我在哪一步回了头','慢放里有人举起相机，我先笑，才回头。若曦看了一遍，默默把相机搬到终点去了。',{photo:.3,sport:1},'study']
 ]);
 add('C02','10-17',4,'没有队名的报名表','东操场 · 器材室','明年六月的环校接力要开始登记了。四人一队，我们只有两个人。',[
  ['ruo','别看我，我是校队的，不能替你们跑公开组。'],
  ['me','可是去年明明有支队伍叫「校队来不了」。'],
  ['ruo','所以人家叫这个名字。'],
  ['小满',echo('C01','你递棒的手挺稳，可我跑出去还得看你在不在。','上回换我追你才知道，想把棒递到你手里可真难。','我看了你拍的慢放。你在笑，我那手抓得跟捞鱼似的。','上回练完，我给老同学打了电话。')],
  ['小满','问过六个人了，都说怕拖后腿。我没敢说，我其实也怕。'],
  ['','我在报名表最上面写下集合时间。晚上八点，新生晚课下课以后。']
 ],[
  ['「夜班四人组」，夜里有空就来','在图书馆上晚班的阿遥第一个签了字。她说她一直想知道，闭馆以后外面的脚步声是谁的。宁宁在她下面签了名，「我的。」',{mood:3},'friends'],
  ['叫「再来一棒」吧，每月测一次，看能快多少。','阿遥和宁宁拿着秒表来报了名。我和小满先跑了一趟，宁宁按下秒表，笑说她上次用这玩意儿还是给热水器定时。',{sport:2,discipline:1},'fit'],
  ['「十七号以后」，把训练拍成短片','我把自己练交接的镜头剪成一小段招募短片。阿遥问能不能只拍鞋子，宁宁问能不能收进她的喘气声。报名表最后两行都填满了。',{photo:.4,edit:.3},'study']
 ]);
 const cTeam=echo('C02','夜班四人组','再来一棒','十七号以后','我们队');
 add('C03','11-18',5,'末棒跑过了头','南川大学 · 东门','第一次合练，第四棒越过终点，一头扎进了校园巴士。',[
  ['','阿遥隔着车窗冲我们使劲挥手。接力棒在她手里，也跟着坐车走了。'],
  ['小满','八点四十末班。她要回家帮她妈看店。'],
  ['me','她怎么从来没说？'],
  ['小满','上次有人提能不能提早结束，谁在群里说，少练一天就得多追一个月？'],
  ['me','……我。'],
  ['ruo','队长，群名你改得挺勤。时间呢？']
 ],[
  ['分两组练交接，周末再合一次','星期六，阿遥带回了接力棒，若曦陪我们四个练了趟交接。她妈妈还给棒套缝了条带子，说下回跑的时候腾出手刷卡。',{discipline:2,sport:1,ruo:3},'fit'],
  ['先问大家最迟几点得走，再一起定收操时间','宁宁还要赶去勤工岗，原来每天能聚齐的时间只有二十分钟。那天结束时，四个人头一次一起走出校门。',{mood:3},'friends'],
  ['我去申请东门那段跑道，练完就能赶车。','申请被打回来两次。第三次我把车站和路灯都画了上去，跟老师商量好，八点半熄灯前一定收队。',{biz:.3,discipline:2,stress:1},'study']
 ]);
 add('C04','12-21',5,'落地的两声轻响','东操场 · 第三弯道','合练结束了。收拾器材时，我听到了一个有些年头的声音。',[
  ['',echo('C03','今天轮到我和小满练交接，另外两人已经从东门走了。','二十分钟一到，阿遥赶车，宁宁去上班。剩下我和小满收器材。','八点半，东门跑道的灯准时熄了。阿遥已经到了车站，离发车还有十分钟。','阿遥赶上车了，我们在原地收器材。')],
  ['小满','你等下，掉了个什么东西。我开手电。'],
  ['','黑暗里啪的一声，接力棒掉在塑胶地面，弹了两下。'],
  ['me','我高二最后一场接力，也是这声音。那次没接住。'],
  ['ruo','你上回说，是因为主持活动太忙才不跑的。'],
  ['me','也是真的。后来老师把话筒递过来，我特别庆幸，话筒有线，掉不了。'],
  ['小满','你早说啊。我以为只有我一个人怕。']
 ],[
  ['说完那次落棒的事，再一起回去','我讲到捡错隔壁道的棒，小满笑得扶住了我，若曦也没忍住。说完才发现，我好久没这么轻松地提起高中。',{mood:5,ruo:6},'friends'],
  ['把灯下的交接拆成三个慢动作','我们移到明亮的走廊，站着练。递出去，握牢，松手。小满把动作编成了一支很难看的舞。',{sport:2,discipline:2},'fit'],
  ['和若曦把那场比赛的录像看完','录像里前一棒也在回头找我。她跑完朝我张了张嘴。以前我总在这里关掉视频。这回若曦陪我看到了最后。',{stress:-2,ruo:3},'study']
 ]);
 add('C05','01-11',2,'迟了两年的语音','图书馆 · 楼梯平台','雨桐找到了高中接力队的群。最后一条语音，发在比赛当晚。',[
  ['su','你那天退群退得真快。我还以为你听过了。'],
  ['phone','知晴，我是第二棒。裁判说成绩取消了。你明天还来吧？咱们拍毕业纪念册，我给你占位置了。'],
  ['me','我那天没去。'],
  ['su','我知道。看第三排，大家中间空了一块。'],
  ['','我把图片放大。那道窄窄的空隙里，有人把两根手指弯成了一颗心。']
 ],[
  ['现在就回她一句「我听见了」','雨桐陪我等了整整一节自习。第二棒终于回了段气喘吁吁的语音。「太好了，我还以为你一直在生我气。」',{mood:5,su:4},'friends'],
  ['六月我还要跑接力，你能来吗？','她发来一张日历，在比赛那天画了一颗心。我也在自己的训练表上画了一颗，每次练完，我就涂满一点。',{discipline:2,mood:3},'fit'],
  ['请雨桐帮我补拍一张，寄回去','我站在图书馆的白墙前，学着照片里那个人的样子，把手指弯了起来。雨桐按下快门，低声说，「第三排，齐了。」',{mood:4,su:6},'enjoy']
 ]);
 add('C06','02-22',4,'四座城的交接区','寒假 · 家门口','四个人分散在四座城。小满想知道，隔着几百公里怎么交接。',[
  ['phone',s=>'「'+cTeam(s)+'」语音通话中。四名队员，三种风声，一辆收废品的三轮车。'],
  ['小满','我跑到老桥底下了，换谁？'],
  ['me','先等一下。阿遥今天看店，宁宁那边还在下雪。'],
  ['','临时教练林若曦接入了通话。'],
  ['ruo','我在群里看半天了。你们究竟想传一根棒，还是想约一次见面？'],
  ['me','想听有人说，下一段我来吧。']
 ],[
  ['一人拍一段，东西从画面左边接，右边递。','阿遥递来一把葱，宁宁接住一根胡萝卜。我把四段剪到一起发进群里，队名被临时改成了「今晚炖什么」。',{edit:.5},'friends'],
  ['各挑一段家门口的路，跑完画给大家看。','我从早餐铺一路跑到河边，回家把路线画了下来。四张小地图拼在一起，穿过公园和菜市场，终点居然又是家早餐铺。',{sport:2,discipline:2},'fit'],
  ['先听阿遥讲讲店里这个年怎么过的','她放下账本，带我们看藏在柜台底下的小猫。挂断前，她轻轻说了句「下一段我来吧」。',{mood:4,stress:-2},'enjoy']
 ]);
 add('C07','03-17',4,'队长不一定跑最后','东操场 · 看台','棒次要定了。小满提出，最后一段由她来跑。',[
  ['',echo('C06','群名还叫「今晚炖什么」。小满拉着我，说今天先不谈胡萝卜。','我把寒假画的四段路拼在一起，小满指着最后一段。','阿遥家的那只猫已经长大了。小满等她发完照片，才过来叫我。','小满把我叫到看台。')],
  ['小满','你一到终点就听得见别人喊你。我听不见，我跑起来耳朵里只有风。'],
  ['me','你觉得我又会回头？'],
  ['小满','我觉得我也想撞一次线。'],
  ['','我重新看了看那张排了四遍的名单。前三棒换来换去，最后一行从来都是我的名字。'],
  ['ruo','一圈四百米。你最喜欢哪一段？']
 ],[
  ['我要第三棒，弯道出来把棒交给小满。','我们去弯道试跑了一趟。小满把手伸到背后，五根指头又开了花。「这回不用我追你了吧？」',{sport:2,mood:3},'fit'],
  ['我跑第一棒。若曦，陪我练练起跑吧。','若曦帮我喊口令，我一连练了好几趟。收工时，宁宁拿着自己画的交接路线来找我。她想跑第三棒。',{sport:1,discipline:1,ruo:4},'study'],
  ['我也想撞线。咱俩跑一趟，谁快谁跑末棒？','起跑前，我紧张得把鞋带又系了一遍。小满先到一步。我认输认得痛快，她指着第二棒那段最长的直道，「那这里拜托你了。」',{sport:2,stress:1},'friends']
 ]);
 add('C08','04-21',5,'换一个口令','东操场 · 交接区','练习赛第二回落棒。看慢放才发现，两个队伍喊了同一个口令。',[
  ['',echo('C07','小满听到邻道喊「接」，提前把手收了回去。','我刚要递给阿遥，邻道喊了声「接」，她一下子窜出两步。','我听见邻道的「接」就伸手，阿遥的棒还隔着一大截。','两根棒几乎同时递了出来。')],
  ['me','真奇怪。又听见那个声音，这次我只想赶快把棒捡回来。'],
  ['ruo','那就捡。裁判没吹哨，别自己给自己判出局。'],
  ['小满','队长，得挑个别人绝对不会喊的。']
 ],[
  ['试试喊「十七」，听见再伸手。','阿遥嫌两个字太短，喊成了「十七呀」。我们照着这声练了好几趟，越听越像家里人隔着两条巷子喊我吃饭。',{sport:2,mood:3},'fit'],
  ['报报小名吧，挑个最响亮的当口令。','宁宁的小名叫大壮。我们在操场上笑了三分钟。试了几回，满场的喊声里，果然就数「大壮」最好认。',{mood:3},'friends'],
  ['雨眠帮我录点场边的声音吧，我把口令叠上去听听。','我把几种口令分别混进同一段广播和加油声里。听得最清楚的居然是阿遥那声「到站」。定了。',{mian:4,edit:.3},'study']
 ]);
 add('C09','05-15',4,'计时器背面','器材室 · 公告栏','本月最好成绩仍然离校纪录很远。宁宁把计时器翻过来给我看。',[
  ['','背面贴着三个数字。第一次四个人同时到齐的日子，第一次不掉棒的日子，第一次有人问我们收不收新人。'],
  ['me','最后一个是什么时候的事？'],
  ['小满','昨天。有个女孩跑完半圈就走，走了半圈又跑。她问我这样行不行。'],
  ['ruo','我跟她说得问你。毕竟刚来的时候，你也老在第三个弯停下来。'],
  ['me','我要给她留哪条道？']
 ],[
  ['留一条随时能停的道，我陪她走一圈','她边走边问我十七号是第十七名吗。我指了指若曦，「是集合第一天，她专门给我留的。」',{ruo:5,mood:2},'friends'],
  ['把我们最慢的成绩也写上，贴在招新启事里','我把第一次的成绩写在最上面。小满用红笔补了一句，「含等末班车六分钟」。报名纸上很快多了三个名字。',{major:1},'study'],
  ['请她帮我报圈，再冲一次个人最好成绩','我盯着秒表，越想追上前半圈的自己，脚步越乱。最后直道却听到一个清清楚楚的声音，「还有十米！」',{sport:3,stress:1},'fit']
 ]);
 const cCall=echo('C08','十七呀','大壮','到站','接');
 const cClean=s=>(s.sport>=75?2:s.sport>=55?1:0)+(s.discipline>=60?1:0)+(s.flags.vnC04b?1:0)+(s.flags.vnC03a?1:0)>=3;
 add('C10','06-09',4,'十七号，向前','环校接力 · 东操场','发令枪响了。跑道边有人用高中时的叫法喊了我一声。',[
  ['',echo('C09','那天陪我走了一圈的女孩守在终点。她把两个手心都写满了「加油」。','看台上有张横幅。「今天不等末班车」。我一猜就知道是那三个新人。','今天报圈的还是那位学妹。我跟她说好了，最后十米喊大点声。','看台挤满了人。')],
  ['ruo','看前面。你今天只管跑你自己的那一段。'],
  ['',echo('C07','宁宁进弯。我等她的脚步声落到第三下，起跑。','这回我第一个冲出起跑线，手心里的棒被阳光晒得有点热。','阿遥的马尾在风里一跳。我伸手接稳，向那条长直道跑去。','轮到我了。')],
  ['',s=>'看台的喇叭突然响了。四周全是加油声，只有一句「'+cCall(s)+'」从里面钻出来。'],
  ['',s=>cClean(s)?'手掌合拢，棒子稳稳递了出去。小满冲线时，记分牌上的数字比我们最快的一次还少了半秒。':'棒头擦过掌心，掉在道上。那两声脆响过后，我们捡起来接着跑。最后过线的小满没有停，一路跑回我们面前。'],
  ['小满','看见了吧？'],
  ['me','看见了。这回我一直看着你。']
 ],[
  ['对照训练表，把今天的成绩写上号码布','我把每一棒的用时都核了一遍。写到最后一笔，小满握住我手腕。「等等，还有个数字。」她在下面添了个大大的四。',{discipline:2,mood:3,flag:'relayRecord'},'fit'],
  ['架好相机定时拍，若曦也得进来。','我调好构图，按下快门就往回跑。若曦往外躲了两次，最后让阿遥拽进了正中间。她手上还捏着四个人的水瓶盖。',{ruo:7,photo:.4,flag:'relayFive'},'friends'],
  ['回头找刚刚喊我的人','雨桐在看台上拼命朝旁边指。她身边的姑娘把两根手指弯成心。隔着整片操场，我也弯起手指，补上两年前空着的那格。',{mood:6,su:4,flag:'relayHeart'},'enjoy']
 ]);
 add('C11','07-16',5,'倒着走完一圈','东操场 · 暑假开放日','若曦约我去操场。她没有带秒表，也没换跑鞋。',[
  ['ruo','今天陪我从终点走回去，行吗？'],
  ['me','行。先从哪一步开始？'],
  ['ruo','就从你们四个抱在一块儿的地方。那天我特别羡慕。'],
  ['',echo('C10','我把号码布翻给她看，四下面还留着一点空。','我翻出合照，指着她攥着的那四个瓶盖。','我比了一颗不太标准的心。她笑了一下，也试了试。','看台那边吹过来一阵风。')],
  ['ruo','以前我一直觉得，站在跑道外面的人，只能看着。']
 ],[
  ['把暑假的训练表交给她，问她愿不愿意带队','她看了两遍，把「教练」划掉，改成了「一起跑的人」。第一堂课她教大家怎么认彼此的脚步声。',{ruo:7,discipline:2},'fit'],
  ['问她想不想来当一次最后一棒','她从我手里接过一瓶水，当作接力棒。经过终点时，她把瓶子高高举了起来。',{ruo:7,mood:4},'friends'],
  ['关掉运动记录，听她讲完这一圈','走到起点时已过了四十分钟。若曦看看表，「这大概是我这辈子最慢的一圈了。」',{ruo:6,stress:-2},'enjoy']
 ]);
 add('CEnd','08-28',4,'还有人要跑吗','东操场 · 报名桌','新生在号码布里挑了很久，偏偏抽中了十七号。',[
  ['',echo('C11','若曦放下训练表，跑道上还回响着几个新人练习辨认的脚步声。','若曦喝完水，还是习惯拿空瓶子当接力棒。','若曦把刚走完一圈的用时给我看。她说四十分钟的纪录还在。','若曦从操场朝我走过来。')],
  ['新生','学姐，跑一半要是掉棒了呢？'],
  ['me','捡起来呀。'],
  ['新生','要是别人已经到终点了呢？'],
  ['ruo','你问她。去年她在这个桌子前，跟你问了一模一样的话。'],
  ['me',s=>'我们队叫「'+cTeam(s)+'」。我带你去看一样东西。'],
  ['','我掀开那只旧计时器。背后那张小纸条上，已经密密麻麻写了两面。']
 ],[
  ['给她看第一次的成绩，陪她跑一趟再约下一场','我陪她跑完一圈，跟她一起记下了今天的用时。新生写下自己的名字。我接过笔，在她下面签了第二个。明年，我还想再听一次发令枪。',{flag:'relayAnother',sport:3,discipline:2},'fit'],
  ['把计时器交给她，今天由她喊开始','第一声有点轻。第二声响起来，若曦和我一起冲了出去。跑过弯道，身后传来一串新的脚步。',{flag:'relayHandover',ruo:6},'friends'],
  ['翻出队里的第一段录像，和她一起挑招新海报的照片','画面里那个总忍不住回头的姑娘又回了一次头。我把这一帧截下来，配上她想的那句「还有人要跑吗」，做成了第一张招新海报。',{flag:'relayFilm',major:2,edit:.3},'study']
 ]);

 // D · 南川来信
 add('D01','09-29',4,'纸袋上的另一行字','南川老街 · 冲印店','老师傅关了招牌灯，特地给我们留了半扇卷闸门。',[
  ['冲印店老板','那张，你说认出来是自己。我想了几天，有件事该告诉你。'],
  ['','师傅用手遮住纸袋上的电话号码。下面还有一行铅笔小字，「洗两张，第二张给举手的姑娘」。'],
  ['me',s=>s.flags.firstAuthor?'我见过那条帖子。有人说，在你这里看见了样片。':'我读高中的时候，网上到处都是这张照片。'],
  ['冲印店老板','那天一张晾在柜台，叫来买电池的人翻拍了。我发现时，人都走远了。'],
  ['mian','要停一下吗？录音笔还没开。'],
  ['me','师傅，我有三个问题。让我先问第一个。']
 ],[
  ['「送底片来的人，一共来过几次？」','师傅竖起三根手指。「第三趟带了把拆线的小剪子，说相机带得缝。」我照王老师教的，一趟一趟地把时间问清楚，记进了本子。',{major:2},'study'],
  ['「那张样片，怎么会让别的客人拿到？」','师傅没辩解。他从柜台下面找出一只布罩，说从那天起，每张待取的样片都盖着这个。「对不起，小姑娘。」雨眠在桌下轻轻握住了我的手。',{stress:-2,mian:4},'friends'],
  ['「这间店关了，纸袋都去哪儿？」','他指指两只结实的铁皮箱。「跟我回家。就是有些人，下次怕找不到我了。」我跟他约好，改天一起看看哪些人还没联系上。',{major:1},'career']
 ]);
 add('D02','10-09',3,'关门以后，信往哪儿寄','老街邮局','冲印店摘了招牌。师傅抱着一摞退回来的信，坐在邮局门前。',[
  ['',echo('D01','我把那把拆线小剪子的事写进采访本，留了个大大的问号。','他取信的时候，还用布罩盖住了信封上的地址。','师傅说，铁皮箱搁在他家饭桌下面，坐下时老踢到。','师傅给每个纸袋都编了号。')],
  ['冲印店老板','你看，街名换过，宿舍拆过，还有两封，上面写着查无此人。'],
  ['me','要不我在校报上发一则启事？'],
  ['mian','只登店名和取件办法。先让他们自己来找。'],
  ['wang','那你的名字呢？你是记者，也是来找照片的人。这两件事，你想怎么写？']
 ],[
  ['从我的纸袋写起，讲清楚我为什么找','我和王老师推敲了六遍开头。「我在这家店找到了自己的高中照片。如果你手里也有张发黄的取件单，我想听听你的故事。」',{major:3,wang:5},'study'],
  ['把版面留给师傅，我和雨眠帮他排版。','他一笔一画写完「店搬走了，人还在」。我和雨眠商量着，在这行字下面添上取件办法。第一张印出来，师傅折起来寄给了以前的学徒。',{mian:4},'friends'],
  ['找编辑商量借用校报信箱，我来转三个月的信。','我跟编辑谈好借用期限和收信时间，拿到一把小钥匙。信箱在最底下一排，开门的时候得单膝跪下。',{discipline:2,biz:.3},'career']
 ]);
 add('D03','11-10',2,'红带子是我缝的','新闻楼 · 收发室','第一张寄给冲印店的明信片上，画着一台歪歪扭扭的相机。',[
  ['',echo('D02','我的启事剪报寄回来了。纸角粘着一张明信片。','师傅的学徒转来一张明信片。','我在最底下一排信箱里，摸到一张硬硬的明信片。','收发室递来一张明信片。')],
  ['phone','红带子是我缝的。针脚不好，劳驾，别登照片。'],
  ['me','她怎么知道我在找这条带子？'],
  ['mian','明信片背后还有字。你拿反了。'],
  ['','「听师傅说有人找我。相机是我的，按快门的人我不认识。南川中学，器材室，江阿姨。」'],
  ['me',s=>s.flags.photoAuthor?'那张图左下角露出来的，果然是相机带。':'我把旧帖里的图放大，左下角露出半截旧得发白的红带子。'],
  ['wang','别急着写结论。她的相机怎么到了别人手里？']
 ],[
  ['请江阿姨讲讲最后一次借相机的事','我先问相机借给了谁。电话里传来钥匙串晃动的声音。「那天每个人只能拍一张。拍完，还得往下传。」王老师指了指我的笔记，「这句留着。」',{major:3,wang:4},'study'],
  ['请江阿姨画张座位图，和雨眠一起找相机走过的路线','图上画了看台和摊位。我和雨眠对着图核了一遍，那条长长的虚线从最后一排一直绕到裁判席。',{major:2,mian:4},'career'],
  ['寄去一卷新线，附上我的回信','三天后她寄回半条红布。「还剩这些。以后你肩带磨破了，垫上，不勒。」',{mood:4},'friends']
 ]);
 add('D04','12-16',4,'第三十六格','新闻楼 · 暗房门外','江阿姨寄来运动会的活动单。三十六格胶卷，三十六位临时摄影师。',[
  ['',echo('D03','我把那句「拍完就往下传」抄在纸边。','江阿姨画的虚线一直连到裁判席。我顺着线，一个座位一个座位数过去。','我用那半条红布当了书签。翻到这页，正好压着一份手写的名单。','我把活动单铺在桌上。')],
  ['me','规则是坐在看台最后一排的人拍第一张，拍完就把相机递出去。'],
  ['mian','你那张在第几格？'],
  ['me','三十六。按完，就得把整卷交回器材室。'],
  ['','活动单最下面印着「请在这里写下你拍的人」。最后一栏本该是我的名字，却写着「我妈」。'],
  ['mian','你记得那时候，你身后有谁吗？']
 ],[
  ['问雨桐有没有拍到看台的另一边','雨桐回了一张曝光过头的全景。我和她对着旗杆找到了当时的位置。跑道外侧，一排人在收遮阳棚，手举得比我还高。',{major:2,su:5},'friends'],
  ['带上照片，和师傅一起核对底片的格号','我把照片和底片对着看，师傅递来放大镜。「三十六，没错。你再看看，两边各少了什么？」相纸上，连旗杆都被裁掉了。',{major:3,photo:.3},'study'],
  ['请雨眠和我重新画一次取景框','用纸板裁出的长方形慢慢移向门边。我一站到中间，原本靠边的那个人就只剩一只手。',{photo:.4,mian:5},'career']
 ]);
 add('D05','01-21',3,'借我站回去一分钟','高中 · 旧看台','寒假回到母校，跑道已经翻修。只有一根生锈的旗杆还在老地方。',[
  ['su',echo('D04','那天我拍的全景就是这儿。遮阳棚在旗杆底下。','你说照片被裁过。咱们往后再退一步试试？','纸框借我瞧瞧。你站到那块白漆旁边。','你站在那儿，我试试看。')],
  ['me','我当时刚跑完，有人喊「这边」，我以为是叫我。'],
  ['su','等下。你身后有个窗口。'],
  ['','旗杆正对着广播站。走近才看清，门口贴着值班老师留下的旧纸条。'],
  ['me','「运动会期间，家长志愿者在此领水。」']
 ],[
  ['找广播站要一份能公开的节目单','最后一项是感谢志愿者，备注里有行小字，「由家属点播」。我把时间抄下来。',{major:3,discipline:1},'study'],
  ['请江阿姨替我转交一封给志愿者的信','我在信里写明采访的来意和自己的电话。江阿姨把信装进红色布袋。「每年开学大家还会回来的，你等我消息。」',{major:1},'friends'],
  ['从那扇窗反拍一张跑道','取景框里，雨桐远远冲我招手。我第一次发现，站在窗里的那个人，也会下意识举手。',{photo:.6,su:4},'career']
 ]);
 add('D06','02-18',5,'电话里的小孩','家里 · 阳台','江阿姨转达了我的请求。当年的志愿者回了电话。',[
  ['',echo('D05','江阿姨核对了节目单，找到了最后那首歌的点播人。','江阿姨的红布袋终于送到了对方手里。','江阿姨把那张从窗口拍的跑道给志愿者看，有人认出了自己的位置。','阳台上有点冷。我把手机贴近耳边。')],
  ['志愿者','我女儿那年跟你一个年级。她说想拍一张我在学校上班的样子。'],
  ['me','您在广播站工作吗？'],
  ['志愿者','那天帮忙发水。平时我在外地，一年也去不了学校一次。她说这样就像天天都能看见我。'],
  ['','电话那头隐约传来一声「妈，别说了」。她笑起来，把电话递给了女儿。'],
  ['阿禾','你就是跑道上招手的那个同学？我有件事一直没敢跟你讲。']
 ],[
  ['「这段咱们私下聊，不录音。你慢慢说。」','我放下录音笔。阿禾小声说，她看到网上那张照片时，本来想认领，评论里全在猜哪个男生喜欢我。她就把回复删了。',{major:2},'friends'],
  ['「先听听我那天为什么回头，好吗？」','我说认错了人，她说喊错了方向。电话两头都安静了一下，接着一起笑了起来。',{mood:4},'enjoy'],
  ['「要是电话里难开口，你愿意写信给我吗？」','第二天，她拍来一张写了一半的信纸。开头是「照片里还有一个人，请你帮我找回来」。我把这句话抄在采访本上，旁边写下要跟她核实的细节。',{major:3},'study']
 ]);
 add('D07','03-09',4,'给举手的姑娘','老街邮局 · 长凳','阿禾带来半张取件单。撕口刚好和师傅留在纸袋上的那半张合拢。',[
  ['阿禾','拍完那卷我就跟妈妈搬走了。等我想起来，手机也换过号了。'],
  ['me','袋子上那句「第二张给举手的姑娘」，你写给谁的？'],
  ['阿禾','给你啊。我妈老说，那个女孩子笑得那么开心，应该送她一张。'],
  ['冲印店老板','今天总算能在这儿画个勾了。底片也在，收好。'],
  ['','阿禾把最后一格举到天光里。我的肩膀旁，有一只手，一张只露出一半的笑脸。'],
  ['阿禾','妈在这儿。']
 ],[
  ['阿禾，要不要先把第一张给妈妈看？','我替她举着照片。她拨通视频电话，问妈妈能不能录下这次取件。妈妈点点头，隔着屏幕指着照片边缘，「再往旁边一点就是我了。我还攥着你那瓶水呢。」',{mood:5},'friends'],
  ['请她授权，试着把整格重新印出来','师傅借来一台老放大机。我调焦，阿禾压相纸，第一张出来的时候，三个人的手都有点抖。',{photo:.6,major:2},'study'],
  ['问师傅能不能拍下他在取件单上打勾的那一刻','他同意只拍手。我把镜头推近，按下录像键。师傅手上的铅笔顿了顿，把那个小勾一直拉到格子外面。',{photo:.5},'career']
 ]);
 add('D08','04-13',3,'可以不把我放进去吗','新闻楼 · 样片室','短片初剪只有我们三个人看过。雨眠看完，把耳机摘下来搁在桌上。',[
  ['',echo('D07','阿禾和妈妈同意用那天的视频通话声。片尾接上了雨眠的镜头。','暗房里重印的那一段刚播完，片尾接上了雨眠的镜头。','师傅那支铅笔在取件单上落了勾，片尾接上了雨眠的镜头。','片子快放完了。')],
  ['mian','你在结尾加了我蹲在邮筒边上收音的那段。'],
  ['me','嗯。我挺喜欢的，你听信掉下去的声音，一下子就笑了。'],
  ['mian',s=>s.flags.privatePic?'还记得刚开学那张合照吗？那次我说只留在寝室。':'我好像总得先解释一下，为什么不想让人看见我的脸。'],
  ['me','对不起。我应该先问你。那段删掉。'],
  ['mian','可我舍不得那个声音。要不，咱们再听一次？']
 ],[
  ['保留信落下的声音，让画面黑三秒','黑到第二秒，耳机里传来轻轻一声笑。雨眠点了点时间线，「这里，把我的名字打出来。」',{edit:.6,mian:6},'study'],
  ['把剪辑台让给雨眠，请她自己收尾','她把我拍到的地面裁出一小块。门缝里透出的阳光闪了一下，信落进去了。',{mian:7,mood:3},'friends'],
  ['雨眠，你来讲怎么听出区别，我只录声音。','我调好录音电平，等雨眠把两只信封挨个投进去。她对着话筒小声说，「听，薄的那只装着明信片，重的那只，里面有照片。」',{mian:5,major:2},'career']
 ]);
 add('D09','05-19',4,'题目里那个男生','校报编辑室','校报样版送来了。标题多出了一个从来没有出现过的人。',[
  ['me','「藏在毕业照里的暗恋，终于等到他的回信」。他是谁？'],
  ['wang','你们的原题是什么？'],
  ['me','《第三十六格》。'],
  ['mian',echo('D06','阿禾连那条回复都没敢发出去。结果现在又绕回这里。','你和她那天笑了那么久。到底哪里像暗恋了？','她信里写着「还有一个人」。有人只读到了这里吧。','我把阿禾的信读了三遍，实在找不到这个人。')],
  ['wang','今晚截版。你们想换个题目，撤下来，还是把这张样版也写进去？']
 ],[
  ['换成「她想拍妈妈在学校上班的样子」','我把改好的标题念给王老师听。他搁下了红笔。阿禾打来电话，说妈妈抱着手机读了三遍，问报纸在外地能不能买到。',{major:3,wang:5},'study'],
  ['撤下整版，和雨眠把稿子分头送给当事人看','我和雨眠忙着逐个核对地址。截版前一分钟，空位换成了校园失物招领。雨眠指着第一条，「我那只耳机原来在这儿。」',{discipline:2,mian:5},'friends'],
  ['改回《第三十六格》，征得同意后把改题的事写进后记','后记比正文多出三百字。王老师把红笔递给我，「这回你自己决定，哪句能删。」',{major:3,wang:4},'career']
 ]);
 add('D10','06-15',2,'信箱里塞不下的包裹','新闻楼 · 收发室','师傅打来电话，最后一箱待取照片只剩六袋。有人想把它们买下来。',[
  ['',echo('D09','寄给阿禾妈妈的那份报纸退回来了。师傅说他替我问问新地址。','那篇撤下来的稿子，师傅也收到了。他说名字都对，自己念了三遍。','师傅刚读到后记，讲了两句改标题的事，就把话锋一转。','师傅问我有没有空。')],
  ['冲印店老板','有个人想买我家那几个没人取的纸袋。说做个老街展览，摆一面墙。给的钱足够我再租半间铺子。'],
  ['me','纸袋里的人知道吗？'],
  ['冲印店老板','就是找不着他们，我才来问你。这回，我记得先把布罩盖上了。'],
  ['mian','墙的尺寸有吗？我想到一个法子。'],
  ['','她把六只空信封摆在窗前，逆着光，影子清清楚楚地落在了墙上。']
 ],[
  ['和雨眠做一面空信封墙，每只信封留一道取件口','我写好取件说明，和雨眠把空信封一只只挂上去。有人从取件口塞进一张新纸条。「我的照片已经拿到了，能不能留在这儿给下一个人看？」',{major:2,mian:4},'study'],
  ['问问已经取到照片的人，谁愿意把自己的照片借来展出','我挨个问过，记下每个人愿意展出哪张、展多久。第一位报名的是师傅。他拿来一张年轻时的工作照，玻璃柜台亮得像水。',{discipline:2},'friends'],
  ['请展方付费租借老设备，纸袋仍归师傅','展方答应只借老机器。师傅把放大机擦了两回，说讲解那天他想自己来。',{biz:.6,discipline:2},'career']
 ]);
 add('D11','07-21',5,'放映前的最后一封信','老街 · 露天放映场','阿禾和妈妈同意在老街放一次未裁的相片。轮到我签字了。',[
  ['',echo('D10','六只空信封挂在墙上，最边上一只被风吹得轻轻鼓起来。','师傅年轻时的工作照旁边，已经挂上了十几张街坊送来的照片。','放大机前排起长队，师傅讲起当年的规矩，连水都顾不上喝。','老街的展览开了。')],
  ['mian',echo('D08','黑场那三秒也在。你听，信落下来了。','最后那道门缝的光，投出来比想象中还亮。','我录的两只信封，音响师听完也分不出来。','片子试过了，声音没问题。')],
  ['me','我找了快一年，刚才才想起来。我自己也可以说，不想给人看。'],
  ['wang','放映机在你手里。我们等你。']
 ],[
  ['原照只放今晚这一次，我来讲被裁掉的那半张脸。','我对着话筒，讲起阿禾那天想拍的人。第一排的阿禾站了起来，指给妈妈看她在银幕上的位置。观众跟着她的手，第一次往我身后看。',{major:3,flag:'screenOnce'},'study'],
  ['问过阿禾和妈妈，换成我们今天的合照','她们都说好。银幕上，我们三个人一起举手。有人问谁按的快门。雨眠从后排举起第四只手。',{mian:6,flag:'screenNow'},'friends'],
  ['原照我想自己留着。剪掉这张，只放找信的过程。','我剪掉原照，把开头那段拆信的镜头又接了回来。散场时有个姑娘走过来，问我，信箱还收不收信。',{edit:.5,major:2,flag:'screenLetters'},'career']
 ]);
 add('DEnd','08-29',4,'南川来信','南川大学 · 收发室','九月的校报快印好了。编辑问我，那个小小的信箱还要不要留。',[
  ['',echo('D11','那次放映后，我把原照装回纸袋，系上一小截红带子。今天信箱里又多了一封信。','阿禾和妈妈同意把那张合照贴在剪辑室门口。雨眠在旁边画了第四只手，每个路过的人都会跟着举手。今天门下多了一封信。','散场时问起信箱的姑娘，今天真的寄来了一封信。','收发室的门下塞进一封信。')],
  ['mian','收件人写的是「给举手的姑娘」。'],
  ['me','又是阿禾？'],
  ['mian','拆开看看。'],
  ['','里面装着今年迎新站的照片。画面中央没人，边缘却有一只举起来的手。背面写着，「这是我第一次来南川，能教教我，怎么拍到自己想拍的人吗？」'],
  ['me','这次，我得亲手回信。']
 ],[
  ['「先走近一点，问她愿不愿意。」把这封回信写成专栏。','我和王老师改完最后一稿，九月校报最下方多了一个窄窄的栏目。《南川来信》，第一期，写给第一次举起相机的人。',{flag:'lettersColumn',major:4,wang:5},'study'],
  ['「明天四点，老街见。带上相机，咱们一起拍。」','雨眠往我包里多塞了一块电池。第二天在老街，我和新生轮流取景，雨眠站在画面边上，等我们开口才把手举起来。',{flag:'lettersWalk',mian:6,photo:.5},'friends'],
  ['「先告诉我，那只手是谁的？」把这个问题拍成短片的开头。','我在信封上工工整整写下自己的名字，贴好邮票。架好相机，我对着镜头念出这个问题，又把寄信的画面剪在后面。',{flag:'lettersFilm',edit:.6,camera:.5},'career']
 ]);
 return list;
}

;
const vnAxes=['A','B','C','D'];
const inviteBand80=s=>s.vn?.snapshot?(s.vn.inviteBand80??30):6;
const freezeInvites80=s=>{
 if(!s.vn.snapshot){s.vn.inviteBand80=inviteBand80(s);s.vn.snapshot=vnScore(s)}
};
const vnTitles={A:'一桌人间烟火',B:'镜头里的我',C:'听见发令枪',D:'南川来信'};
const vnDays={A:'探店试拍',B:'线上试镜',C:'接力试训',D:'老街采访'};
const vnActions={A:'cafe dinner club bake home cook solo shoot',B:'photo practice thrift model train assist shop improv retouch',C:'workout swim danceFit stretch walk spa',D:'class review photo press seminar edit transcribe proof'};
const vnTests={
 A:[['appetite',42.2],['taste',1.6],['cook',.35],['greed',46]],
 B:[['aura',81.5],['camera',1.15],['style',1.1],['fame',20]],
 C:[['sport',78],['discipline',73.2],['mood',83],['stress',25]],
 D:[['study',86],['photo',2.1],['major',18],['edit',1.2]]
};
function vnInit(s){
 if(!s.vn&&s.id==='sep'&&s.date==='2026-09-01'&&!s.flow&&!s.pending&&!s.decisions?.length&&!s.seen?.firstTable)s.vn={v:1};
 if(!s.vn)return;
 s.qing??=0;
 if(s.date==='2026-09-01'&&!s.seen.firstTable&&!s.vn.wx&&!s.chat?.sent?.dorm&&!wxRoommates.some(k=>s.chat?.sent?.[k])){
  s.vn.wx={phase:'before',friends:[],joined:false};
 }
 const v=s.vn;v.picks??={};v.points??={A:0,B:0,C:0,D:0};v.route??='';v.book??=[];v.album??=[];
}
function recordRouteDay(log,keys){
 const counts=(k,rec)=>keys.includes(k)&&(kind76(k)<0||completedNight77(log,k,rec));
 let n=0;
 log.keys.forEach((a,i)=>{
  if(counts(a,i===5?log.night76:null))n+=({M:1,R:.6,A:.2,X:0}[log.intent?.[i]]||0)
 });
 if(log.late75&&counts(log.late75,log.late76))n+=.5;
 return Math.min(3,n)
}
function vnScore(s){
 const v=s.vn;if(v?.snapshot)return v.snapshot;
 const gifts=v?.dormGifts||{},peer=k=>s[k]-(gifts[k]||0);
 const gained={A:Math.max(s.zhou/2,peer('ke')-25),B:Math.max(s.su-51,s.qing||0)*2,C:peer('ruo')-12,D:Math.max((peer('mian')-15)*.6,s.wang-65)};
 const effective=k=>isSlow(k)?forecast79(s,k):precise(s[k]);
 const scores={};
 for(const key of vnAxes){
  let active=0,core=0;const keys=vnActions[key].split(' '),direct=keys.filter(k=>!['class','homework9','proof','transcribe'].includes(k));
  for(const log of s.logs){
   if(log.date>'2026-09-23'||log.date<'2026-09-01')continue;
   active+=recordRouteDay(log,keys);if(key==='D')core+=recordRouteDay(log,direct)
  }
  const actions=precise(Math.min(30,active,key==='D'?core+8:30)),tests=vnTests[key].map(([k,n])=>[k,n,effective(k),k==='stress'?effective(k)<=n:effective(k)>=n]);
  const stats=tests.filter(t=>t[3]).length*5,friends=precise(clamp(gained[key]/2,0,10)),choice=Math.min(10,v?.points?.[key]||0);
  scores[key]={actions,stats,friends,choice,tests,total:precise(actions+stats+friends+choice)}
 }
 return scores
}
function vnRank(s){
 const score=vnScore(s);return vnAxes.slice().sort((a,b)=>score[b].total-score[a].total||score[b].choice-score[a].choice||score[b].actions-score[a].actions)
}
function vnOffers(s){
 const score=vnScore(s),best=Math.max(...vnAxes.map(k=>score[k].total));
 return vnAxes.filter(k=>precise(best-score[k].total)<=inviteBand80(s)||s.vn?.trial===k)
}
function vnTrialSlot(s){
 const d='2026-09-23';
 return [4,5,3,2,0].find(i=>!campusAt({...s,date:d},d,i))
}
function vnIsTrial(s,i){
 return !!s.vn?.booked&&s.date==='2026-09-23'&&s.vn.slot===i
}
function vnTrialAct(s,log){
 const k=s.vn.tryKey;
 const [action,where,text,effects]={
  A:['cafe','校门口馄饨摊','可可把话筒塞进我手里。我尝了口汤，刚说到第三个字，一颗馄饨滑回了碗里。她说这条最好，别剪。',{taste:.3,ke:3,stress:2}],
  B:['practice','空教室','最后一遍，雨桐忽然收走了提词板。屏幕里的我愣了愣，居然还接得上。',{camera:.3,su:3,stress:2}],
  C:['workout','田径场','第三棒交到我手里，若曦没松手。等我说了声「接稳了」，她才笑着放开。',{sport:1.5,ruo:3,stress:4}],
  D:['photo','南川老街','王老师把话筒递给我。卖藕的阿婆说着说着，给我搬了一把小凳子。',{major:1,wang:3,stress:2}]
 }[k];
 fx(s,effects);s.vn.trial=k;log.actions.push(vnDays[k]);log.notes.push('完成'+vnDays[k]+'，收到明天的正式邀请。');
 return {action,where,text}
}
function vnDay(s,log){
 if(!s.vn)return;
 if(s.flags.nightRest&&log.date==='2026-09-12'){fx(s,{stress:-3});delete s.flags.nightRest}
 if(log.date==='2026-09-23')freezeInvites80(s);
 if(last(log.date)===log.date&&s.vn.album.length&&s.vn.album.length<14&&s.vn.album.at(-1)?.date!==log.date)vnPhoto(s,log.date)
}
function vnPhoto(s,date=s.date){
 const dress=s.closet.find(a=>a.i===39);
 s.vn.album.push({date,weight:round(s.weight),ids:wornIds(s),fit:dress?fitInfo(s,dress).label:'已收起'})
}
const vnShared=commonStories().map((e,i)=>({...e,num:i+1,main:true,when:s=>!!s.vn}));
const vnNew=vnBranches().map(e=>({...e,main:true}));
// For new students, the autumn meeting is exploratory. The contract and
// its targets take effect only after an explicit job search in spring.
const autumnDeal813=events1.find(e=>e.id==='firstDeal');
events1.push({
 id:'intent813',date:'2026-11-24',slot:4,title:'第三个签字位',where:'传媒公司会议室',
 when:x=>!!x.job813&&x.flags.channel,
 body:'传媒公司想约你们春天再谈合作。今天只留一份意向书，不接单，也没有报酬。',
 lines:()=>[
  ['项目经理','你们发在账号上的片子，我们都看了。春天有兴趣一起做吗？'],
  ['ke','我们还有期末考试呢。先说好，寒假我要回家。'],
  ['项目经理','今天只留个联系方式，不用交片，也没有报酬。过完年再谈。'],
  ['','意向书上印着两条横线。雨眠把刚拔下来的笔帽扣了回去。'],
  ['mian','那我签在哪儿？'],
  ['me','等一下。我们有三个人。']
 ],
 choices:[
  ['给雨眠添一行，春天再听听报价','可可在纸边多画了一条线。雨眠写下名字，提醒我下次记得带笔。',{flag:'intent813',mian:5,ke:3},null,'friends'],
  ['把考试周圈出来，约好开学再谈','我把校历夹进文件袋。不管到时候做不做，先把考试周空出来。',{flag:'intent813',study:1,biz:.2},null,'study'],
  ['婉拒，先拍我们自己的片子','走出写字楼，三个人转头就钻进了一家面馆。谁也没拿相机。',{flag:'indie',mood:6,ke:3},null,'enjoy']
 ]
},{
 ...autumnDeal813,id:'springDeal813',date:'2027-03-24',slot:4,
 when:x=>x.flags.intent813&&canEarn813(x)&&!x.flags.signed,
 body:autumnDeal813.body.replace('12 月起签六个月','4 月起签两个月'),
 lines:x=>[
  ['','春雨落在会议室的玻璃窗上。上次我们多画的那条横线，新合同上又不见了。'],
  ['项目经理','四月起，先签两个月。每周三条视频，团队每个月保底两万。'],
  ...vnLegacy(autumnDeal813,x).slice(1)
 ]
});

const vnOld=[...events1,...extra,...summer].map(e=>{
 const oldOnly=vnShared.some(o=>o.id===e.id),main=!extra.includes(e);
 return {...e,main,oldOnly,when:s=>(!oldOnly||!s.vn)&&(!e.when||e.when(s))&&(!s.vn||e.id!=='unusedShot'||s.vn.route==='A')}
});
// The half-year decision belongs to the player. Opting in never books a shift.
const springJobs813={
 id:'springJobs813',date:'2027-03-01',slot:4,main:true,title:'公告栏前的空白格',where:'南川大学 · 新闻楼',
 when:x=>x.job813?.choice==='wait',
 body:'新学期第一天，雨眠在公告栏前停下来。春季兼职开始招人了。',
 lines:x=>[
  ['','新闻楼门口换了张新海报。下面一排电话号码，被人撕得只剩两条。'],
  ['mian','你来得正好，替我按一下这个角。'],
  ['','我按住那张一吹就卷起来的纸。雨眠举着手机，往后退了两步。'],
  ['mian','校报缺人校对，录音室也招人整理采访。你这学期想找份工作吗？'],
  ['','手机振了一下。爸爸刚寄来这个月的生活费，又单独发来一句话。'],
  ['爸爸','钱收到了吧？你上回来电话，说箱子那个轮子修好了没有？'],
  ['me','都来南川半年了，他还记着那个轮子。'],
  ['mian','先拍下来吧。你看，最下面还写了，得把能来的时间填上。'],
  ['','我划开新课表，拇指在一格一格的颜色上慢慢挪过去。']
 ],
 choices:[
  ['开始找工作，先看我能做什么','我把招募信息存进手机。符合条件的工作可以自己排进日程。',{}],
  ['先不找，把空档留给自己','我把照片留在手机里。以后想找工作，随时能在「手机 · 经营」里开始。',{}]
 ],
 answers:(x,i)=>i?[
  ['me','我想先把这学期的课上顺。照片也发我一份，好不好？'],
  ['mian','好。今天没安排的话，陪我走回去？'],
  ['','我给爸爸回了一句「收到啦」，把手机揣回口袋。以后想找工作，再打开手机里的「经营」就好。']
 ]:[
  ['me','我想试试。先看看哪份工作能跟课表错开。'],
  ['mian','我把照片发你。有的要带作品，有的得问问认识的人。'],
  ['','我给爸爸回了一句「收到啦」，把招募信息存到了手机里的「经营」。']
 ]
};
function jobHunt813(x){
 return !x.job813||x.date>=springJobs813.date&&x.job813.choice==='seek'
}
// Adopt the spring choice for uncommitted early saves. Never revoke an active job,
// cancel an accepted offer or replay a transfer when a saved game is loaded.
function adoptJobs813(x){
 if(x.job813||x.id!=='sep'||x.date>springJobs813.date||x.pending||x.flow||x.flags.signed||x.flags.channel||x.flags.brand||x.flags.modelJob||x.mobile?.offers?.length)return;
 const paid=p=>p&&(Object.hasOwn(work813,p.id)||p.spare&&Object.hasOwn(work813,p.spare.id));
 if(Object.keys(work813).some(k=>x.paths?.done?.[k]||x.habit?.[k]))return;
 if([x.plan,x.routine,...Object.values(x.planned||{})].some(a=>Array.isArray(a)&&a.some(paid)))return;
 x.job813={choice:'wait'}
}
function springCard813(x){
 if(!x.job813||x.job813.choice==='wait'||x.date<springJobs813.date)return '';
 const open=jobHunt813(x);
 const list=workList813(x);
 return `<button type="button" class="workEntry813" onclick="jobsBoard813()">
  ${icon('work',20)}<span><b>${open?'工作机会':'春季招聘'}</b><small>${open?'有 '+list.filter(k=>k.ready).length+' 项可选 · 查看要求':'暂不找工作 · 有空时再看看'}</small></span>${icon('right',16)}
 </button>`
}
function jobsBoard813(){
 if(!s.job813||s.date<springJobs813.date||s.job813.choice==='wait')return;
 const open=jobHunt813(s),list=workList813(s).sort((a,b)=>Number(b.ready)-Number(a.ready));
 const rows=list.map(({id,name,need,ready})=>{
  const path=id==='channel'?'手机 · 短视频':id==='live'?'周中傍晚':'日程 · 工作';
  return `<div class="workRow813"><div class="row"><b>${esc(name)}</b>${open?`<small class="${ready?'workOpen813':''}">${ready?path:'条件未满足'}</small>`:''}</div><small>${esc(need)}</small></div>`
 }).join('');
 modal('工作机会',`<div class="stack"><small>${open?'满足条件后可以自己安排工作，父亲每月照常寄生活费。':'可以先看看招募条件。开始找工作后，符合条件的项目才会开放。'}</small>
 <button class="btn main" onclick="${open?'gotoPage(8)':'startJobs813()'}">${open?'去排日程':'开始找工作'}</button>
 <div>${rows}</div></div>`)
}
function startJobs813(){
 if(s.job813?.choice!=='later'||s.date<springJobs813.date||!s.seen.springJobs813)return;
 s.job813.choice='seek';s.job813.started=s.date;
 draw();jobsBoard813()
}

const fixed=[...vnShared,...vnNew,...vnOld,springJobs813].sort((a,b)=>a.date.localeCompare(b.date)||(a.slot??3)-(b.slot??3));
const allEvents=[...fixed,...encounters];
function byId(id,state){
 if(state?.clinic80&&/^check80-\d{4}-\d{2}-\d{2}$/.test(id)){
  const d=id.slice(-10);
  if(d===nextVisit80(state)||state.clinic80.reports.some(r=>r.date===d))return checkEvent80(state,d)
  return null
 }
 const e=allEvents.find(e=>e.id===id&&(state?.vn?!e.oldOnly:!e.num))||vnShared.find(e=>e.id===id);
 if(!e)return state&&typeof id==='string'&&id.startsWith('special-')?calendarLookup(id,state):null;
 if(e.id==='xThirdTable'&&state?.job813&&!jobHunt813(state)){
  const choices=e.choices.slice(),c=choices[0],gain={...c[2]};
  delete gain.cash;
  choices[0]=[c[0],c[1],gain,...c.slice(3)];
  return {...e,choices}
 }
 if(e.num===3&&state?.vn&&(state.cash<12||isFull(state))){
  const choices=e.choices.slice(),c=choices[2];choices[2]=['今天先不点啦。若曦，明早跑步带我一个？',c[1],{ruo:3,flag:'earlyWalk'},...c.slice(3)];
  return {...e,choices,answers:(s,i)=>i===2?[['ke','收到，那就先不点。'],['ruo','六点操场见！跑完一起去东门豆浆铺。']]:e.answers(s,i)}
 }
 if(id==='augMakeup'&&state){
  const choices=e.choices.map(c=>c.slice()),g={...choices[0][2]};
  if(!state.flags.failed)delete g.study;
  if(!state.flags.peRetry)delete g.sport;
  choices[0][2]=g;return {...e,choices}
 }
 if(!state?.vn||e.num||!e.main||!['firstKey','secondChance','julyTripod','halfBook','oldClass'].includes(id))return e;
 const o={...e,choices:e.choices.map(c=>c.slice())};
 if(id==='firstKey'){
  o.body='周予安把钥匙放在餐桌上。钥匙圈里挂着一只小布丁。\n「我在店里走不开的时候，你可以先进屋等我。要是觉得太快了，我就先收着。」';
  o.choices[0]=['收好备用钥匙，约好进门前打电话','「行，那我也得先敲门。」他说。\n「这可是你家。」\n「可你在里面啊。」',{flag:'spareKey',bond:5,zhou:6,trust:6},null,'love'];
  o.choices[1][0]='只在周日过来，一起做晚饭';o.choices[1][1]='每周日空出两个小时，一起选菜谱。他给我发来的第一张照片是焦掉的煎蛋。';
  o.choices[2][0]='钥匙先放他那儿，把周五留给室友';
 }
 if(id==='secondChance')o.body='小馆打烊了，周予安把长凳搬到门口。下过雨的路面亮得像河。他轻轻往边上挪了一点，留出一个人的空位。\n「九月五号那晚，其实我不用坐船。我家就在码头这边。」\n「我只是想跟你多坐一会儿。今天直接问了。知晴，愿意和我交往吗？」';
 if(id==='halfBook')o.body=o.body.replace('和你的第一个半年','从渡口那天算起，半年了');
 if(id==='oldClass')o.body='雨桐把九月发来过的样衣又改了一版。手机上跳出她的语音。\n「上回聊的是试拍，这次是我店里的正式合作。开学后，愿意坐下来谈谈吗？」';
 if(id==='julyTripod'){
  const days=state.loveStart?Math.round((utc(state.date)-utc(state.loveStart))/DAY)+1:0;
  o.choices[0][0]=(days>0?'在一起第 '+days+' 天，':'')+'今晚换我给你做饭？';
  o.choices[0][1]=o.choices[0][1].replace('「300」',days?'「'+days+'」':'今天的日期')
 }
 return o
}
function vnCapture(s,e,i){
 if(!s.vn||!e.main)return null;
 const v=s.vn,leader=vnRank(s)[0],lines=e.lines?.(s,leader)||vnLegacy(e,s)||[];
 const c=e.choices[i],after=e.answers?.(s,i)||[['',c[1]]];
 const item={id:e.id,i,pick:c[0],lines:[...lines,['me',c[0]],...after],name:heroName(s),ids:wornIds(s),kg:s.weight};
 v.book.push(item);
 if(e.num){
  v.picks[e.id]=i;
  if(e.id==='firstTable'){
   v.dormGifts=Object.fromEntries(['ke','ruo','mian'].map(k=>[k,Math.max(0,Math.min(100-s[k],c[2][k]||0))]))
  }else if(e.num<15)for(const k of vnAxes)v.points[k]+=c[5]?.[k]||0;
  if(e.num===11&&s.flags.startLine)fx(s,{ruo:5});
  if(e.num===13){
   if(!v.album.length){
    const weight=startKg979(s),item=starterClothes(weight,'2026-09-01')[0];
    v.album.push({date:'2026-09-01',weight,ids:[39],fit:fitInfo({weight},item).label})
   }
   vnPhoto(s)
  }
  if(e.num===14){v.tryKey=vnAxes[i];v.slot=vnTrialSlot(s);v.booked=false}
  if(e.num===15){
   freezeInvites80(s);v.route=vnAxes[i];v.final=v.snapshot[v.route].total+30;
   v.byTrial=v.trial===v.route&&precise(v.snapshot[leader].total-v.snapshot[v.route].total)>inviteBand80(s);
   if(v.route==='A')s.flags.channel=true;
  }
  if(e.num===3||e.num===10){
   const snack=(e.num===3?['甜品店小蛋糕','分食小蛋糕',c[2].flag==='earlyTea'?'果茶':'','半份甜品']:['炸鸡和奶茶','两块炸鸡'])[i];
   if(snack&&s.flow)s.flow.log.snacks.push(snack)
  }
 }
 return item
}
function vnAfter(s,e,c,item,auto){
 if(!item||!e.num)return chatStory(s,e,c);
 if(e.chat){
  const contact=e.contact==='306'?'dorm':e.contact;
  ensureChat(s);
  if(chatAllowed(s,contact)&&item.lines.every(([key])=>key==='me'||(contact==='dorm'?['ruo','ke','mian'].includes(key):key===contact))){
   for(const [who,t] of item.lines){
    chatPush(s,contact,t,who,s.date);
    if(!auto)s.chat.threads[contact].at(-1).read=true
   }
  }
  return
 }
 if(e.id==='channelStart'){chatAdd(s,'dorm',({A:'第一期发出去啦！谁也别熬夜刷评论，尤其是我。',B:'第一张试镜照出来了？快来讲讲今天棚里发生了什么。',C:'今天试训跑得怎么样？下次比赛我去占个好位置！',D:'雨眠说你们找到一张老照片，回来慢慢讲给我听。'})[s.vn.route],'ke');return}
 if(e.id==='ferryDate'){chatAdd(s,'zhou','船票收好了。下次不用跑，我等你。');return}
 if(e.id==='firstTable'&&s.vn.wx)return wxMeet(s,auto);
 if(e.id==='firstTable'||e.id==='oldFinish')chatStory(s,e,c)
}

;
// 旧日程保留原有条件和选项。这里仅按读档时的经历切换台词。
function vnLegacy(e,s){
 const f=s.flags||{};
 const n=t=>['',t],me=t=>['me',t],ke=t=>['ke',t],mian=t=>['mian',t],ruo=t=>['ruo',t],
       zhou=t=>['zhou',t],su=t=>['su',t],wang=t=>['wang',t];
 switch(e.id){
  // 旧存档在开学途中读入时，沿用原时间线。
  case 'firstTable':return [
   ke('都往我这边挤挤。三，二……'),
   ruo('谁的箱子！'),
   n('行李箱顺着地砖滑了出去。咔嚓。'),
   me('拍到了。四个人，八只手，救一部手机。'),
   ke('给我看看，给我看看！我要把这张发到……'),
   n('雨眠还在笑，一只手却挡住了屏幕上自己的脸。'),
   mian('能别把我的脸发出去吗？')
  ];
  case 'namePhoto':return [
   wang('今天只交一张。题目叫《有人在等你》。'),
   me('老师，等谁都行？'),
   wang('那得看你拍得出谁在等了。'),
   n('我从天台往下看。美食社的周予安举着一只写了 07 的焦糖布丁，手腕都举酸了。'),
   zhou('最后一份，有没有同学愿意尝尝？'),
   n('操场那头，若曦蹲在起跑线上，已经两分钟没动了。'),
   me('太阳再有十分钟就落了。拍谁呢……')
  ];
  case 'breakfastNote':return [
   n('七点四十，枕边亮起一张厚蛋烧三明治的照片。'),
   zhou('我妈听说你昨天帮了美食社，非让我拿两个去学校。你在哪儿？'),
   me('等一下，你把镜头往右挪一点。'),
   zhou('……挪好了。'),
   me('我就知道。昨天是 07，今天轮到 08 号布丁了？'),
   zhou('摄影师，这回能先告诉我，早餐往哪儿送吗？')
  ];
  case 'ferryDate':return [
   n('江风把船票吹到了我脚边。周予安蹲下去捡，半天没起来。'),
   me('找什么？两张都在这儿了呀。'),
   zhou('找个开口的机会。'),
   n('他站起来，手上捏着两张皱巴巴的票。'),
   zhou('以后给你做早餐，能不能用男朋友的身份？'),
   ['检票员','同学，先决定过不过江。末班船还有八分钟！']
  ];
  case 'oldFinish':return [
   me('若曦，你怎么在看台上？还差一圈呢。'),
   ruo('你坐一会儿。别弯腰。'),
   n('她把脚往椅子底下缩了缩。鞋底开了个口，正好勾住长凳下的一颗螺丝。'),
   ruo('校队选拔改到明天了。你说它可真会挑日子。'),
   n(f.met?'旁边的周予安翻了翻书包。':'旁边的男生递来一小管鞋胶。他胸前的美食社名牌上写着周予安。'),
   zhou('这东西粘得住鞋，上跑道我可不敢打包票。'),
   ruo('我知道。我就是……想把这一圈跑完。')
  ];
  case 'channelStart':return [
   n('馄饨捞出来的时候，可可也在收据背面写完了第十个店名。'),
   ke('下个月吃哪家，我都替咱仨想好了。'),
   me('你们瞒着我开了几次会？'),
   mian('就一次。顺手剪了十五秒片头，你看。'),
   n('一团白汽散开，屏幕上浮出五个字。《可可与晴天》。'),
   ke('咱仨试试？要是没人看，就当给自己留本菜单。')
  ];
  case 'wetMarket':return [
   n('市场只剩最后一排灯还亮着。卖藕的阿婆把散落的葱扎成小束，往隔壁摊上一搁。'),
   ['阿婆','明早煎蛋搁一点。哎，别再给我找钱了！'],
   n('卷帘门哗啦响了一声，一个穿校服的女孩弯腰钻了进来。'),
   ['女孩','奶奶，回家！今天说好了我推车。'],
   ['阿婆','你先把书包交给我，沉不沉哪？'],
   me('糟了，只剩一格胶片。'),
   n('女孩把书包放进小车里，朝奶奶伸出手。')
  ];
  case 'secondChance':return [
   n('小馆打烊了，周予安把长凳搬到门口。下过雨的路面亮得像河。'),
   zhou('这里干了。'),
   n('他轻轻往旁边挪了一点，空出一个人的位置。'),
   ...(s.vn?[
    zhou('九月五号那晚，其实我不用坐船。我家就在码头这边。'),
    me('那你买票做什么？'),
    zhou('我只是想跟你多坐一会儿。'),
    n('雨檐积着的水滴进铁皮桶里，叮的一声。他没躲开我的目光。'),
    zhou('今天我想直接问了。你愿意和我交往吗？')
   ]:[
    zhou('上回没说完的话，现在还想听吗？'),
    me('嗯。今天有时间，你慢慢说。'),
    zhou('我喜欢你。以后店里收了摊，我想去学校接你，一起走一段。你愿意吗？')
   ])
  ];
  case 'firstKey':return s.vn?[
   n('周予安把一把钥匙搁在餐桌上。钥匙圈里的小布丁翻了个身。'),
   me('它底下还有字。五……零……二。'),
   zhou('我在店里走不开的时候，你可以先进屋等我。'),
   me('难怪。你上周问我，最讨厌哪道菜。'),
   zhou('嗯，你说，楼道里的冷风。'),
   n('我用食指拨了拨那只小布丁。他把手缩进了毛衣袖子里。'),
   zhou('要是觉得太快了，我就先收着。')
  ]:[
   n('周予安把钥匙放在餐桌上，指了指冰箱门上的家务表。'),
   zhou('要不要试试一起住？房租、水电，还有各自想安静的时候怎么办，都可以先讲好。'),
   me('周一到周日。洗碗那一栏，你给自己打了七个勾？'),
   zhou('我怕你觉得，多住一个人，就得多洗一双筷子。'),
   me('那你呢？'),
   zhou('我就想做完饭的时候，有人先尝一口。')
  ];
  case 'unusedShot':return [
   ke('自助餐厅发了试吃邀请。他们要的甜品特写，拍齐了吧？'),
   mian('齐了。我给你们看一段没放进去的。'),
   n('画面里，一双小鞋悬在椅子上来回晃。服务员搬来另一把椅子，挨着坐下。'),
   ['服务员','咱们就在这儿等妈妈。你喜欢哪块蛋糕？指给我看看。'],
   n('进度条走完，剪辑室里静了好一阵。'),
   me('二十七秒。你舍不得剪的是这一段？'),
   mian('嗯。我没拍到脸。你想留哪一段？')
  ];
  case 'laneEight':return [
   n('第八道的领跑栏空着。若曦咬断一截胶带，把体测名单的最后一角贴牢。'),
   ruo('教练喊我去开会，能替我照看一下最后一组吗？'),
   me('她们怎么都躲在树底下？'),
   ruo('刚才第一组冲得太快了。有人问我，跑到一半想停是不是很丢人。'),
   me('你怎么回的？'),
   ruo('我说我昨天跑到一半也想停。她们不信。'),
   n('树下的女孩朝我们望过来。我把手拢在嘴边。')
  ];
  case 'firstDeal':return [
   ['项目经理','十二月起，签六个月。每周三条视频，团队每个月保底两万。'],
   ke('两万……等下，我把计算器打开。'),
   me('咱俩各四成，雨眠负责剪辑，拿两成。'),
   n('我把合同翻到最后一页。签名的横线，只有两条。'),
   mian('请问，我签在哪儿？'),
   ['项目经理','惯例是两位出镜人签字。你们内部怎么分，自己谈。'],
   n('咔哒。雨眠把笔帽扣了回去。'),
   ke('你等等。我们三个再看一遍。')
  ];
  case 'fridayChoice':return [
   ['校刊编辑','后厨终于回电话了。《打烊后的厨房》，只许今晚进去拍。你能去吗？'],
   n('手机震了两下。一张空桌的照片，桌子四角摆好了筷子。'),
   ke('若曦提前收操，雨眠把片子剪完了，我也终于抢到靠窗这桌了。'),
   ruo('我还给你擦了凳子。'),
   me('下个周五呢？'),
   mian('对过课表了。这个月四个人都有空的，就剩今晚。'),
   ke('店员来数人头了。给你留个位？')
  ];
  case 'snowCard':return [
   n('今年的第一场雪很薄。街角照相馆的灯还亮着，门把手上积了指甲盖大的一片白。'),
   me('老板，还能洗照片吗？'),
   ['照相馆老板','能。你要是早点来，能洗一沓。现在嘛……'],
   n('他用两根指头比了个一。'),
   me('只剩一张？那我得挑一挑。'),
   ['照相馆老板','慢慢挑。我去把招牌转过来，免得又有人来抢。'],
   n('我把相册划到底，又一点一点往回翻。')
  ];
  case 'lastDesk':return [
   n('两摞书同时落在图书馆最后一张空桌上。对面女孩的英语笔记比我整学期的教材都厚。'),
   ['女孩','你也在找座？我从一楼爬上来的。'],
   me('我从五楼下来的。'),
   n('我们一起笑了。她的笔记封面上贴着一张小纸条。'),
   me('「有谁会拍人像吗？」你在这儿找摄影师呀？'),
   ['女孩','对。昨天来问的是个背单词的，前天那位只会拍鸟。你呢？']
  ];
  case 'ticketsHome':return [
   n('列车穿出隧道，妈妈的电话终于接通了。'),
   ['妈妈','喂？今年回家，家里要不要多备一双拖鞋？'],
   me('家里鞋柜还有好几双呢。'),
   ['妈妈','都是你穿的尺码。'],
   n('旁边的周予安赶紧摘掉耳机，朝我做了个口型。'),
   zhou('我、带、了、礼、物。'),
   ['妈妈','我都听见啦。那孩子爱吃什么？']
  ];
  case 'oldClass':return [
   n('高中同学群里跳出一张毕业照。照片里，雨桐拿校服袖子替我挡太阳。'),
   me('你头像怎么换成一把软尺了？'),
   ...(s.vn?[
    su('给你听个动静。'),
    n('一串缝纫机的哒哒声。她把镜头转过来，九月那组样衣已经改了一版。'),
    su('上回是试试。这次，我想和你谈店里的正式合作。'),
    su('开学后，愿意坐下来聊聊吗？')
   ]:[
    su('我在做女装店。软尺每天跟我待的时间比我妈还长。'),
    me('这么大的事，你就悄悄换了个头像？'),
    su('这不就被你发现了嘛。春节过后，我缺个愿意跟我一起试衣服的人。')
   ])
  ];
  case 'fourVoices':return [
   n('雨眠把寒假拍的短片发进了寝室群。片尾并排四条音轨，最后一条空着。'),
   ke('我知道了！又是谁忘了开麦？'),
   mian('我。麦开着，还没想好怎么念。'),
   me('你要自己念旁白？'),
   mian('嗯。你们总说我不肯出镜，我想，至少可以让人听见我。'),
   n('通话里传来翻纸的声音。隔了一会儿，同一页又翻了一遍。'),
   mian('你们三个都看着我，我第一句就念不出来。')
  ];
  case 'halfBook':return [
   n('两张起皱的船票并排贴在一本空相册里。封面上是他歪歪扭扭的字。'),
   me(s.vn?'「从渡口那天算起，半年了。」':'「和你的第一个半年。」'),
   zhou('嗯。先别往中间翻，前面几页还没想好。'),
   me('你从最后一页开始做相册啊？'),
   n('最后一页留了两处空白。左边写「我想要」，右边写「我害怕」。'),
   zhou('左边那栏我昨晚写满过一回。右边……我想等你来了再写。')
  ];
  case 'newShoes':return [
   ke('若曦，校园人气榜！我一打开就是你！'),
   ruo('嗯。他们用了摄影师挑的那张。'),
   n('正面，微笑，鞋带在脚背上打了两个漂亮的结。若曦把手机翻到下一张。'),
   me('这张……你的鞋呢？'),
   ruo('跟在后头呢，慢了半步。'),
   n('照片里的她刚过终点，眉毛紧紧拧在一起，半只鞋已经掉了。'),
   ruo('我喜欢这张。我可以要求他们换吗？')
  ];
  case 'modelContract':return [
   n('快递站阿姨把试镜函从隔壁楼的袋子里捞了出来。信封上只写了一个大大的 306。'),
   me('苏老板，南川大学有十几间 306，你知道吗？'),
   su('……下次楼号我用红笔。布样没少吧？'),
   me('齐了。我看下，四月起每月拍四次，月薪六千，非独家。'),
   su('椅子和卷尺都备好了。对了，有句话我得先说。'),
   su('你要是只愿意拍衣服，也直说。咱俩别因为做生意变得说话拐弯。')
  ];
  case 'southWindow':return [
   n('云溪花园，十二楼。两室一厅，离学校十五分钟。窗台上有一小块晒得发白的印子。'),
   zhou('你看次卧这儿，放张一米二的书桌，椅子还能往后退。'),
   me('你拿什么量的？'),
   zhou('胳膊。我刚才贴着墙走了两趟。'),
   ['房东','你俩平摊，每人每月一千八，押一付一。定下来的话，今晚就能给钥匙。'],
   me('头一笔，我得拿三千六……'),
   n('予安把尺子似的两条胳膊放了下来。我们一起望向那扇朝南的窗。')
  ];
  case 'chairTest':return [
   n('啪嗒。试衣间门外滚来一只银色的收腰夹。'),
   ['摄影师','等一下，别踩，我手滑了。'],
   su('来，你看监视器。这张站着很好看，下一张坐下来就看不清腰线了。'),
   me('坐下的时候，布会堆在这儿。你看。'),
   n('我捻起一小道褶子，又松开。它原原本本地落了回去。'),
   su(f.chairIdea?'我想起那条退货留言了。「坐下来还合身吗？」':'一天里真要站着给人看的时间，好像也没多少。'),
   su('要不要再拍一遍？你想怎么拍？')
  ];
  case 'noNarrator':return [
   wang('学生纪录片展映，还剩一个名额。三分钟，一句解说词都不能有。'),
   me('那片头能打字吗？'),
   wang('你先听听这段。闭眼。'),
   n('一阵金属碰撞声，接着有人轻轻踢了一脚木板。'),
   me('我们寝室的门。若曦回来了！'),
   wang('嗯。你看，连名字都听出来了。'),
   n('投影幕上的光暗下去。我坐到剪辑台前，把过去八个月的素材一份份翻开。')
  ];
  case 'thirdShare':return [
   n('雨眠把咖啡杯移开，露出一张工时表。七行记录，收工时间都是凌晨三点多。'),
   mian('这七个晚上，咱们三个人都说过，明天再改吧。'),
   ke('可第二天一早，群里就有新版本了。'),
   mian('嗯。有人得把「明天」做出来。'),
   n('我记得那七条消息。我给每一条都回了一个辛苦了的表情。'),
   me('你今天约我们出来，想怎么谈？'),
   mian('另一家公司给了我实习邀请，六月前要回复。我想留下来做策划，也想把下份合同的分成提到三成。'),
   n('可可放下杯子，等我开口。')
  ];
  case 'liveOffer':return [
   ['项目经理','新合同六月一号生效。团队月保底五万，原来每周的三条视频照旧。'],
   ke('多出来的这张表呢？'),
   ['项目经理','直播排班。每周还要借你们两个晚上。'],
   n('六月第一周已经有两格画了红圈。可可把自己的课表压到旁边。'),
   me('这两天要从几点待到几点？'),
   ['项目经理','开播两小时。算上化妆、试灯，最好整晚都空出来。'],
   ke('那我得再算一遍。刚才光顾着算钱了。')
  ];
  case 'twoExtra':return [
   su('你看衣架最后那两件。先别翻吊牌，猜猜我给你挑的什么景。'),
   me('要是在海边，我现在就开始收行李。'),
   su('棚里。海是印在布上的，沙是真的。'),
   n('两张吊牌翻过来，背面别着通告单。度假系列加拍两场，一共两千四。'),
   me('正好是我这周仅剩的两个空下午。'),
   su('我还联系了另一个模特。你照自己时间来，今晚我得给人家准话。')
  ];
  case 'friedRice':return [
   n('《餐厅打烊以后》只差最后一个镜头。周予安端着一盘蛋炒饭坐下，伸手把葱花拢到中间。'),
   me('今天累不累？'),
   n('镜头里，他用勺子背一下下抹平米饭。过了好久。'),
   zhou('有点。'),
   n('回放到这里，可可按下暂停。'),
   ke('台本上，他该笑着给这盘饭打个分的。'),
   me('嗯。那会儿我都忘了还在拍。'),
   ke('要把这一句留给观众听吗？')
  ];
  case 'thirdNotice':return [
   n('班级群里，辅导员第三次发了同一张表。这回我的名字被单独圈了出来。'),
   ['辅导员','有学分或考勤预警的同学，最迟六月四日下午两点半来说明情况，逾期会影响英语成绩。课表上的学分仍按各科成绩算。'],
   me(academicRisk80(s)?'我把课表翻出来了。原来每一门都单独记着。':'我记得那天交过请假条的。是哪天来着……'),
   n('我把聊天记录往上翻了两个星期，手一滑，又回到了最底下。'),
   mian('怎么了？你盯着黑屏看好久了。'),
   n('手机里映出一张皱着眉的脸。我慢慢松开了下巴。')
  ];
  case 'juneNotebook':return [
   n('啪。可可把一本薄薄的台历拍在桌上。六月四号那一格小得快挤不下字了。'),
   me('六月二十一号这个……是鲨鱼？'),
   ke('期末考。看见没，张着嘴就等我们呢。'),
   ruo('我用蓝笔。训练日涂好了，别把我约到操场外面去啊。'),
   mian('红的是我。晚上有空的格子可以蹭。'),
   ke('到你了。自己挑个颜色，我这儿还有一支快没墨的绿笔。'),
   n('我接过笔，在台历边上划了两下。第三下才有一点浅浅的绿。')
  ];
  case 'juneOffice':return [
   mian('你看我刚才拍的这张。办公室门口换通知了。'),
   me('明天下午两点半，锁定出勤名单……我还以为能等到放学。'),
   n('门边摆着一摞补交单。姓名，事由，右下角一行小字，须本人手写。'),
   mian('笔给你。我在这边等。'),
   me('要是我现在不进去呢？'),
   mian('那就把八月补考的日子空出来。通知下面写了，我给你拍全了。'),
   n('隔着一扇门，能听见老师一页一页翻名册的声音。')
  ];
  case 'juneRehearsal':return [
   n('二楼走廊的钟跳到两点整。最后一次联排的进场码也到了。'),
   ke('喂，你等下在哪儿呀？导播让我数人头。'),
   me('教学楼。办公室门口。'),
   ke('我听见了。是那台老打印机吧？响得跟打桩一样。'),
   n('辅导员的谈话只排到两点半。半小时，正好够从这儿赶到棚里。'),
   ['导播','一号机前面，哪位主讲？我调一下高度。'],
   ke('你给个信。我现在还来得及把台本翻到第一页。')
  ];
  case 'juneLive':return [
   ['导播','三，二，一。进。'],
   me('大家晚上好。今天咱们先来尝一碗……'),
   n('直播第十一秒。勺尖碰上小馄饨薄薄的一层皮，虾仁咕噜噜滚了出来。'),
   ke('……小馄饨。'),
   ['弹幕','跟我煮的一模一样。'],
   n('可可抿紧了嘴。我知道，再看她一眼我就得笑场。'),
   ['导播','换碗，快换碗！']
  ];
  case 'juneTrack':return [
   n('八百米分组表贴在铁丝网上。风把纸吹得鼓起来，我得用两只手按住才能看清自己的名字。'),
   me('若曦，你的号码布还在水杯底下。'),
   ruo('帮我收一下！我这组比完就得赶省队的选拔车。'),
   n('她小跑出去两步，又折回来。'),
   ruo('对了，最后一个弯道往左看，那里有棵长得特别像西兰花的树。过了它就快到了。'),
   me('你比赛的时候还有空看树？'),
   ruo('有啊。光盯着终点，跑半天它都不过来。'),
   ['体育老师','第一组往前站，缓测的到右手边登记！']
  ];
  case 'juneBrand':return [
   su('你试试。现在假装有人要给你拍照。'),
   n('我下意识去摸裙子两侧的口袋，摸了个空。'),
   me('……有点尴尬。那我手放哪儿？'),
   su('对！我昨天在镜子前站了二十分钟。打样师说，做口袋得多一道工序。'),
   n('雨桐把第一批样衣推开。桌上摊着一份联名邀请，一张沾了粉笔灰的摄影报价单。'),
   su('我想让你来帮忙。具体帮到哪一步，你说了算。')
  ];
  case 'juneExam':return [
   n('英语听力最后一道题。火车究竟在哪一站停？交卷前，我把涂好的答案擦掉，改了一次。'),
   ['同学','你选的河东还是河西？'],
   me('先告诉我，你听见的站名是几个字？'),
   ['同学','和你一样。要命的是，我同桌也听见这个站名，咱仨选的都不一样。'],
   n('走廊尽头，有人已经开始查列车时刻表了。'),
   mian('平时分复核还剩半天。这周一出成绩就直接进教务系统了。'),
   me('半天……够我跑一趟办公室。')
  ];
  case 'juneLastDoor':return [
   n('短片放到最后，画面黑了。校刊编辑部的西窗倒映在屏幕上，顾辰正按着空格键。'),
   ['顾辰','就差这几秒了。毕业之前，还想跟你借张照片。'],
   me('什么样的？'),
   ['顾辰','那种一眼看过去，就能听见声音的。'],
   n('窗外一阵自行车铃响。我们同时回头。'),
   me('借去以后，会给谁看？'),
   ['顾辰','只在礼堂放一场。不过台下有人拿手机拍的话，这事我保证不了。']
  ];
  case 'julyTripod':return [
   n('周予安把菜单翻过来，在背面画八月的日历。画到第三排，他才发现自己一周排了八天。'),
   me('多出来这一天给谁呀？'),
   zhou('给我吧。我正好缺时间。'),
   n('他拿筷子头点了点江对岸。'),
   zhou('北岸那边有位师傅肯教我做鱼。整个八月，每周得过去三晚。我很想去。'),
   me('那咱们……'),
   zhou('八月的事可以慢慢想。我想先问，今晚你想怎么过？')
  ];
  case 'julyLane':return [
   n('寝室群里接连弹出两段视频。一段来自省队选拔赛，另一段是赞助商刚发的短片。'),
   ruo('你们都看完了吗？'),
   me('嗯。短的那条在你冲线前就切了。最后两个大字，赢家。'),
   ruo('可我慢了七秒。名单贴出来的时候，我从头看到尾，又从尾往回看了三遍。'),
   n('语音通话那头，若曦用力吸了一下鼻子。'),
   ruo('你们看原片。最后那一段，我一直在追前面的人。'),
   ruo('我想自己剪一版。那七秒，我想留着。')
  ];
  case 'julyKeKitchen':return [
   ke('喂？现在能看清我爸的手吗？'),
   me('能。你把酱油瓶转一下，商标占了小半个屏幕。'),
   n('可可扶稳手机。唐爸爸头也不抬，拇指一压，托盘里又多了一只馄饨。'),
   ke(f.keSoloPitch?'上回直播讲到我爸包馄饨，有好多人追着要看。':'我爸说他这个手法，全小区就他一个人会。'),
   ['唐爸爸','什么全小区，你往大了说！'],
   ke('我想做一期只有我和我爸的。以后，可能还会有第二期。'),
   me('挺好啊。怎么还愁眉苦脸的？'),
   ke('开头那句「大家好，我是……」我录了十遍。后面该怎么介绍我自己呀？')
  ];
  case 'julyTicket':return [
   n('雨眠坐在行李箱上，我蹲在地上拉拉链。两个人一起使劲，拉头往前挪了半厘米。'),
   me('你要去海边待一个月，就不能带根短点的收音杆？'),
   mian('车最后一排到司机座，中间差着十来米呢。'),
   me('你想好工作坊要拍什么了？'),
   mian('末班公交。每天最后一趟，像一场散场电影。'),
   n('她从外套里摸出一只备用耳机。听筒里先响起一串报站声，接着，空了很长一段。'),
   mian('这一段想接家乡的声音。你能留一点给我吗？')
  ];
  case 'augPocket':return [
   n('第十一次坐下，雨桐干脆把手机放在了凳子上。'),
   me('这回挺平的。'),
   su('那当然。要是能给每个客人都送把凳子放手机，我现在就去下单。'),
   n('我把手机放回样衣口袋。刚一坐下，袋边又往外翻了。'),
   su('版师说改版得晚一个星期。那就赶不上这轮上新了。'),
   n('屏幕上又亮起一条催发货的消息。'),
   su('预售的客人还在等。咱们今天得给人家一个答复。')
  ];
  case 'augNight':return [
   n('暴雨把街口的灯晕成一团橙色。短剧停在「是否继续播放」，客厅里只剩下雨声。'),
   me('你还知道问我一声啊。'),
   n('手机电量剩下百分之八。屏幕顶端滚过本地电台的一条征集。'),
   ['电台主持人','现在，请把你家的声音发过来。十秒钟就好。'],
   me('我家现在能有什么声音……'),
   n('我把电视静了音。冰箱咔地响了一声，楼上的拖鞋趿拉着跑过走廊。有人在抢收衣服。'),
   me('十秒钟好像还不太够。')
  ];
  case 'augBus':return [
   n('海边工作坊的线上结业展。雨眠的短片放到最后一站，空车厢里，司机弯腰从座椅下捡起一只小童鞋。'),
   me('原来他最后绕回来，是在找这个。'),
   mian('拍的时候我也不知道。他捡起来，看了看鞋底，笑了一下。'),
   n('画面渐暗。耳机里传来掌声，紧接着，是雨眠压得很低的声音。'),
   mian(f.soundCredit||f.lastBus?'你录的那一段，我坐第一排都听见了。':'我躲在幕布后面，能看见第一排有人在擦眼睛。'),
   mian('灯亮了以后，我要上台。你觉得第一句话说什么好？')
  ];
  case 'augMakeup':return [
   n('今天校园里只开着两扇门。东操场的铁门，明德楼的玻璃门。'),
   ['报到老师','准考证给我。桌上有薄荷糖，自己拿。'],
   me('老师，薄荷糖底下压着的那张表……'),
   ['报到老师','秋季重修课表。风大，压着点。'],
   n('老师蘸湿指尖，把登记簿翻到了我的名字。'),
   ['报到老师',f.failed&&f.peRetry?'英语和体育，两场。先把今天能参加的场次核对一下。':f.peRetry?'体育补测在东操场。你再核对一下场次。':'英语补考在明德楼。你再核对一下场次。'],
   n('我把资料袋倒过来，纸张和那颗薄荷糖一起滑到了桌面上。')
  ];
  case 'augThirtyOne':return [
   ke('往上提一下！对，再推！'),
   n('咔嗒。整整一年，306 的门还是要往上提一下才能关好。'),
   ruo('我刚洗的床单，谁都别往上坐啊。'),
   ke('行，那借你枕头一用。我带了贴纸回来。'),
   n('雨眠从包里捧出一本相册。我们四个挤在同一张书桌前，跟刚来那天一样。'),
   mian(f.privatePic?'第一张还在这儿。那天我说别发出去，你们真的替我保管了一整年。':f.groupPic?'第二张是我拍的。你们三个笑成一团，我一看就记得可可那半块饼干。':f.paperPic?'四张拍立得都带来了吧？背面的第一印象，谁写的「笑点很低」？':f.handsPic?'新生相册里那四只手，我现在闭着眼也知道哪只是你们的。':'这一页是九月。你们看，可可那天的行李箱上还贴着托运条。'),
   me('翻慢点。我还没看够。'),
   n('她把手停在最后一页。四个透明的护角，中间一小块空白。'),
   mian('明天就有新生叫我们学姐了。最后这一格，放哪张？')
  ];
  default:return String(e.body||'').split('\n').filter(Boolean).map(n);
 }
}

;

// The first group conversation is a tutorial, not a sixteenth decision or a daily action.
const wxRoommates=['ke','mian','ruo'];
const wxGreetings={
 ke:'我是刚才那只粉拖鞋的主人。备注写唐可可就行！',
 mian:'陈雨眠，靠窗那张床。照片可以直接发我原图吗？',
 ruo:'林若曦。你箱子那个轮子，我有把小螺丝刀，晚点试试。'
};
// Optional onboarding belongs only to a new September game. Never infer it
// for a previous save whose owner has already chosen their course order.
function guideInit(x){
 if(x.id==='sep'&&x.date==='2026-09-01'&&x.vn?.wx?.phase==='before'&&campusNeeds(x))
  x.vn.guide={step:'meeting'}
}
function guidePhase(x){
 const g=x.vn?.guide;
 if(!g||x.date!=='2026-09-01'||x.id!=='sep'||typeof g!=='object')return '';
 if(x.vn.wx?.phase!=='done')return 'meeting';
 if(campusNeeds(x))return g.step==='enroll'?'enroll':'courses';
 return ['plan','ready'].includes(g.step)?g.step:'daily'
}
function guideScene(step){
 const first=step==='courses';
 const current=s.campus?.current?.ids||[];
 const choice=current.find(k=>courseFor78(s.campus.current,k).kind==='elective');
 const course=choice&&placedCourse78(s.campus.current,choice);
 const lines=first?[
  ['ke','知晴，选课通知来了！你快看，能自己拍短视频。'],
  ['me','「短视频制作」……可可，你想拍什么呀？'],
  ['mian','往上翻。八门主修已经排好了。还得挑至少两门选修，期末要修满十学分。'],
  ['me','摄影实践，出镜与主持。一个在镜头后面，一个在镜头前面。都想试试。'],
  ['ruo','我跑过那几栋楼，隔得挺远。点空格挑时间就行，短视频要留两限连堂。'],
  ['ke','我把周三傍晚空出来了。去咖啡店看看？有块蛋糕上画了一只小猫。'],
  ['mian','行呀。先给专业作业留三格，每周交三次。少交一次，各门主修都要扣分。'],
  ['me','雨眠，椅子分你一半。咱俩把课表放一起看看，哪天能空出来去拍照？']
 ]:[
  ['me',(course?'「'+campusWhen(course)+'，'+course.name+'。」':'')+'存好了。等等，若曦，你连教学楼之间都跑过了？'],
  ['ruo','嗯。要不要带你认认路？起点，寝室门口。终点嘛……你定。'],
  ['me','今天的格子也能改？我还以为只有没课的周末才归我。'],
  ['mian','每天五限，上午两限，下午两限，晚上还有一限。周末没课也没社团，想做什么都能自己排。'],
  ['ruo','想出门就点首页的「外出」，看看时间够走到哪儿。晚上八点还能挑件事做。'],
  ['ke','别忘了晚上还要吃饭！我已经把四双筷子都数好了。'],
  ['me','行。那今天下午，我想……']
 ];
 return {guide:true,id:first?'guideCourses':'guideDaily',date:s.date,slot:3,where:'女生宿舍 306',
  title:first?'两堂课，一个我':'午后，从寝室出发',lines:()=>lines}
}
function guideShow(){
 const phase=guidePhase(s);
 if(phase==='courses'||phase==='daily')return vnPlay(guideScene(phase),s.date);
 if(phase==='enroll'){gate5=null;return campusPanel()}
 if(phase==='plan'||phase==='ready')return guidePlan(phase==='ready')
}
function guideResult(r,el){
 const courses=r.e.id==='guideCourses';
 el.innerHTML=`<div class="vnResult ngResult"><h3>${courses?'排出第一张课表':'安排第一个下午'}</h3>
 <p>${courses?'在课表空档点 +，选好至少两门选修再确认。期末目标是修满 10 学分。':'点开下午的格子，选一项活动。执行日程后才会结算。'}</p>
 <div><button onclick="vnContinue()">${courses?'打开学期选课':'打开今日日程'}${icon('right',16)}</button>
 <button onclick="guideSkip()">跳过教学</button></div></div>`
}
function guideNext(){
 const g=s.vn.guide,p=guidePhase(s);
 if(!['courses','daily'].includes(p))return;
 vnDispose();delete g.at;g.step=p==='courses'?'enroll':'plan';draw();guideShow()
}
function guideSkip(){
 const p=guidePhase(s);
 if(p==='courses'){s.vn.guide.skip=true;return guideNext()}
 if(['daily','plan','ready'].includes(p))guideFinish()
}
function guideFinish(){
 if(!['daily','plan','ready'].includes(guidePhase(s)))return;
 vnDispose();delete s.vn.guide;draw();
 if(vnSample)return vnSampleScene(2);
 goDay()
}
function guideEnrolled(){
 const g=s.vn.guide;
 gate5=null;syncCampusPlan(s);
 delete g.draft;g.step='daily';delete g.at;
 if(g.skip)return guideFinish();
 draw();guideShow()
}
function guideRestore(d){
 if(guidePhase(s)!=='enroll')return;
 const saved=s.vn.guide.draft;if(!saved)return;
 d.electives=campusClean(saved.electives,campusElectives);
 d.placements=fitPlacements78([...campusRequired,...d.clubs,...d.electives],saved.placements);
 if(['week','history'].includes(saved.view))d.view=saved.view
}
function guideNote(who,title,body){
 return `<div class="ngNote"><span class="ngPortrait" aria-hidden="true" style="background-image:url(art/cast74/${who}${({mian:1,ke:4,ruo:5})[who]}.webp)"></span><div><b>${people[who]} · ${esc(title)}</b><span>${esc(body)}</span></div></div>`
}
function guideCampusHint(d,credits){
 if(!d.edit||guidePhase(s)!=='enroll')return '';
 const g=s.vn.guide;
 g.draft={view:d.view,electives:[...d.electives],clubs:[...d.clubs],placements:{...d.placements}};put('auto',s);
 if(g.skip||d.view==='history')return '';
 const count=Math.max(0,minElectives78-d.electives.length);
 if(count)return guideNote('mian','选课','还差 '+count+' 门选修。点空档的 + 选课。');
 return guideNote('ruo','选课','选修够了。每周要给专业作业留三格空档。');
}
function guidePlan(ready){
 const title=ready?'今天下午，安排好了':'我的第一个下午';
 const p=s.plan[3],name=planName(p,3);
 const ctx=pickerState(s.date,s.plan);
 const details=ready?guideNote('ruo','日常 2 / 2','「'+name+'」，记下了。明天想换安排，就去「日程」点对应的格子。'):
  guideNote('mian','日常 1 / 2','点亮着的下午那格，选一项想做的事。其他时段可以先按原计划。');
 const rows=[3,4,5].map(i=>{
  const selected=i===3,act=s.plan[i];
  const content=`<time>${clock[i]}</time><span><small>${slots[i]}${selected?(ready?' · 已安排':' · 点这里选择'):''}</small><b>${esc(planName(act,i))}</b>${selected?pickerForecast(ctx,act,i):''}</span>`;
  return selected?`<button class="ngSlot active" onclick="slotDialog(3)">${content}${icon('right',18)}</button>`:`<div class="ngSlot">${content}</div>`
 }).join('');
 modal(title,`<section class="ngPlan">${details}${pickerValues()}<div class="ngSlots">${rows}</div>
 <small>日程推进时会自动安排三餐。临时邀约和剧情选择会让时间暂停。</small>
 ${ready?`<button class="btn main" onclick="guideFinish()">${vnSample?'去看晚上的群消息':'按日程继续'} ${icon('right',16)}</button>`:'<button class="btn light" onclick="guideSkip()">保留原安排，跳过教学</button>'}</section>`)
}
function guidePicker(d,i){
 if(d!==s.date||i!==3||!['plan','ready'].includes(guidePhase(s)))return '';
 return '<div class="ngBack"><button class="text" onclick="guideShow()">‹ 返回日程</button><small>选一项活动，点卡片排入下午</small></div>'
}

function wxReady(x,k){
 const t=x.vn?.wx;
 if(!t||t.phase==='done')return true;
 if(k==='dorm')return t.joined;
 if(wxRoommates.includes(k))return t.friends.includes(k);
 return true
}
function wxWaiting(x){
 const phase=x.vn?.wx?.phase;
 return !!phase&&phase!=='before'&&phase!=='done'
}
function wxMeet(x,auto){
 const t=x.vn?.wx;if(!t||t.phase!=='before')return;
 t.phase='friends';if(auto)wxShortcut(x,true)
}
function wxFriend(x,k){
 const t=x.vn?.wx;
 if(t?.phase!=='friends'||!wxRoommates.includes(k)||t.friends.includes(k))return;
 t.friends.push(k);ensureChat(x);
 chatPush(x,k,wxGreetings[k],k,x.date);x.chat.threads[k].at(-1).read=true;
 if(t.friends.length===3)t.phase='join'
}
function wxJoin(x){
 const t=x.vn?.wx;
 if(t?.phase!=='join'||t.joined||t.friends.length!==3)return;
 t.joined=true;t.phase='inbox';ensureChat(x);
 const f=x.flags;
 const text=f.privatePic?'原图收到了。只留在群里，我设成聊天背景啦。':
 f.groupPic?'第二张我发上来啦。大家都看一眼，四个人都同意再发出去。':
 f.paperPic?'拍立得一人一张。我把今天的日期也记在群公告里了。':
 '只投四只手那张。可可，你手上的半块饼干也入镜了。';
 for(const [from,line] of [['ke','一、二、三……群里怎么才三个人？'],['ruo','你数漏了你自己。'],['mian',text],['ke','好，四个人这次真齐了。新室友们，今晚一起去吃饭吗？']]){
  chatPush(x,'dorm',line,from,x.date)
 }
 t.start=x.chat.serial-3
}
function wxOpenGroup(x){
 const t=x.vn?.wx;
 if(t?.phase!=='inbox')return;
 t.phase='reply';for(const m of x.chat.threads.dorm)m.read=true
}
const wxAnswers=[
 ['好啊！听说二食堂的糖醋小排特别好吃。','ke','收到，四人桌！下楼前我先把拖鞋穿好。'],
 ['先等若曦收完鞋，我们四个一起走。','ruo','好了。谢谢你等我，我给大家带了伞。'],
 ['好。吃完去拍一张不会倒的合照？','mian','我带三脚架。行李箱老师今天可以下班了。']
];
function wxRespond(x,i){
 const t=x.vn?.wx;if(t?.phase!=='reply'||!wxAnswers[i])return;
 const [line,who,answer]=wxAnswers[i];t.reply=i;
 chatPush(x,'dorm',line,'me',x.date);chatPush(x,'dorm',answer,who,x.date);
 for(const m of x.chat.threads.dorm)m.read=true;
 t.phase='sent'
}
function wxShortcut(x,auto=false){
 const t=x.vn?.wx;if(!wxWaiting(x))return;
 wxRoommates.forEach(k=>wxFriend(x,k));wxJoin(x);
 if(auto){wxOpenGroup(x);wxRespond(x,0)}
 t.phase='done'
}
function wxStep(action,key){
 if(!wxWaiting(s))return;
 const t=s.vn.wx;
 if(action==='add')wxFriend(s,key);
 if(action==='join')wxJoin(s);
 if(action==='open')wxOpenGroup(s);
 if(action==='send')wxRespond(s,key);
 if((action==='finish'&&t.phase==='sent')||action==='skip'){
  wxShortcut(s);draw();if(guidePhase(s))return guideShow();if(vnSample)return vnSampleScene(2);return goDay()
 }
 draw();wxTutorial()
}
function wxTutorial(){
 if(!wxWaiting(s))return;
 vnDispose();
 const t=s.vn.wx,p=t.phase;
 const names={friends:'新的朋友',join:'新的朋友',inbox:'微信',reply:'306 全员到齐 (4)',sent:'306 全员到齐 (4)'};
 const join=p==='join',friends=join||p==='friends',sent=p==='sent';
 const badge=(n,head,text)=>`<div class="wxLesson"><small>微信初体验　${n} / 3</small><b>${head}</b><p>${text}</p></div>`;
 const more=guidePhase(s)?'和室友一起选课':vnSample?'去看晚上的群消息':'继续今天';
 let content;
 if(friends){
  content=`<div class="wxFriendBody">${badge(1,join?'三个室友都加好啦':'先加上三位新室友',join?'可可创建了「306 全员到齐」，邀请你加入群聊。':'可可把手机递过来。三条好友申请一前一后跳了出来。')}
   <div class="wxFrLabel">来自 306 寝室　${t.friends.length} / 3</div>
   ${wxRoommates.map(k=>`<div class="wxFrLine">${phFace(k)}<span><b>${people[k]}</b><small>${esc(wxGreetings[k])}</small></span>${t.friends.includes(k)?'<em>已添加</em>':`<button aria-label="接受${people[k]}的好友申请" onclick="wxStep('add','${k}')">接受</button>`}</div>`).join('')}
   ${join?`<button class="wxFrGo" onclick="wxStep('join')">加入群聊 · 306 全员到齐</button>`:''}
   </div>`
 }else if(p==='inbox'){
  content=`<div class="wxFriendBody">${badge(2,'找到有红点的会话','群里有人说话了。点开「306 全员到齐」，看看她们发了什么。')}
   <button class="vnNotice wxFrGroup" onclick="wxStep('open')"><span class="wxAvatar">${phFace('dorm')}<strong class="phDot">${phUnseen('dorm')}</strong></span><b>306 全员到齐 (4)<small>唐可可 · 新室友们，今晚一起去吃饭吗？</small></b>${icon('right',17)}</button>
   ${wxRoommates.map(k=>`<div class="wxFrLine wxFrContact">${phFace(k)}<span><b>${people[k]}</b><small>${esc(wxGreetings[k])}</small></span></div>`).join('')}</div>`
 }else{
  const bubbles=phThread('dorm').filter(m=>m.seq>=t.start).map(m=>`<div class="phMsg ${m.from==='me'?'mine':''}">${phFace(m.from)}<div>${m.from==='me'?'':'<small>'+esc(people[m.from])+'</small>'}<div>${esc(m.text)}</div></div></div>`).join('');
  content=`<div class="phChatLog" id="wxTeachLog"><small class="phDay">唐可可邀请你加入了群聊</small>${bubbles}</div>
  <div class="wxFrReply">${sent?`${badge(3,'消息已发送','以后从「手机 → 微信」就能找到她们。日常聊天每天每个会话一次，剧情回复另算，今天这条不占次数。')}<button class="wxFrGo" onclick="wxStep('finish')">${more}</button>`:
  `<div class="vnSelect"><div>3 / 3　选一句发到群里 · 不消耗行动</div>${wxAnswers.map(([text],i)=>`<button onclick="wxStep('send',${i})"><span>${text}</span>${icon('send',16)}</button>`).join('')}</div>`}</div>`
 }
 dlg.className='vnDlg';
 dlg.innerHTML=`<section class="vnScreen vnWX" style="--plate:url('art/vn/bg1.webp')" aria-label="微信初次教学"><div class="vnBG"></div>
 <section class="phone ipGlass ip-thread isWx vnPhone wxTeach">${phoneStatus().replace(/<time>[^<]+/,'<time>14:16')}
 <div class="ipBar"><button class="ipBack" onclick="${vnSample?'vnSampleExit()':'closeModal()'}">${icon('left',21)}${vnSample?'退出':'稍后'}</button>
 <h1>${names[p]}</h1>${!friends&&!sent?`<button onclick="wxStep('skip')">跳过</button>`:''}</div>${content}<div class="vnBar"></div></section></section>`;
 showPanel904();
 const log=$('wxTeachLog');if(log)log.scrollTop=log.scrollHeight;
 if(join)dlg.querySelector('.wxFrGo')?.scrollIntoView({block:'nearest'})
}
function wxResumeEntry(){
 if(!wxWaiting(s))return '';
 const phase=s.vn.wx.phase;
 return `<button class="vnNotice" onclick="wxTutorial()">${phFace('dorm')}<b>微信初体验<small>${{friends:'接受室友的好友申请',join:'加入 306 群聊',inbox:'打开新消息',reply:'回复室友',sent:'查看回复'}[phase]}</small></b>${icon('right',15)}</button>`
}

;
const vnSample=typeof location!=='undefined'&&(location.hash==='#september'||/(?:^|[?&])sample=1(?:&|$)/.test(location.search||''));
const vnMarks={"qing":[446,887,224,191,291,185,262,261,41],"zhou":[453,887,216,161,286,154,260,226,38],"su":[445,887,204,201,270,188,250,263,36],"wang":[448,887,183,172,251,159,232,242,33],"ke":[510,1024,246,219,323,208,294,291,45],"mian":[524,1024,253,214,329,203,303,286,45],"ruo":[502,1024,266,215,340,212,309,289,44]};
let vnSession=null;
function vnName(who){
 return !who?'旁白':who==='me'?heroName(s):people[who]||({mom:'妈妈',qing:'许清妍',forum:'校园论坛',phone:'手机',dorm:'306 寝室群'})[who]||who
}
function vnBG(e){
 if(e.check80)return 8;
 const t=e.where+' '+e.title;
 return ({common01:0,firstTable:1,common03:4,namePhoto:0,breakfastNote:4,common06:5,ferryDate:2,common08:3,common09:7,common10:5,oldFinish:3,common12:6,common13:1,common14:5,channelStart:4})[e.id]??
 (/阳台|天台|夜晚|跨年/.test(t)?5:/田径|操场|跑道|赛场|接力|体育|训练|校队/.test(t)?3:/渡|站|江|海|老街|码头|河|旅|桥|列车/.test(t)?2:/工作室|样衣|试衣|摄影棚|研究所|直播|穿搭|试镜|影棚|拍摄|商场/.test(t)?6:/店|小馆|市场|餐|厨房|馄饨|咖啡|美食|食堂/.test(t)?4:/寝室|宿舍|公寓|客厅|家|306|花园/.test(t)?(storyHour(e)===5?5:1):/教室|楼|厅|图书馆|办|编辑|公司|室|校刊/.test(t)?7:0)
}
function vnLabel(e){
 if(e.id==='springJobs813')return '主线 · 春季招聘';
 if(e.check80)return '主线 · 健康档案';
 if(e.guide)return e.id==='guideCourses'?'新生教学 · 选课':'新生教学 · 日常';
 if(!e.num)return s.vn?.route?vnTitles[s.vn.route]:'南川日记';
 let list=vnShared.filter(k=>!!k.chat===!!e.chat);
 return (e.chat?'微信':'共通线')+'  '+String(list.findIndex(x=>x.id===e.id)+1).padStart(2,'0')+' / 0'+list.length
}
const routes78={
 A:{name:'美食探店',person:'ke',event:'和可可一起拍探店视频',tip:'去咖啡店坐坐、约可可探店，或在晚上吃点夜宵。',friends:'唐可可、周予安'},
 B:{name:'模特试镜',person:'su',event:'去雨桐的影棚试镜',tip:'选修摄影实践、参加摄影社，试试和雨桐约拍。',friends:'苏雨桐、许清妍'},
 C:{name:'田径接力',person:'ruo',event:'跟若曦一起练接力',tip:'去操场跑圈、约若曦散步，或在睡前做拉伸。',friends:'林若曦'},
 D:{name:'新闻采访',person:'wang',event:'跟王老师去老街采访',tip:'做专业作业、去图书馆自习，或在睡前复习。',friends:'陈雨眠、王老师'}
};
function vnStrip(){
 const v=s.vn;if(!v)return '';
 const count=v.book.filter(o=>vnShared.some(e=>e.id===o.id)).length;
 const label=v.route?vnTitles[v.route]:'九月共通线';
 const next=v.route?'故事回顾':v.snapshot?'查看已收邀请':v.tryKey&&!v.trial&&vnTryButton()?'查看体验安排':'主线怎么选？';
 return `<div class="vnStrip"><button class="storyEntry78" onclick="vnLibrary()"><span>${icon('book',16)} <b>${esc(label)}</b>${!v.route?'<em>'+count+'/'+vnShared.length+'</em>':''}</span><span>${next} ${icon('right',15)}</span></button>${vnTryButton()}${wxResumeEntry()}</div>`
}
function vnTryButton(){
 const v=s.vn;
 if(!v?.tryKey||s.date>'2026-09-23'||v.trial||!Number.isInteger(v.slot)||s.date==='2026-09-23'&&s.flow?.i>v.slot)return '';
 return `<button class="vnTry trial78" onclick="vnBookTrial(this)" aria-pressed="${!!v.booked}"><span><b>${vnDays[v.tryKey]}</b><small>9 月 23 日 ${clock[v.slot]} · 占 1 个时段</small></span><strong>${v.booked?'取消预约':'预约体验'}</strong></button>`
}
function vnBookTrial(el){
 if(!vnTryButton()||s.flow?.offer)return;
 s.vn.booked=!s.vn.booked;draw();if(el.isConnected)el.outerHTML=vnTryButton()
}
function vnInbox(){
 if(!s.vn)return '';
 if(wxWaiting(s))return wxResumeEntry();
 const p=byId(s.pending,s),n=s.vn.book.filter(item=>byId(item.id,s)?.chat).length;
 return (p?.chat?`<button class="vnNotice" onclick="goDay()">${phFace(p.contact==='306'?'dorm':p.contact)}<b>${esc(p.chat)}<small>${esc(p.title)}</small></b><em>待回复</em></button>`:'')+
 (n?`<button class="vnArchive" onclick="vnLibrary(true)">九月聊天记录 <span>${n} 段　›</span></button>`:'')
}
function vnAlbum(){
 if(!s.vn?.album.length)return '';
 return `<details><summary>衣柜里的九月 · ${s.vn.album.length} 张</summary><div class="stack">${s.vn.album.map((o,i)=>`<button class="tile" onclick="vnLook(${i})">${md(o.date)} · ${o.weight.toFixed(1)} kg<small>${o.ids.map(n=>clothes[n]).join('、')}　·　学院格裙${o.fit}</small></button>`).join('')}</div></details>`
}
function vnLook(i){
 const a=s.vn.album[i];if(!a)return;
 modal(md(a.date)+' · '+a.weight.toFixed(1)+' kg',`<div class="vnLook">${vnHero(a,0)}</div>`);wardrobeMirror.sync()
}
function routeRow78(k,a,top,offers){
 const r=routes78[k],v=s.vn,got=offers.includes(k),locked=!!v.snapshot||!!v.route,chosen=v.route===k;
 const status=chosen?'已选择':v.route?got?'曾获邀':'未获邀':v.trial===k?'已保留':locked?got?'已收到':'未获邀':got?'预计获邀':'还差 '+precise(top-inviteBand80(s)-a.total)+' 分';
 const names=[...new Set(vnActions[k].split(' ').filter(id=>locked&&!id.startsWith('go75')||coreDay9.includes(id)||kind76(id)>=0||
  ['cafe','club','dinner','walk','model'].includes(id)||s.paths?.done?.[id]).map(id=>kind76(id)>=0?nightTitles76[kind76(id)]:acts[id][0]))].join('、');
 return `<details class="route78 ${chosen?'chosen':got?'can':'need'}">
 <summary>${phFace(r.person)}<span><b>${r.name}</b><small>${r.event}</small></span><strong>${status}</strong>${icon('down',15)}</summary>
 <div class="routeBody78">
 <div class="routeBook78">${icon('book',15)}《${vnTitles[k]}》<b>${a.total} 分</b></div>
 ${!locked?'<p>'+r.tip+' 和'+r.friends.replace('、','或')+'增进关系也有帮助。</p>':''}
 <div class="break78">${[['行动',a.actions,30],['属性',a.stats,20],['关系',a.friends,10],['选择',a.choice,10]].map(([label,n,max])=>`<span>${label}<b>${n}<i>/${max}</i></b></span>`).join('')}</div>
 <h4>属性条件 · 每满足一项加 5 分</h4><p>长期属性按截至当日的积累估算，不计穿搭加成。</p>
 <div class="tests78">${a.tests.map(([key,n,z,ok])=>!Object.hasOwn(statLabels,key)?`<span class="${ok?'met':''}">旧版条件<i>${ok?'达标':'未达标'}</i></span>`:`<span class="${ok?'met':''}">${icon(ok?'check':'minus',14)}${statLabels[key]} ${vitals9.includes(key)?symMini901(key,z,false):z+' ≥ '+n}<i>${ok?'达标':'未达标'}</i></span>`).join('')}</div>
 <h4>相关行动</h4><p>${names}</p>${locked?'<h4>相关人物</h4><p>'+r.friends+'</p>':''}
 </div></details>`
}
function vnDetails(){
 const v=s.vn,rank=vnRank(s),scores=vnScore(s),offers=vnOffers(s),best=scores[rank[0]].total;
 const chosen=v.route,locked=!!v.snapshot,ready=!!vnTryButton(),guess=offers.length;
 const lead=chosen?routes78[chosen].name+' · '+vnTitles[chosen]:locked?'已收到 '+guess+' 份邀请':v.trial?'已保留「'+routes78[v.trial].name+'」邀请':ready?'想参加'+vnDays[v.tryKey]+'吗？':'9 月 24 日，选一条主线';
 const copy=chosen?'你在九月做出的选择决定了接下来的故事。回看剧情不会改变选择。':
 locked?'继续推进到 9 月 24 日中午，在剧情中回复一份邀请，就会进入对应主线。':
 v.trial?'9 月 24 日中午再决定走哪条主线。你也可以选其他收到的邀请。':
 ready?'预约并参加体验，就能保留这条主线的邀请。9 月 24 日仍可选其他邀请。':
 '九月是四条主线共同的开篇。平时的行动和剧情选择会影响你收到的邀请。24 日中午，在剧情里回复一份邀请，进入对应主线。';
 return `<section class="guide78">
 <div class="lead78"><h3>${lead}</h3><p>${copy}</p>
 ${!chosen&&!locked&&!v.trial&&!ready&&s.date<='2026-09-22'?'<div class="path78"><b>9 月 22 日</b><span>晚上选一项体验，记得预约。</span><b>9 月 23 日</b><span>参加体验，保证收到对应邀请。</span></div>':''}
 ${!chosen?'<small>'+icon('fast',13)+'想自己选主线，快进时请用「剧情暂停」。</small>':''}</div>
 ${ready?vnTryButton():''}
 <div class="label78"><b>${chosen?'当时的邀请':locked?'收到的邀请':'四条主线'}</b><small>${chosen?'点开查看记录':locked?'点开查看详情':'点开看怎样获邀'}</small></div>
 <div class="cards78">${rank.map(k=>routeRow78(k,scores[k],best,offers)).join('')}</div>
 <details class="math78"><summary>邀请怎么算？${icon('down',16)}</summary>
 <p>9 月 23 日结束时，最高分的主线一定会邀请你，其他主线只要与它相差不超过 ${inviteBand80(s)} 分，也会邀请你。参加过体验的那条一定保留。</p>
 <p>${locked?'当时':'当前'}最高 ${best} 分，达到 ${Math.max(0,precise(best-inviteBand80(s)))} 分就${locked?'能收到邀请':'有望收到邀请'}。${!locked?'每天结束后更新，分数线也会跟着变。':''}</p>
 ${v.dormGifts||!s.seen.firstTable?'<p>寝室第一张合照只影响室友关系和后续回忆。这次获得的好感不计入邀请分。</p>':''}
 <p>只计算已完成的相关行动。亲自安排每次 1 分，重复模板 0.6 分，自动安排 0.2 分，熬夜追加 0.5 分。每条主线每天最多获得 3 点行动分。${inviteBand80(s)===30?'':'校园扫街摄影同时计入试镜和采访。专业作业、自习、校对和转写给采访线合计最多加 8 分。'}</p>
 <p>手动回复哪份邀请，就进入哪条主线。全托管会代选排名第一的主线。</p></details></section>`
}
function vnLibrary(chat=false){
 const v=s.vn;if(!v)return;
 const list=v.book.map((o,i)=>[byId(o.id,s),i]).filter(([e])=>e&&(!chat||e.chat)).reverse();
 modal(chat?'九月聊天记录':v.route?'我的南川故事':v.snapshot?'主线邀请':'主线怎么选？',`<div class="stack">${chat?'':vnDetails()}
 ${list.length?'<h3>回看记录</h3>':''}
 ${list.map(([e,i])=>`<button class="tile" onclick="vnReplay(${i},${chat})"><small>${md(e.date)} · ${e.chat?esc(e.chat):'视觉小说'}</small><b>${esc(e.title)}</b><small>${esc(heroLine(s,v.book[i].pick||e.choices[v.book[i].i][0]))}</small></button>`).join('')}</div>`)
}
function vnReplay(i,chat){
 const memory=s.vn.book[i],e=byId(memory.id,s);
 if(e)vnPlay(e,s.date,memory,chat)
}
function vnHero(a,view=1){
 const ids=Array.isArray(a?.ids)&&a.ids.length&&a.ids.every(i=>Number.isInteger(i)&&clothes[i])?a.ids:wornIds(s);
 return `<div id="vnHeroStage" data-name="${esc(heroName(s))}" data-ids="${ids.join(',')}" data-kg="${a?.kg??a?.weight??s.weight}" data-view="${view}" data-paused="${+matchMedia('(prefers-reduced-motion: reduce)').matches}">
 <div class="wcFigure"></div><button class="wcLoader" hidden>载入立绘</button></div>`
}
// One shared media element. Scene boundaries, rather than individual lines, control playback.
const chapterMusic802=(()=>{
 let track=null,scene=null,enabled=true,away=false,restored=false;
 function restorePreference(){
  if(restored)return;
  restored=true;
  try{enabled=localStorage.getItem(storageKey+'musicEnabled')!=='0'}catch{}
 }
 const eligible=e=>!!e.main&&!e.chat&&e.date?.startsWith('2026-09-');
 function paint(){
  if(!scene)return;
  const button=$('vnMusic802');if(!button)return;
  const playing=!!track&&!track.paused&&!track.error;
  button.setAttribute('aria-pressed',String(playing));
  button.title=track?.error?'重试播放音乐':playing?'暂停音乐':'播放音乐';
  button.setAttribute('aria-label',button.title);
 }
 function audio(){
  if(track)return track;
  if(typeof Audio!=='function')return null;
  const a=new Audio();
  a.id='storyTrack802';a.hidden=true;a.loop=true;a.preload='auto';
  for(const event of ['playing','pause','error'])a.addEventListener(event,paint);
  a.src='audio/chapter01.mp3';document.body.appendChild(a);
  track=a;return a
 }
 function sync(){
  if(!scene||!enabled||document.hidden||away){
   if(track&&!track.paused)track.pause();
  }else{
   const a=audio();
   if(a?.paused&&!a.error){
    try{a.play()?.then(paint,paint)}catch{paint()}
   }
  }
  paint()
 }
 function toggle(){
  if(!scene)return;
  enabled=!track||track.paused||!!track.error;
  try{if(!vnSample&&!preview75)localStorage.setItem(storageKey+'musicEnabled',enabled?'1':'0')}catch{}
  if(enabled&&track?.error)track.load();
  sync()
 }
 function prepare(){
  restorePreference();
  if(!enabled||scene)return;
  const a=audio();if(!a)return;
  // Wait for the gesture's play request to settle. If the chapter has already
  // started, it owns playback and the preloader must not interrupt it.
  const finish=()=>{
   if(!scene||!enabled||away||document.hidden)a.pause();
   a.muted=false;
   paint()
  };
  try{a.currentTime=0;a.muted=true;Promise.resolve(a.play()).then(finish,finish)}catch{finish()}
 }
 function enter(r){
  if(!eligible(r.e))return;
  restorePreference();
  if(track)track.muted=false;
  scene=r;
  if(r.e.id==='common01'&&r.at===0&&track)track.currentTime=0;
  // Browsers can refuse sound after a timed intro. Retry on the next story gesture.
  r.node.addEventListener('click',ev=>{
   if(scene===r&&enabled&&track?.paused&&!ev.target.closest('#vnMusic802'))sync()
  },true);
  sync()
 }
 function leave(r){if(scene===r){scene=null;sync()}}
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('pagehide',()=>{away=true;sync()});
 window.addEventListener('pageshow',()=>{away=false;sync()});
 return {eligible,prepare,enter,leave,toggle,allowsEffects:()=>!scene||enabled}
})();

function vnDispose(){
 const r=vnSession;if(!r)return;
 endShot908(r);chapterMusic802.leave(r);
 vnSession=null;r.performance?.release();r.room?.release();clearTimeout(r.timer);clearTimeout(r.next);cancelAnimationFrame(r.raf);
 if(!r.replay&&!r.done&&s===r.state&&s.pending===r.e.id&&s.vn){
  s.vn.cursor={id:r.e.id,at:r.at};put('auto',s)
 }
 r.node?.remove();wardrobeMirror.sync()
}
function vnBind(){
 dlg.addEventListener('close',()=>{if(!dlg.open){vnDispose();if(vnSample)vnSampleExit()}});
 document.addEventListener('keydown',event=>{
  const r=vnSession;if(!r||!dlg.open)return;
  if(r.shot908&&['ArrowLeft','ArrowRight','Escape','Enter',' '].includes(event.key)){event.preventDefault();if(!event.repeat)skipShot908(r);return}
  if(event.key==='Escape'){event.preventDefault();const zoom=r.node.querySelector('.vnZoom');if(zoom)zoom.remove();else vnClose();return}
  if(event.target?.tagName==='BUTTON'&&event.key==='Enter')return;
  if(['Enter',' ','ArrowRight'].includes(event.key)){event.preventDefault();if(!event.repeat)vnNext()}
  if(event.key==='ArrowLeft'&&!r.e.chat&&!r.log&&!r.choices&&!r.end&&r.at>0){r.at--;vnLine()}
 })
}
function vnClose(){
 const r=vnSession;if(r?.log)return vnLog();
 if(r?.replay)return vnLibrary(r.chatReturn);if(vnSample)return vnSampleExit();closeModal()
}
function vnCast(who){
 if(who==='me'||Object.hasOwn(vnMarks,who))return who;
 return Object.keys(people).find(k=>people[k]===who)||null
}
// The face landmarks and the shoulder plane use the same portrait coordinates.
// The eyes close independently of the swaying body. A paused scene has no draw loop.
// The cues use the zero-based story cursor, including narration. A beat
// holds through the following lines, so skip, replay and resume agree.
function storyGesture(e,at,who,text){
 const id=e?.oldOnly?'legacy_'+e.id:e?.id, line=String(text||'');
 const soft='soft',joy='joy',think='think',surprise='surprise',resolve='resolve',shy='shy';
 // Different answers can share a cursor. Match the actual spoken line,
 // including the narrator's next beat when the camera stays on Zhiqing.
 if(id==='common01'&&at>=17){
  if(/本人和照片|那私下说|人都走出好几步/.test(line))return shy;
  if(/还拿过奖|最后一棒|说到最后十米/.test(line))return resolve;
  if(/拍这张照片的人|问过老师|红色相机带/.test(line))return think;
  if(/这题我会|她把地图/.test(line))return joy;
  return soft
 }
 if(id==='firstTable'&&at>=17){
  if(/拍立得|就像那半块饼干|可可低头|笑点很低|三个笑得/.test(line))return joy;
  if(/只投四只手/.test(line))return think;
  return soft
 }
 if(id==='ferryDate'&&at>=20){
  if(/下次换我|那可得给我|他把两张船票/.test(line))return joy;
  if(/以后还能尝尝|下船以后|那我先说|他把自己|不剪了|夹进相机包|我的肚子又响/.test(line))return shy;
  if(/先别说话|他点点头|江水轻轻|你上次走/.test(line))return think;
  return soft
 }
 if(id==='common14'&&at>=18){
  if(/我想跟喜欢的人|像今天这样/.test(line))return soft;
  if(/刚才那句|我刚才说/.test(line))return shy;
  if(/还没好好拍过你/.test(line))return joy;
  return resolve
 }
 if(id==='channelStart'&&at>=26){
  if(/给你和雨眠|周家小馆门口|今天想请你|按下了发布|试试看/.test(line))return joy;
  if(/以前站在哪儿/.test(line))return shy;
  if(/照片里这个人|我把采访本/.test(line))return surprise;
  return soft
 }
 // Six September scenes, the four routes and returning players' scenes.
 const beats={
  guideCourses:{1:soft,3:think,7:resolve},guideDaily:{0:soft,2:surprise,6:think},
  common01:{0:soft,2:think,6:surprise,11:joy,15:think},
  firstTable:{0:surprise,8:joy,11:surprise},
  ferryDate:{0:soft,1:surprise,5:soft,7:joy,9:shy,11:think,16:surprise,18:shy},
  oldFinish:{0:think,11:soft,15:resolve,17:soft},
  common14:{0:soft,3:surprise,6:joy,8:shy,13:think,15:shy,17:think},
  channelStart:{0:soft,3:surprise,18:shy,23:think,24:resolve},
  vnA01:{4:surprise},vnA02:{2:soft,4:shy},vnA04:{4:joy,7:think},vnA06:{1:joy,4:think},
  vnA10:{2:soft,5:think},vnA12:{1:surprise,5:shy},vnA12x:{2:think,4:soft},vnA15:{1:soft,5:think},
  vnA16:{3:think},vnA17:{1:soft},vnA18:{3:soft},vnA19:{3:resolve},vnA20:{0:think,5:resolve},
  vnA21:{1:joy,4:soft},vnA22:{2:think},vnAEnd:{2:soft,6:resolve},
  vnB01:{1:surprise,3:shy},vnB02:{1:think},vnB03:{1:think,4:resolve},vnB04:{2:surprise,6:resolve},
  vnB05:{0:think,4:resolve},vnB06:{1:surprise},vnB07:{3:resolve},vnB08:{0:think},
  vnB09:{3:resolve},vnB10:{3:think},vnB11:{1:soft},vnBEnd:{1:joy},
  vnC01:{1:shy,4:soft},vnC02:{1:surprise},vnC03:{0:joy,2:surprise,4:shy},vnC04:{3:think,5:shy},
  vnC05:{2:think},vnC06:{2:think,5:resolve},vnC07:{2:think},vnC08:{1:resolve},
  vnC09:{0:think,4:resolve},vnC10:{6:joy},vnC11:{1:soft},vnCEnd:{2:soft,5:joy},
  vnD01:{2:think,5:resolve},vnD02:{2:think},vnD03:{2:surprise,5:think},vnD04:{0:think},
  vnD05:{1:think,4:surprise},vnD06:{0:think},vnD07:{1:think},vnD08:{2:soft,4:resolve},
  vnD09:{0:surprise,2:resolve},vnD10:{2:think},vnD11:{2:resolve},vnDEnd:{2:surprise,5:resolve},
  legacy_firstTable:{3:joy},legacy_namePhoto:{1:soft,6:think},legacy_breakfastNote:{2:think,4:joy},
  legacy_ferryDate:{1:surprise},legacy_oldFinish:{0:think},legacy_channelStart:{2:surprise},
  wetMarket:{5:surprise},secondChance:{4:think},firstKey:{1:think,3:shy},unusedShot:{5:think},
  laneEight:{2:surprise,4:think},firstDeal:{2:resolve},fridayChoice:{4:think},snowCard:{1:soft,4:think},
  lastDesk:{2:soft,4:joy},ticketsHome:{2:shy},oldClass:{1:surprise},fourVoices:{3:surprise},
  halfBook:{1:shy,3:joy},newShoes:{3:surprise},modelContract:{1:joy,3:think},southWindow:{2:surprise,5:think},
  chairTest:{3:think},noNarrator:{1:think,4:joy},thirdShare:{5:think},liveOffer:{4:think},
  twoExtra:{1:joy,4:think},friedRice:{1:soft,6:shy},thirdNotice:{2:think},juneNotebook:{1:surprise},
  juneOffice:{1:think},juneRehearsal:{2:resolve},juneLive:{1:joy},juneTrack:{1:soft,5:surprise},
  juneBrand:{2:shy},juneExam:{2:think,6:resolve},juneLastDoor:{2:think},julyTripod:{1:soft,5:shy},
  julyLane:{2:think},julyKeKitchen:{1:soft,6:think},julyTicket:{1:joy,3:think},augPocket:{1:soft},
  augNight:{1:shy,4:think,6:shy},augBus:{1:soft},augMakeup:{2:think},augThirtyOne:{6:soft}
 }[id];
 if(beats){
  let pose=soft;
  for(const start of Object.keys(beats))if(+start<=at)pose=beats[start];
  return pose
 }
 if(who!=='me')return soft;
 if(/吓|怎么会|居然|没想到|啊？/.test(line))return surprise;
 if(/脸红|不好意思|害羞|尴尬/.test(line))return shy;
 if(/我决定|我来吧|我一定|说好了/.test(line))return resolve;
 if(/太好了|哈哈|好耶|真开心/.test(line))return joy;
 if(/怎么办|想想|为什么|担心/.test(line))return think;
 return soft
}
// A performance belongs to one dialogue, never to the wardrobe or the save.
// A performance has a private clock and random stream. Never read or advance the save's RNG.
globalThis.ncActing=(()=>{
 const clip=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
 const ease=(a,b,x)=>{const u=clip((x-a)/(b-a));return u*u*u*(10+u*(6*u-15))};
 const rest=Object.freeze({breath:0,shift:0,roll:0,yaw:0,nod:0,lag:0,focus:0,blink:0,voice:0,wide:0,round:0,arm:0});
 // A group of typed characters is one articulation. Stops and punctuation release the jaw.
 function syllables(text){
  const list=[];
  let phase=0, accent=0;
  for(let i=0;i<text.length;i++){
   const ch=text[i], code=ch.charCodeAt(0);
   if(/[，。、！？：；…“”‘’「」,!?;:.\s]/.test(ch)){
    list.push([0,0,0]); phase=0;accent=1; continue
   }
   if(!phase){
    const stop=/[怕碰不别慢没每帮把吗明白吧爸妈面]/.test(ch);
    const round=/[哦我多说路出不呜住过做手都好果走口又欧oOuU]/.test(ch);
    const wide=/[你一七起咦记谢谢里笑意也见页去听是来时iIeE]/.test(ch);
    const open=/[啊呀吧吗哪大他她看家想好爱到还早aA]/.test(ch);
    const shape=round?[.48,.02,.94]:wide?[.35,.92,0]:open?[.84,.38,0]:[.44+(code%7)*.044,.27,.1];
    const dur=3+code%3, energy=(accent?1:.89)*(.91+(code%5)*.027);
    for(let j=0;j<dur&&i+j<text.length;j++){
     if(/[，。、！？：；…“”‘’「」,!?;:.\s]/.test(text[i+j]))break;
     const u=(j+.5)/dur;
     const k=(j===0&&stop)?0:.15+.85*ease(0,.46,u)*(1-ease(.54,1,u));
     list.push([shape[0]*k*energy,shape[1]*k,shape[2]*k]);phase++
    }
    accent=0
   }
   phase--
  }
  return list
 }
 function create(key,seed=Math.random()*4294967296){
  let state=seed>>>0;
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  const rand=(lo,hi)=>lo+(hi-lo)*random();
  const energy=({ke:1.13,mian:.81,ruo:1,zhou:.85,wang:.74,su:.91,closet:.82})[key]||.93;
  let t=0,cycle=-rand(.2,3.2),inhale=1.58,exhale=2.32,hold=.18,pause=.54,depth=.68;
  let nextLook=rand(1.6,3.6),lookAt=-4,lookFrom=0,lookTo=0;
  let nextShift=rand(4.8,9.5),shiftAt=-6,old=0,goal=0,duration=1.32;
  let blinkAt=rand(1.55,4.8),blinkLen=rand(.177,.222),double=false;
  let line=-1,script='',start=-4,amp=0,side=1,armAmp=0,shapes=[];
  let voice=0,wide=0,round=0,follow=0,velocity=0,first=true;
  function step(dt,r){
   if(r.reduced)return rest;
   dt=clip(dt,0,.1);t+=dt;
   if(t-cycle>=inhale+exhale+hold+pause){
    cycle=t;inhale=rand(1.35,1.95);exhale=rand(1.86,2.72);hold=rand(.06,.26);
    pause=rand(.30,1.16);depth=rand(.52,.96)
   }
   const breath=depth*ease(0,inhale,t-cycle)*(1-ease(inhale+hold,inhale+hold+exhale,t-cycle));
   if(t>=nextShift){
    old=goal;goal=Math.abs(old)>.35?rand(-.16,.16):(random()<.5?-1:1)*rand(.46,.85);
    shiftAt=t;duration=rand(1,1.6);nextShift=t+rand(6.5,13)
   }
   const shift=old+(goal-old)*ease(0,duration,t-shiftAt);
   if(t>=nextLook){
    lookFrom=lookTo;lookTo=Math.abs(lookTo)>.3?rand(-.13,.13):rand(-.67,.68);
    lookAt=t;nextLook=t+rand(1.9,5.4)
   }
   const focus=lookFrom+(lookTo-lookFrom)*ease(0,.115,t-lookAt);
   const gaze=lookFrom+(lookTo-lookFrom)*ease(.082,.62,t-lookAt);
   if(t>blinkAt+blinkLen){
    const echo=!double&&random()<.104; double=echo;
    blinkAt=t+(echo?rand(.105,.20):rand(2.7,6.8));blinkLen=echo?.168:rand(.171,.225)
   }
   const b=(t-blinkAt)/blinkLen;
   const blink=ease(0,.38,b)*(1-ease(.50,1,b));
   if(line!==r.at||script!==r.text){
    line=r.at;script=r.text||'';start=t;shapes=syllables(script);
    const strong=/[!！]/.test(script),question=/[?？]/.test(script);
    const stress=r.talk&&(strong||question||random()<.56);
    amp=stress?(question?-.63:strong?.93:rand(.35,.64))*energy:0;
    side=random()<.5?-1:1;armAmp=stress?rand(.43,.83)*energy:0
   }
   const age=t-start;
   const beat=ease(.055,.315,age)*(1-ease(.315,.855,age))-.16*ease(0,.105,age)*(1-ease(.105,.24,age));
   const intent=beat*amp;
   const arm=armAmp*ease(.08,.42,age)*(1-ease(.49,1.06,age));
   const target=r.talk?shapes[r.night905?Math.floor(age*8):r.spoken??0]:null;
   const damp=1-Math.exp(-dt*(target?.[0]?29:41));
   voice+=((target?.[0]||0)-voice)*damp;
   wide+=((target?.[1]||0)-wide)*damp;round+=((target?.[2]||0)-round)*damp;
   if(!target&&voice<.006)voice=wide=round=0;
   const roll=shift*.009+gaze*.009+intent*side*.014;
   const yaw=gaze*.053+shift*.014+intent*side*.022;
   const driver=shift*.35+roll*23+yaw*9+intent*.28;
   if(first){follow=driver;first=false}
   // A damped follower for secondary motion, substepped for slower software rendering.
   const steps=Math.ceil(dt/.014)||1,h=dt/steps;
   for(let i=0;i<steps;i++){velocity+=((driver-follow)*123-16*velocity)*h;follow+=velocity*h}
   return {breath,shift,roll,yaw,nod:intent*4.5,lag:clip(follow-driver,-1,1),focus,blink,voice,wide,round,arm}
  }
  return {step}
 }
 return {create}
})();

const portrait73=(()=>{
 const W=1080,H=912,M=W/2;
 const names=['soft','joy','think','surprise','resolve','shy'];
 const description=['轻轻微笑','笑着挥手','托腮思考','惊讶','认真回应','低头拢发'];
 // Local anchors in the two costume sheets. The costume change was drawn
 // on the same registration. Eyes, lips and neck each use their own axis.
 const marks=[
  [308,290,225,380,236,327,311,37,0],
  [301,280,203,366,240,294,296,42,1],
  [313,297,231,380,263,308,324,32,0],
  [301,272,222,363,234,309,323,27,2],
  [311,268,216,363,223,315,306,35,0],
  [295,249,269,340,282,287,349,38,3]
 ];
 const lerp=(a,b,t)=>a+(b-a)*t,cut=n=>Math.max(0,Math.min(1,n));
 const S=(a,b,n)=>{const t=cut((n-a)/(b-a));return t*t*(3-2*t)};
 function sheet(w=W,h=H){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c
 }
 const cache=new Map();
 function get(n){
  if(cache.has(n))return cache.get(n);
  const task=new Promise((yes,no)=>{
   const img=new Image(),timer=setTimeout(()=>no(Error('portrait timeout')),10000);
   img.onload=()=>{clearTimeout(timer);yes(img)};
   img.onerror=()=>{clearTimeout(timer);no(Error('portrait unavailable'))};
   img.src=typeof n==='string'&&n.startsWith('natural/')?naturalSheets83[n.slice(8)]:(typeof n==='string'&&n.startsWith('guest/')?'art/vn/'+n.slice(6):(typeof n==='string'?'art/cast74/':'art/cast73/')+n)+'.webp'
  });
  cache.set(n,task);task.catch(()=>{if(cache.get(n)===task)cache.delete(n)});
  if(cache.size>12)cache.delete(cache.keys().next().value);
  return task
 }
 function makeup(model,index,img,rest){
  const [cx,x1,y1,x2,y2,mx,my,lips,kind]=model.register||marks[index];
  const start=M-cx,canvas=sheet(),g=canvas.getContext('2d',{willReadFrequently:true});
  if(model.natural83){
   // Match the original 580 x 887 portrait camera, but retain both sleeve
   // edges in the transparent gutters of the wide canvas.
   g.drawImage(model.natural83,start-230.375/.755,-4/.755,941/.755,(model.natural83.height===706?706:1672)/.755);
   const rows=372,body=g.getImageData(0,0,W,rows),px=body.data;
   g.clearRect(0,0,W,rows);g.drawImage(img,0,0,580,rows,start,0,580,rows);
   const head=g.getImageData(0,0,W,rows).data;
   for(let y=0;y<rows;y++){
    if(y<320){px.set(head.subarray(y*W*4,(y+1)*W*4),y*W*4);continue}
    for(let x=0,n=y*W*4;x<W;x++,n+=4){
     const a=naturalSeam83(230.375+.755*(x-start),4+.755*y);
     const wa=head[n+3]*(1-a),wb=px[n+3]*a,op=wa+wb;
     if(op)for(let c=0;c<3;c++)px[n+c]=(head[n+c]*wa+px[n+c]*wb)/op;
     px[n+3]=op
    }
   }
   g.putImageData(body,0,0)
  }else if(rest)storyLayers(g,img,index,start,rest,model);
  else g.drawImage(img,start,0);
  const original=g.getImageData(0,0,W,H),p=original.data;
  for(let j=3;j<p.length;j+=4){
   const a=p[j];
   if(a===255||!a)continue;
   const b=a<38?Math.round(a*S(4,38,a)):a;
   const f=b/255;
   p[j-3]*=f;p[j-2]*=f;p[j-1]*=f;p[j]=b
  }
  const raw=new Uint32Array(p.buffer);
  canvas.width=canvas.height=1;
  return {raw,index,kind,registerX:cx,ex:[x1+start,x2+start],ey:[y1,y2],mx:mx+start,my,lips,
    slope:(y2-y1)/(x2-x1),pivot:(x1+x2)*.5+start,rest:!!rest,kg:model.kg}
 }
 function packed(a,b,f){
  const m=0xff00ff;
  return (((a&m)*(256-f)+(b&m)*f)>>>8&m)|((((a>>>8)&m)*(256-f)+((b>>>8)&m)*f)&0xff00ff00)
 }
 function tex(p,x,y){
  const j=(y|0)*W+(x|0),f=x*256&255;
  return packed(packed(p[j],p[j+1],f),packed(p[j+W],p[j+1+W],f),y*256&255)
 }
 // Facial controls are registered in each drawing's tilted eye coordinate
 // system. Left/right corner, arch and lower lid are set per eye; the last
 // tuple is lip half-width, centre seam, curvature, tilt and painted opening.
 // A zero lid pair keeps the artist's closed-eye expression untouched.
 const facialKeys={
  me:[
   [[-24,0,24,7,-9,10],[-19,8,27,0,-8,10],[36,3,-6,-.5,0]],
   [[-23,5,21,9,-6,10],[-20,11,24,2,-6,9],[39,5,-6,-1,15]],
   [[-20,-5,21,1,-5,8],[-17,5,23,-5,-4,7],[27,1,-1,-1,0]],
   [[-25,1,24,9,-10,12],[-19,9,28,0,-11,12],[26,1,1,-1,8]],
   [[-25,2,25,6,-9,10],[-19,6,28,1,-9,10],[33,-1,3,-1,0]],
   [0,0,[38,6,-12,-2,0]]
  ],
  ke:[
   [[-21,4,23,8,-6,9],[-14,7,23,3,-6,7],[37,2,-8,-1,0]],
   [[-21,5,23,6,-6,6],[-15,6,23,3,-6,5],[39,1,-10,0,20]],
   [[-21,2,23,7,-11,10],[-14,6,24,0,-10,11],[19,-1,4,0,8]],
   [[-21,0,25,6,-6,6],[-16,5,23,-1,-7,5],[37,1,-11,-1,11]],
   [[-20,6,25,6,-6,6],[-13,6,23,2,-6,6],[36,0,-11,-1,20]],
   [[-20,4,24,6,-9,9],[-14,6,22,1,-9,10],[29,0,0,-.5,0]]
  ],
  mian:[
   [[-18,2,19,5,-5,6],[-10,5,19,0,-6,5],[28,2,-5,0,0]],
   [[-18,0,19,5,-6,6],[-12,5,18,0,-7,5],[28,2,-5,-2,0]],
   [0,0,[31,2,-8,-1,15]],
   [[-20,-3,14,0,-3,6],[-17,1,15,-3,-4,6],[24,0,0,-.5,0]],
   [[-19,2,19,6,-6,6],[-12,5,19,1,-7,6],[34,3,-8,-1,11]],
   [[-18,1,19,6,-6,7],[-11,6,21,0,-6,7],[26,0,-1,1,0]]
  ],
  ruo:[
   [[-18,0,19,6,-6,7],[-13,6,21,0,-6,7],[32,2,-8,0,0]],
   [[-18,-2,20,5,-5,5],[-14,6,20,-1,-5,6],[32,2,-10,0,8]],
   [[-19,0,19,5,-9,9],[-14,6,20,0,-9,10],[24,-1,2,0,10]],
   [[-18,2,21,9,-4,6],[-14,6,20,0,-5,6],[33,0,-12,-1,19]],
   [[-18,-3,19,6,-5,6],[-15,6,20,-3,-5,6],[25,0,-3,0,0]],
   [[-18,0,21,8,-6,7],[-12,7,20,1,-6,7],[31,2,-8,0,0]]
  ]
 };
 const guestKeys={
  ke:[[-23,2,19,6,-6,8],[-15,6,23,2,-6,8],[37,0,-7,0,0]],
  mian:[[-20,2,21,5,-6,7],[-12,6,21,0,-7,7],[32,2,-5,0,0]],
  qing:[[-22,1,23,7,-5,6],[-14,7,25,0,-5,6],[35,0,-6,0,0]],
  ruo:[[-21,0,22,7,-6,7],[-14,7,25,-2,-7,7],[36,2,-9,-2,0]],
  su:[[-17,-3,20,6,-7,6],[-18,6,25,0,-6,7],[35,0,-5,0,0]],
  wang:[[-21,5,16,6,-3,6],[-17,6,21,5,-3,6],[39,0,-4,0,0]],
  zhou:[[-22,5,20,5,-3,6],[-16,5,20,1,-5,5],[35,1,-2,-2,0]]
 };
 function facialRig(a){
  const {raw,ex,ey,mx,my,slope}=a;
  const keys=a.bloom?[[-19,-1,19,3,-8,7],[-18,2,19,-1,-7,7],[26,2,-4,-.4,0]]:guestKeys[a.legacy]||facialKeys[a.room||'me'][a.index];
  const glass=a.room==='mian'||a.legacy==='mian'||a.legacy==='wang';
  const mix=(c,d,t)=>packed(c,d,Math.round(256*cut(t)));
  const light=c=>(c&255)+2*(c>>8&255)+(c>>16&255);
  const eyes=[],lips=[];
  for(let n=0;n<2;n++){
   if(!keys[n])continue;
   const [left,lY,right,rY,peak,base]=keys[n];
   const cx=ex[n],cy=ey[n],outer=n?right:left;
   for(let dx=left-3;dx<=right+3;dx++){
    const x=cx+dx,axis=cy+dx*slope,u=dx/(dx<0?left:right),end=dx<0?lY:rY;
    const arc=cut(1-u*u),taper=S(0,6,Math.min(dx-left+3,right+3-dx));
    const upper=lerp(end,peak,arc),bottom=lerp(end,base,arc);
    const out=dx/outer;
    const male=a.legacy==='wang'||a.legacy==='zhou';
    const track=lerp(end*.68-.7,base*.7,arc);
    const taperIn=S(0,.84,1+Math.min(0,out));
    const thick=(glass?1.15:male?1.24:1.48)*(.56+.52*taperIn)+.35*S(.35,.9,out);
    const at=y=>tex(raw,x,axis+y);
    // Sample in the lens, never across its rim. Keep the same lash colour
    // and local light as the painting instead of a uniform ink stroke.
    const rim=glass?4.5:male?7.5:11.5;
    let shade=at(upper-rim),cheek=at(bottom+4.5),lash=at(upper);
    for(let k=1;k<=3;k++){
     let s=at(upper-rim+k*.68);
     if(light(s)>light(shade))shade=s;
     s=at(upper+k*.7);
     if(light(s)<light(lash))lash=s;
     s=at(upper-k*.7);
     if(light(s)<light(lash))lash=s
    }
    // A soft wash sampled over the whole lid avoids vertical streaks in
    // the closed pose. Fine texture comes from the same cheek and lens.
    const shadowX=cx+dx*.56;
    const shadowY=cy+(shadowX-cx)*slope;
    const zone=(sx,sy)=>tex(raw,shadowX+sx,shadowY+sy+slope*sx);
    const shadeBand=(sy)=>mix(mix(zone(-2,sy),zone(2,sy),.5),zone(0,sy),.36);
    const mid=mix(shadeBand(base+5),shadeBand(peak-.76*rim),.31);
    const soft=mix(mid,mix(shade,cheek,.5),glass?.12:.18);
    const lid=mix(soft,0xff425476,.081);
    const ink=mix(lash,0xff251e36,cut(.13+(light(lash)-300)/650));
    const y0=Math.floor(axis+upper-rim-1),y1=Math.ceil(axis+bottom+5);
    const pixels=[];
    for(let y=y0;y<=y1;y++){
     const v=y-axis;
     const matte=taper*S(upper-rim,upper-.49*rim,v)*S(bottom+4.8,bottom+1,v);
     if(!matte)continue;
     const iris=S(upper,upper+3,v)*S(bottom+1,bottom-2,v)*S(0,.47,arc);
     const shadow=S(upper-rim,track+2,v);
     const grain=zone(0,base+3.6+Math.abs(v-base)*.49);
     const skin=mix(lid,grain,.24+.26*shadow);
     pixels.push({i:y*W+x,v,y,matte,iris,skin})
    }
    eyes.push({x,upper,bottom,track,thick,ink,pixels,out,side:n?1:-1,lashScale:male?.29:glass?.54:.9})
   }
  }
  const [span,center,bow,tilt,opening]=keys[2];
  const covered=a.room==='mian'&&a.index===2;
  // The mouth opening follows the existing line between the lips. Fit
  // small deviations in the original paint without moving the corners.
  const seams=[];
  for(let dx=-span-8;dx<=span+8;dx++){
   const d=dx/span,x=mx+dx,axis=my+slope*dx;
   const y=axis+center+bow*d*d+tilt*d;
   let line=y,ink=light(tex(raw,x,y));
   if(!opening)for(let k=-3;k<=3;k++){
    const L=light(tex(raw,x,y+k))+Math.abs(k)*8;
    if(L<ink){line=y+k;ink=L}
   }
   seams.push(line)
  }
  for(let i=2;i<seams.length-2;i++){
   const dx=i-span-8,x=mx+dx,d=dx/span,sq=d*d;
   const line=(seams[i-2]+seams[i-1]*2+seams[i]*3+seams[i+1]*2+seams[i+2])/9;
   const width=S(span+6,span*.58,Math.abs(dx))*(covered?S(16,7,dx):1);
   const arc=cut(1-sq),height=opening*.5*arc;
   const radius=height+21;
   const pixels=[];
   for(let y=Math.floor(line-radius);y<=line+radius;y++){
    const v=y-line;
    const weight=S(radius,height+7,Math.abs(v))*width;
    if(!weight)continue;
    pixels.push({y,i:y*W+x,v,weight})
   }
   lips.push({pixels,x,dx,sq,arc,height})
  }
  return {eyes,lips,opening}
 }
 function face(a,frame,closed,focus,voice,wide=0,round=0){
  const {raw,slope}=a;
  const rig=a.features??=facialRig(a),{eyes,lips,opening}=rig;
  const fresh=rig.target!==frame;
  rig.target=frame;
  const blink=cut(closed),gaze=1.75*focus*(1-blink);
  if(fresh||blink!==rig.blink||gaze!==rig.gaze)for(const col of eyes){
   const {x,upper,bottom,track,thick,ink,pixels,out,side,lashScale}=col;
   const edge=lerp(upper,track,blink),lower=lerp(bottom,track,blink*blink);
   for(const p of pixels){
    const {i,v,y,matte,iris,skin}=p;
    const move=gaze*iris;
    let c=move?tex(raw,x-move,y-move*slope):raw[i];
    if(blink>.002){
     const cover=Math.max(S(-1,1.4,edge-v),S(-1,1.4,v-lower)*S(.42,.92,blink));
     const mask=matte*S(0,.22,blink)*Math.max(cover,S(.82,.97,blink));
     if(mask)c=packed(c,skin,Math.round(mask*256));
     // Fine lashes trail the lid, with a small fan at the outer edge.
     const q=v-edge,d=Math.abs(q),root=S(thick+.86,thick*.19,d);
     const tip=q<0?0:S(5.2,1.2,q)*S(-.4,.66,out)*lashScale;
     const fibre=tip?tip*S(.36,.99,Math.cos((x-side*q*(.17+.46*out))*1.93+.23*Math.sin(x*2.86))):0;
     const crease=.14*S(1.6,0,Math.abs(q+5.9))*blink;
     const lash=Math.max(root,.82*fibre,.12*S(4,0,d),crease)*matte*S(0,.23,blink);
     if(lash)c=packed(c,ink,Math.round(242*lash))
    }
    frame[i]=c
   }
  }
  rig.gaze=gaze;rig.blink=blink;
  if(!fresh&&voice===rig.voice&&wide===rig.wide&&round===rig.round)return;
  rig.voice=voice;rig.wide=wide;rig.round=round;
  for(const col of lips){
   const {pixels,x,dx,sq,arc,height}=col;
   if(voice<=.001){for(const p of pixels)frame[p.i]=raw[p.i];continue}
   const spread=(.063*wide-.12*round)*S(0,.36,voice);
   const gap=voice*(7.1+2.7*round-2.2*wide)*cut(1-sq*(1+.88*round-.13*wide));
   for(const p of pixels){
    const {i,v,y,weight}=p;
    const side=dx*spread*weight;
    const lift=opening?voice*Math.min(5,opening*.48)*S(-height*.55,height+.8,v)*arc:
     gap*(S(-1,gap+1,v)-.12);
    let c=tex(raw,x-side,y-side*slope-lift*weight);
    if(!opening&&gap>.1){
     const q=v+gap*.12;
     const blend=S(-.85,.75,q)*S(gap+.75,gap-.8,q)*S(0,2.5,gap)*weight;
     if(blend){
      let shadow=packed(0xff241b48,0xff5453a2,Math.round(193*S(.22,1,q/gap)));
      const teeth=S(.3,.82,wide)*S(1.5,3.8,gap)*S(2.7,.85,q)*S(.54,.09,sq);
      if(teeth)shadow=packed(shadow,0xffcfe2ed,Math.round(181*teeth));
      c=packed(c,shadow,Math.round(238*blend))
     }
    }
    frame[i]=c
   }
  }
 }
 // Each chain is specified in its painting's own coordinates, before costume fitting.
 // [shoulder, elbow, wrist, palm, contact (0 free, 1 face, 2 strap/chest), gain]
 const chains={
  me:[
   [[146,454,82,762,171,637,187,578,2,.22]],
   [[432,469,527,652,473,428,471,348,0,1]],
   [[150,454,178,709,243,489,279,408,1,.28]],
   [[438,474,496,706,407,471,370,388,1,.37]],
   [[151,464,102,784,242,657,316,594,2,.54]],
   [[429,482,514,647,466,390,462,284,1,.28]]],
  ke:[[],
   [[117,431,191,699,250,464,274,396,2,.37],[428,416,387,700,322,458,298,397,2,.37]],
   [[444,432,492,630,466,454,468,384,0,.76],[138,435,110,708,251,535,274,480,2,.53]],
   [[130,402,89,460,138,347,169,315,1,.24]],
   [[131,413,106,655,174,432,178,361,0,.54]],
   [[119,433,126,711,236,597,292,538,2,.37],[427,427,387,731,327,606,322,536,2,.37]]],
  mian:[[],[[451,390,493,483,446,294,417,216,1,.19]],
   [[436,396,416,612,367,339,381,275,1,.23]],
   [[156,424,143,672,260,528,290,464,2,.22],[445,424,468,641,395,518,362,467,2,.22]],
   [[146,419,194,637,269,533,293,484,2,.26],[436,423,464,627,387,543,361,496,2,.26]],[]],
  ruo:[[],[[121,422,100,559,278,552,335,544,2,.28]],
   [[162,431,120,564,208,589,267,569,0,.36]],
   [[161,416,87,562,148,406,193,336,0,.71]],[],
   [[175,433,146,661,264,559,319,496,0,.57]]]
 };
 // Single-pose drawings have several sleeves but most wrists are below the crop.
 const guestArms={
  zhou:[[95,417,70,674,99,887,107,925,0,.35],[372,432,411,671,412,866,440,915,0,.18]],
  qing:[[84,432,63,690,51,880,40,929,0,.31]],
  wang:[[87,437,71,689,84,883,92,916,0,.26]],
  su:[[98,416,73,681,65,880,64,920,0,.34]],
  ke:[[88,456,87,738,62,984,65,1020,0,.28]],
  mian:[[102,469,98,734,94,989,96,1023,0,.25]],
  ruo:[[108,424,102,693,131,976,131,1010,0,.29]]
 };
 // A breeze belongs to the campus portrait. Each lock is a short damped chain.
 // Its roots follow the painted scalp. The distal joints catch up after a gust.
 function breeze823(){
  let time=0;
  const locks=[[-.06,1.04,8.2],[.19,.72,9.8],[.08,.94,7.4],[-.12,.73,8.9],[0,.38,12.1],[.25,.46,13.7]].map(([phase,gain,k])=>({
   phase,gain,k,x:new Float64Array(4),v:new Float64Array(4)
  }));
  function step(dt,lag){
   const steps=Math.ceil(dt/.012)||1,h=dt/steps;
   for(let n=0;n<steps;n++){
    time+=h;
    for(const l of locks){
     const {phase,gain,k,x,v}=l;
     const t=time+phase;
     const gust=S(-.34,.93,Math.sin(1.58*t-.55+.44*Math.sin(t*.63)));
     const wind=-(.13+.69*gust+.17*Math.sin(3.52*t+1)+.12*Math.sin(2.16*t+.9)
                   +(.07+.095*gust)*Math.sin(5.7*t+5*phase)+.055*Math.sin(8.1*t-3*phase));
     const drive=gain*(wind+lag*1.7)*S(0,.68,time);
     for(let i=1;i<=3;i++){
      const target=i===1?drive:drive*.32+x[i-1]*.68;
      v[i]+=((target-x[i])*k*k-1.25*k*v[i])*h;
      x[i]+=v[i]*h
     }
    }
   }
   return locks
  }
  return {step}
 }
 function hairRig823(a,nx,ny){
  const group=a.index===0?0:a.index===1?1:2;
  const locks=[];
  // The inner rails are drawn in sheet coordinates. Keep all control points
  // on the hair side of the cheeks, brow, waving fingers and bag strap.
  const [left,right,part,tip]=[[247,408,353,411],[217,396,374,408],[205,384,314,428]][group];
  function bindPoint(x,y,i){
   x+=a.registerX-M;
   if(y<70||y>tip+16||x<30||x>574)return;
   const side=x<part?-1:1;
   const edge=side<0?left-x:x-right;
   const contact=side>0&&group?1-S(group===1?202:157,group===1?254:211,y):1;
   const limit=side>0&&group===0?tip+12:tip;
   const arc=S(75,317,y);
   const falloff=(1-S(limit-50,limit+13,y))*contact;
   const outer=S(9,73,edge);
   const mask=falloff*S(8,55,edge)*arc;
   if(mask>.0001){
    const travel=mask*(5+8*outer)*(side===1?.74:1);
    const depth=1+2*S(154,382,y),joint=Math.min(2,Math.floor(depth));
    locks.push({i,zone:side<0?0:2,joint,mix:depth-joint,outer,gain:travel,side});
    return
   }
   // Wispy ends over the forehead stop above the eyebrows. No eyelid vertices move.
   const eyeLine=a.ey[0]+(x-(a.ex[0]+a.registerX-M))*a.slope;
   const fringe=S(eyeLine-121,eyeLine-46,y)*(1-S(eyeLine-46,eyeLine-20,y))*
    (1-S(41,77,Math.abs(x-part)))*S(-6,6,eyeLine-25-y);
   if(fringe>.0001)locks.push({i,zone:4,joint:1,mix:.55,outer:S(-16,15,part-x),gain:fringe*4.7,side:0})
  }
  function move(vertices,wind){
   for(const p of locks){
    const {i,zone,joint,mix,outer,gain,side}=p,l=wind[zone].x,r=wind[zone+1].x;
    const d=lerp(lerp(r[joint],r[joint+1],mix),lerp(l[joint],l[joint+1],mix),outer);
    vertices[i]+=gain*d;
    vertices[i+1]+=gain*(side*d*.12-.16*d*d)
   }
  }
  return {bindPoint,move,group}
 }
 // Fine loose strands are cubic ribbons rather than part of the face texture.
 // Coordinates are registered per drawing; endpoints inherit the deformed mesh.
 function silk823(style,box='0 0 1080 912'){
  const ns='http://www.w3.org/2000/svg',el=name=>document.createElementNS(ns,name);
  const svg=el('svg');
  svg.setAttribute('viewBox',box);svg.setAttribute('preserveAspectRatio','xMidYMax meet');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('class','hair823');
  svg.style.cssText=style+';overflow:visible';
  const paths=['#6b3c2a68','#995f4460','#e6b18d79','#ffdfb560'].map(color=>{
   const p=el('path');p.setAttribute('fill',color);svg.append(p);return p
  });
  // root, two handles, tip, lock, wind exposure, thickness. Leave the
  // right cheek clear for the hand in the two contact drawings.
  const poses=[
   [[253,75,199,110,162,260,106,290,0,18,2.7],
    [214,139,158,257,64,331,144,420,1,23,3.6],
    [201,246,143,308,110,411,198,449,0,13,3.2],
    [238,248,188,323,190,426,259,450,1,9,2],
    [423,95,503,198,464,274,520,331,2,10,2.7],
    [470,235,503,322,540,391,460,445,3,17,3.3],
    [457,302,501,369,451,458,393,463,2,10,2.3],
    [348,101,330,147,325,197,289,210,4,4,1.7],
    [347,40,326,-1,269,16,237,55,5,5,2]],
   [[260,76,175,135,152,242,78,279,0,24,2.6],
    [209,164,140,255,29,330,124,399,1,20,3.2],
    [163,228,93,345,96,402,182,442,0,19,3.4],
    [218,252,176,327,164,404,228,450,1,10,2.1],
    [433,101,479,142,495,231,464,269,2,5,2.4],
    [377,110,357,158,354,188,313,200,4,5,1.9],
    [372,52,358,6,280,17,248,53,5,5,2]],
   [[214,91,168,139,134,274,77,309,0,21,2.5],
    [162,204,92,301,43,370,125,436,1,22,3.6],
    [141,233,91,378,93,432,182,459,0,17,2.8],
    [208,283,176,336,165,433,226,472,1,9,2.4],
    [389,82,434,103,464,176,471,231,2,5,2.2],
    [309,150,302,200,278,233,257,246,4,4,1.7],
    [333,42,306,2,243,24,201,65,5,4,2]]
  ];
  let last=null,brush;
  function draw(mesh,wind,host){
   if(svg.parentNode!==host)host.append(svg);
   if(last!==mesh){
    last=mesh;brush=mesh.strands(poses)
   }
   const d=['','','',''];
   for(const {sample,zone,amp,size} of brush){
    const [x,y,b,c,e,f,g,h]=sample(),w=wind[zone].x;
    const dx=amp*(w[3]+.6*(w[3]-w[1])),lift=Math.abs(dx)*.47;
    // Paint a translucent core, an off-centre sunlit edge, and a finer
    // wisp that trails the same stem. Both ends taper into the drawing.
    const norm=size/(Math.hypot(g-x,h-y)||1),u=norm*(h-y),v=norm*(x-g);
    const ribbon=(n,k,bias,spread)=>{
     const a=b+amp*w[1]*.22+u*bias,j=c+v*bias;
     const l=e+amp*w[2]*.72+u*(bias+spread),m=f+v*(bias+spread)-lift*.42;
     const ox=g+dx+u*spread,oy=h+v*spread-lift;
     const xy=(x,y)=>Math.round(x*100)/100+' '+Math.round(y*100)/100;
     d[n]+='M'+xy(x,y)+'C'+xy(a,j)+' '+xy(l,m)+' '+xy(ox,oy)+'C'+xy(l+u*k*.68,m+v*k*.68)+' '+xy(a+u*k,j+v*k)+' '+xy(x,y)+'Z'
    };
    ribbon(zone>3?1:0,1.45,-.68,0);
    ribbon(2,.65,.36,.25);
    if(zone<4){
     ribbon(1,.68,-1.18,-1.65+.53*w[3]);
     ribbon(3,.58,.95,1.5-.68*w[1])
    }
   }
   paths.forEach((path,i)=>path.setAttribute('d',d[i]))
  }
  return {draw,remove(){svg.remove();last=brush=null}}
 }

 function bind(a,windy){
  const f=cut((a.kg-50)/31.25),b=cut((a.kg-81.25)/68.75),l=cut((50-a.kg)/12);
  const neck=a.bloom?279:a.my+82,origin=a.pivot,ex=(a.ey[0]+a.ey[1])*.5;
  const long=a.room==='mian'||a.legacy==='su',pony=a.room==='ruo';
  const actor=a.legacy||a.room||'me';
  const points=[],indices=[],pos=[];
  const nx=72,ny=84;
  const locks=windy?hairRig823(a,nx,ny):null;
  const axis=a.registerX;
  const native=a.homeArm85?[a.homeArm85]:a.bloom?[a.bloom]:a.legacy?guestArms[actor].map(row=>row.map((v,i)=>i<8?v*a.factor:v)):chains[actor][a.index];
  const arms=native.map(([sx,sy,el,ey,wx,wy,hx,hy,pin,gain])=>{
   const sign=sx>axis?-1:1;
   return {sx:sx+M-axis,sy,el:el+M-axis,ey,wx:wx+M-axis,wy,hx:hx+M-axis,hy,pin,gain,sign}
  });
  // Store smooth weights once. The hand belongs to the wrist, including raised fingers.
  function capsule(x,y,x0,y0,x1,y1){
   const dx=x1-x0,dy=y1-y0;
   const u=cut(((x-x0)*dx+(y-y0)*dy)/(dx*dx+dy*dy||1));
   return Math.hypot(x-x0-u*dx,y-y0-u*dy)
  }
  for(let v=0;v<=ny;v++)for(let h=0;h<=nx;h++){
   const x=h*W/nx,y=v*H/ny,i=points.length;
   const c=x-origin,d=Math.abs(c);
   let wt=0,chain,fore=0,palm=0;
   for(const limb of arms){
    const {sx,sy,el,ey,wx,wy,hx,hy,pin}=limb;
    const high=pin===0&&actor==='me'&&a.index===1;
    const palmD=capsule(x,y,wx,wy,hx+(.63*(hx-wx)),hy+(.62*(hy-wy)));
    const lowerD=capsule(x,y,el,ey,wx,wy),upperD=capsule(x,y,sx,sy,el,ey);
    const p=1-S(high?56:32,high?139:108,palmD);
    const lo=1-S(25,98,lowerD),up=1-S(25,102,upperD);
    const strength=Math.max(p,lo,up)*(high?S(60,179,c):1);
    if(strength>wt){
     wt=strength;chain=limb;
     fore=Math.max(p,S(-45,44,upperD-lowerD));palm=p*S(-30,36,lowerD-palmD+13);
    }
   }
   // Keep cheek and eye contours attached to the skull even near a raised palm.
   const faceLock=(1-S(63,130,d))*(1-S(a.my-12,a.my+61,y));
   const contact=chain?.pin===1?wt*palm:0;
   wt*=1-faceLock;
   if(chain?.pin===2)wt*=S(a.my-8,a.my+92,y);
   if(arms.length>1)wt*=.48+.52*S(0,64,Math.abs(x-M));
   // Rigid cranial cap, short neck blend. The jaw ends above the collar.
   const cap=(1-S(neck-39,neck+55,y))*(1-S(119,239,d));
   const head=lerp(cap*(1-wt*fore*.76),1,contact);
   const skull=cut(head);
   const cheek=S(ex-43,ex+78,y)*(1-S(a.my+71,a.my+175,y))*(1-S(95,203,d));
   const hairEnd=long?701:pony&&c<0?461:neck+75;
   const hair=S(78,152,d)*(1-S(neck-22,hairEnd,y))*(1-wt)*S(58,ex+80,y);
   const chin=(1-S(29,100,d))*S(a.my+5,a.my+47,y)*(1-S(a.my+65,a.my+146,y));
   const torso=S(316,595,y),waist=S(502,825,y);
   const frame=(.062*f+.095*b-.035*l)*S(22,121,d)+(.095*f+.116*b-.046*l)*cheek*S(10,84,d);
   const wider=lerp(frame,a.rest?-.07*l:.176*f+.23*b-.055*l+waist*(.056*f+.176*b-.03*l),torso);
   const X=x+(x-M)*wider,Y=y+chin*(5*f+7*b-2*l)+(f*4+b*7)*cheek;
   const pivot=a.bloom?M+481-axis:M+(origin-M)*(1+wider);
   const depth=67*Math.sqrt(cut(1-((X-pivot)/(184*(1+wider)))**2));
   const lift=S(neck-41,neck+69,y)*(1-S(neck+85,neck+345,y));
   const shoulder=(1-S(neck+53,neck+376,y));
   const bend=1-S(neck-10,H-24,y);
   const wx=wt*(1-contact)*(chain?.pin===2?.56:.82);
   points.push({X,Y,x,y,pivot,skull,depth,hair,lift,shoulder,bend,chin,chain,wx,fore,palm});
   if(locks)locks.bindPoint(x,y,i*4);
   pos.push(0,0,x/W,y/H);
   if(v&&h){const j=i-nx-2;indices.push(j,j+1,i,j,i-1,i)}
  }
  const vertices=new Float32Array(pos);
  function pose(m){
   const {breath,shift,roll,yaw,nod,lag,arm,voice}=m;
   const cy=Math.cos(yaw),sy=Math.sin(yaw),ct=Math.cos(roll),st=Math.sin(roll);
   const dx=m.joinX||0,dy=m.joinY||0;
   const angle=m.align||0,sa=Math.sin(angle),ca=Math.cos(angle)-1;
   const mass=1-.14*f-.12*b;
   // Forward kinematics. All three rotations are small; offsets below a joint
   // inherit the rotations above it. Contact poses constrain the distal joint.
   for(const j of arms){
    const u=j.sign*j.gain*mass;
    j.up=u*(.009*arm+.004*shift+.001*breath);
    j.lo=u*(.018*arm+.003*lag);
    j.tip=u*(.037*arm+.011*lag);
   }
   let k=0;
   for(const q of points){
    const {X,Y,pivot,skull,depth,hair,lift,shoulder,bend,chin,chain:j,wx,fore,palm}=q;
    const c=X-pivot,forward=c*cy+depth*sy;
    const lateral=forward*ct-(Y-neck)*st-c;
    const vertical=forward*st+(Y-neck)*(ct-1);
    const follow=skull+(1-skull)*hair*.64;
    let xx=X+shift*bend*5.1+dx*bend+lateral*follow+hair*lag*(long?8.6:5.3);
    let yy=Y+(vertical+nod)*follow+dy*bend+lag*hair*1.45;
    // Register the two painted eye lines around their centre, leaving the shoulders settled.
    if(angle){
     xx+=(ca*c-sa*(Y-ex))*follow;
     yy+=(sa*c+ca*(Y-ex))*follow
    }
    // Shoulders lift while the sternum stays centered. No vertical scale is applied to the face.
    xx+=(X-M)*.0036*lift*breath;
    yy-=breath*(.94*shoulder+1.57*lift*(1-skull))+.0034*(X-M)*shift*lift;
    yy+=voice*chin*.95;
    if(j){
     xx-=wx*((q.y-j.sy)*j.up+fore*(q.y-j.ey)*j.lo+palm*(q.y-j.wy)*j.tip);
     yy+=wx*((q.x-j.sx)*j.up+fore*(q.x-j.el)*j.lo+palm*(q.x-j.wx)*j.tip)
    }
    vertices[k]=xx;vertices[k+1]=yy;k+=4
   }
   if(locks&&m.wind)locks.move(vertices,m.wind);
   return vertices
  }
  function strands(poses){
   // Share coordinate transforms with the active outfit, gaze and body size.
   return poses[locks.group].map(row=>{
    const coords=new Float32Array(8),map=[];
    for(let t=0;t<8;t+=2){
     const h=(row[t]+M-a.registerX)*nx/W,v=Math.max(0,row[t+1])*ny/H;
     const x=Math.floor(h),y=Math.floor(v);
     map.push([4*(x+y*(nx+1)),h-x,v-y])
    }
    function sample(){
     let j=0;
     for(const [index,u,v] of map){
      const next=index+4*(nx+1);
      for(let k=0;k<2;k++)coords[j++]=Math.round(lerp(lerp(vertices[index+k],vertices[index+k+4],u),
       lerp(vertices[next+k],vertices[next+k+4],u),v)*100)/100
     }
     return coords
    }
    return {sample,zone:row[8],amp:row[9],size:row[10]}
   })
  }
  return {pose,strands,indices:new Uint16Array(indices)}
 }
// Dialogue-only clothing layer. Reconstruct a resting sleeve using the
// opposite arm and blend at the seam, keeping buttons and front folds intact.
function storyTorso(src,kg,id){
 const w=941,h=829,out=document.createElement('canvas');
 out.width=w;out.height=h;
 const ctx=out.getContext('2d'),frame=ctx.createImageData(w,h);
 const a=src.getContext('2d').getImageData(0,0,w,h).data,b=frame.data;
 const curve=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
 const f=Math.min(1,Math.max(0,(kg-50)/31.25)),g=Math.min(1,Math.max(0,(kg-81.25)/68.75));
 const axis=469,neck=54+13*f+15*g,tip=152+17*f+14*g;
 const shoulder=326-8*f-11*g+(id===10||id===28||id===31?6:0);
 const yMin=new Float32Array(axis+1);
 for(let dx=0;dx<=axis;dx++){
  const upper=shoulder+(dx-tip)*.27;
  yMin[dx]=264+(upper-264)*curve((dx-neck+13)/46)
 }
 for(let y=264;y<h;y++){
  const join=axis+65+(58+19*f+37*g)*curve((y-330)/210);
  for(let x=0;x<=2*axis;x++){
   const i=(y*w+x)*4,dx=Math.abs(x-axis);
   if(y<yMin[dx])continue;
   const j=(y*w+2*axis-x)*4,u=curve((x-join+20)/40);
   const l=(1-u)*a[i+3],r=u*a[j+3],alpha=l+r;
   if(!alpha)continue;
   b[i+3]=alpha*curve((y-yMin[dx])/3.5);
   for(let c=0;c<3;c++)b[i+c]=(l*a[i+c]+r*a[j+c])/alpha;
   // Continue neckline and fabric beneath the fringe of the new portrait.
   if(y<367&&dx>16&&dx<tip+13){
    if(x>axis&&y<318&&dx<78){
     const shade=curve((a[j+1]-b[i+1]-15)/60)*curve((318-y)/18)*curve((78-dx)/15)*curve((dx-16)/12);
     if(shade&&a[j+3]>190)for(let c=0;c<3;c++)b[i+c]+=shade*(a[j+c]-b[i+c]);
    }
    const brown=curve((b[i]-b[i+1]-4)/23)*curve((214-b[i+1])/78);
    const m=brown*curve((dx-32)/26)*curve((367-y)/26);
    if(m){
     const t=4*(w*Math.round(360+(y-327)*.38)+axis-dx);
     if(a[t+3]>190)for(let c=0;c<3;c++)b[i+c]+=m*(a[t+c]-b[i+c]);
    }
   }
  }
  // Tiny alpha gaps in the highlights of the white puffer jacket.
  if(id===6&&y>340&&y<570)for(let x=24;x<w-24;x++){
   const i=(y*w+x)*4;
   if(b[i+3]>=235||b[i-1]<235)continue;
   let k=1;
   while(k<=22&&b[i+4*k+3]<235)k++;
   if(k>22)continue;
   for(let t=0;t<k;t++)for(let c=0;c<4;c++)
    b[i+4*t+c]=(b[i-4+c]*(k-t)+b[i+4*k+c]*(t+1))/(k+1);
   x+=k;
  }
 }
 ctx.putImageData(frame,0,0);
 return out
}
// Bend only the outer strip of the current garment towards the painted
// elbow. The centre line, fasteners and the opposite arm stay stationary.
function storyBase(g,index,model,body){
 g.drawImage(body,M-469*1.36,8,941*1.36,829*1.36);
 if(!index)return;
 const {kg,id}=model,b=cut((kg-50)/31.25),u=cut((kg-81.25)/68.75);
 const left=index===2||index===4;
 const waist=157+47*b+66*u+([6,7,14,35].includes(id)?11:0);
 const bend=[0,731,784,784,850,688][index]+b*8+u*10;
 const center=[0,218,149,194,220,214][index];
 const origin=left?0:M,frame=g.getImageData(origin,541,M,H-541),p=new Uint32Array(frame.data.buffer);
 const row=new Uint32Array(M);
 for(let y=541;y<H;y++){
  const base=(y-541)*M+(left?M-1:0),dir=left?-1:1;
  for(let d=0;d<M;d++)row[d]=p[base+d*dir];
  const seam=waist+(y-bend>0?S(bend,920,y)*17:0);
  const active=S(bend-199,bend-31,y);
  if(!active)continue;
  let edge=M-1;
  while(edge>seam&&row[edge]>>>24<150)edge--;
  const width=Math.max(72,Math.min(edge-seam,99+b*22+u*50));
  const shift=Math.round(Math.max(0,(edge-width*.5-center)*active));
  const tip=edge-shift-width*.5,cap=cut((y-bend+54)/62)**2;
  let boundary=seam;
  for(let dx=Math.floor(seam*.75);dx<seam;dx++){
   if((row[dx]>>>24)<80){boundary=dx;break}
  }
  for(let d=Math.max(0,Math.floor(boundary-shift));d<M;d++){
   const src=d+shift;
   const arm=src>=edge-width&&src<=edge;
   let pixel=d>boundary?0:row[d];
   const r=(d-tip)/(width*.53);
   if(src<M&&y<bend+8&&(!cap||r*r+cap<1)){
    if((arm&&row[src]>>>24>127)||(d>boundary&&src<=edge))pixel=row[src]
   }
   p[base+d*dir]=pixel
  }
 }
 g.putImageData(frame,origin,541)
}
function storySleeve(g,index,model,body){
 const {id,kg}=model;
 if(!index||![5,6,7,9,10,13,14,16,17,18,20,30,33,35,38].includes(id))return;
 const [x,y,X,Y]=[null,[470,469,522,702],[239,508,182,756],[430,486,493,761],[236,650,91,821],[478,444,509,659]][index];
 const b=cut((kg-50)/31.25),u=cut((kg-81.25)/68.75),k=1+b*.09+u*.17;
 const length=Math.hypot(Y-y,X-x),roll=[9,10,13,17,38].includes(id);
 const cuff=roll?length*.47:0;
 const start=({9:599,10:538,13:595,17:597,38:608,18:771,16:769,20:774,30:771})[id]||798;
 const sw=140,sh=320,texture=sheet(sw,sh),ctx=texture.getContext('2d');
 const layer=body.getContext('2d').getImageData(0,455,400,365).data;
 for(let i=0;i<sh;i++){
  const row=Math.round(lerp(start,roll?461:540,i/sh));
  const pos=(row-455)*400*4;
  let left=0;while(left<340&&layer[pos+left*4+3]<230)left++;
  const width=Math.round((roll?54:63)+17*b+28*u);
  ctx.drawImage(body,left+5,row,width,2,0,i,sw,1)
 }
 const h=length-cuff,wide=id===6||id===30;
 const sleeve=new Path2D('M-40 0 Q-4 13 40 0 L43 30 Q50 33 47 43 C55 '+h*.32+' 64 '+h*.75+' 60 '+h+' C57 '+(h+79)+' -57 '+(h+79)+' -60 '+h+' C-64 '+h*.75+' -56 '+h*.32+' -47 43 Q-52 33 -42 30 Z');
 g.save();g.translate(x,y);g.rotate(Math.atan2(x-X,Y-y));g.translate(0,cuff);g.scale(k*(wide?1.14:1.07),1);
 g.shadowColor='rgba(53,25,12,.32)';g.shadowBlur=9;g.shadowOffsetY=5;
 g.fillStyle='#7b6050';g.fill(sleeve);g.shadowColor='transparent';
 g.clip(sleeve);g.drawImage(texture,-65,0,130,h+64);
 const grad=g.createLinearGradient(-65,0,65,0);
 grad.addColorStop(0,'rgba(53,17,11,.30)');grad.addColorStop(.57,'rgba(255,237,210,.08)');grad.addColorStop(1,'rgba(52,29,21,.15)');
 g.fillStyle=grad;g.fillRect(-65,0,130,h+70);
 g.strokeStyle='rgba(57,28,19,.24)';g.lineWidth=2;
 g.stroke(new Path2D('M-45 30 Q0 42 45 30 M-44 3 Q0 16 44 3'));
 g.restore();texture.width=texture.height=1
}
// Hand ink and the hair/neck silhouette in the blue costume sheets.
// The sleeves and neckline come from the outfit stored in this scene.
function storyLayers(g,img,index,offset,body,model){
 const kg=model.kg;
 const f=cut((kg-50)/31.25),u=cut((kg-81.25)/68.75);
 storyBase(g,index,model,body);
 g.save();g.translate(offset,0);
 const arms=[
 '',
 'M408 235 L602 232 L602 447 L495 441 C496 494 555 596 571 649 Q584 708 550 743 Q520 771 481 709 C471 686 473 645 468 595 Q455 490 432 439 Q407 413 408 350 Z',
 'M231 412 Q253 387 300 345 Q319 338 309 358 L271 399 Q307 377 313 411 Q326 440 305 464 Q295 467 294 444 L289 449 Q283 495 266 506 C249 562 246 701 218 765 Q207 817 178 806 Q126 788 137 721 C155 645 208 542 220 483 Z',
 'M319 297 L431 312 L431 422 Q440 480 459 519 Q506 627 529 669 C558 730 547 768 527 796 Q502 824 477 790 Q446 773 432 651 Q423 570 401 513 L355 430 L315 396 Z',
 'M41 798 C104 733 180 705 246 610 Q259 563 296 529 Q319 507 307 552 L381 523 Q408 515 395 533 L362 552 Q416 519 418 537 Q420 550 385 560 Q430 546 413 570 L380 590 Q422 574 409 600 C382 627 341 648 289 665 Q124 851 79 874 Q39 880 37 773 Z',
 'M408 221 L592 217 L592 442 L491 433 C513 499 552 562 561 609 Q576 695 520 710 C459 718 450 566 439 466 L412 390 Z'
 ];
 // Keep the painted strands over the shoulder. At the neckline, only
 // the ends of the hair should overlap the game's current collar.
 const cx=[312,298,309,302,307,297][index];
 const mask=sheet(img.width,497),ctx=mask.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(img,0,0);
 const edge=ctx.getImageData(0,352,img.width,145),p=edge.data;
 for(let y=352,k=0;y<497;y++)for(let x=0;x<img.width;x++,k+=4){
  if(!p[k+3])continue;
  const dist=Math.abs(x-cx);
  const base=[417,414,413,430,434,431][index];
  const ends=base+49-(x<cx?13:0);
  // Alpha follows the fine dark strokes of the hair below the ears.
  const fade=S(364+u*5,base+2,y);
  const hair=S(48,87,dist)*(1-S(131,205,p[k+1]));
  const length=ends-48*S(131,173,dist);
  const edgeAlpha=hair*(1-S(length-18,length+8,y));
  p[k+3]*=lerp(1,edgeAlpha,fade)
 }
 ctx.putImageData(edge,0,352);
 g.drawImage(mask,0,0);
 if(arms[index]){
  const front=sheet(img.width,img.height),armCtx=front.getContext('2d',{willReadFrequently:true});
  armCtx.clip(new Path2D(arms[index]));armCtx.drawImage(img,0,0);
  const arm=armCtx.getImageData(0,382,img.width,img.height-382),q=arm.data;
  for(let y=382,k=0;y<img.height;y++)for(let x=0;x<img.width;x++,k+=4){
   if(!q[k+3])continue;
   // The hand and the lace beneath it have different hue and luminance.
   const warm=S(17,35,q[k]-q[k+2])*S(6,16,q[k]-q[k+1]);
   const lit=S(137,184,q[k])*S(101,138,q[k+1]);
   const reveal=index===4?1:S(396,434,y);
   q[k+3]*=1-reveal*(1-warm*lit)
  }
  armCtx.putImageData(arm,0,382);
  g.save();g.shadowColor='rgba(65,33,28,.23)';g.shadowBlur=5;g.shadowOffsetY=3;
  g.drawImage(front,0,0);g.restore()
 }
 storySleeve(g,index,model,body);
 g.restore()
}
function graphics(c,idx){
 const gl=c.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true,powerPreference:'low-power'});
 if(!gl)return fallback(c,idx);
 const p=gl.createProgram();
 function shader(type,src){const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);gl.attachShader(p,sh)}
 shader(gl.VERTEX_SHADER,'attribute vec4 vertex;varying vec2 uv;void main(){uv=vertex.zw;gl_Position=vec4(vertex.x/540.-1.,1.-vertex.y/456.,0.,1.);}');
 shader(gl.FRAGMENT_SHADER,'precision highp float;uniform sampler2D painting;varying vec2 uv;void main(){gl_FragColor=texture2D(painting,uv);}');
 gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Mirror shader unsupported');
 gl.useProgram(p);
 const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
 for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
 for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 const points=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,points);
 const attr=gl.getAttribLocation(p,'vertex');gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,4,gl.FLOAT,false,0,0);
 const cells=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,cells);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
 gl.clearColor(0,0,0,0);
 // The game mirror handles context loss locally, without reloading a save.
 return {upload(base,w,h){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(base.buffer,0,w*h*4))},
 draw(pos,data,w,h){
   const y=116,n=335;
   gl.texSubImage2D(gl.TEXTURE_2D,0,0,y,w,n,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(data.buffer,y*w*4,w*n*4));
   gl.bufferData(gl.ARRAY_BUFFER,pos,gl.DYNAMIC_DRAW);gl.clear(gl.COLOR_BUFFER_BIT);gl.drawElements(gl.TRIANGLES,idx.length,gl.UNSIGNED_SHORT,0);
 }};
}
// Typed-array scan conversion is used on devices with WebGL switched off.
function fallback(c,indices){
 const ctx=c.getContext('2d');
 const size=W,height=H,layer=ctx.createImageData(W,H),dst=new Uint32Array(layer.data.buffer);
 return {software:true,upload(){},draw(P,buf,sw,sh,mode){
   const slice=H;
   dst.fill(0,0,size*slice);
   for(let z=0;z<indices.length;z+=3){
     let a=4*indices[z],b=4*indices[z+1],d=4*indices[z+2];
     if(P[a+1]>P[b+1])[a,b]=[b,a];if(P[b+1]>P[d+1])[b,d]=[d,b];if(P[a+1]>P[b+1])[a,b]=[b,a];
     if(P[a+1]*height/H>slice)continue;
     const x=P[a]*size/W,y=P[a+1]*height/H,ax=P[b]*size/W-x,ay=P[b+1]*height/H-y,bx=P[d]*size/W-x,by=P[d+1]*height/H-y,det=ax*by-ay*bx;
     if(!det)continue;
     const u=P[a+2]*sw-.5,v=P[a+3]*sh-.5,au=P[b+2]*sw-.5-u,av=P[b+3]*sh-.5-v,bu=P[d+2]*sw-.5-u,bv=P[d+3]*sh-.5-v;
     const du=(au*by-bu*ay)/det,dv=(av*by-bv*ay)/det,eu=(bu*ax-au*bx)/det,ev=(bv*ax-av*bx)/det;
     for(let j=Math.max(0,Math.ceil(y-.5)),l=Math.min(slice,Math.ceil(y+by-.5));j<l;j++){
       const f=j+.5-y,p=x+bx*f/by,q=x+(f<ay?ax*f/ay:ax+(bx-ax)*(f-ay)/(by-ay));
       const i=Math.max(0,Math.ceil(Math.min(p,q)-.5)),end=Math.min(size,Math.ceil(Math.max(p,q)-.5));
       let uu=u+du*(i+.5-x)+eu*f,vv=v+dv*(i+.5-x)+ev*f;
       for(let k=j*size+i,bound=j*size+end;k<bound;k++,uu+=du,vv+=dv){
         const rgba=tex(buf,uu,vv),alpha=rgba>>>24;
         if(alpha===255||alpha===0)dst[k]=rgba;
         else{const f=255/alpha;dst[k]=(alpha<<24)|(((rgba>>>16&255)*f)<<16)|(((rgba>>>8&255)*f)<<8)|((rgba&255)*f|0)}
       }
     }
   }
   ctx.putImageData(layer,0,0,0,0,size,slice);
 }}
}

;

 // A single scheduler for all speaking roles. A new painting is installed at
 // the blink, with the eyes moving towards the next registration before the
 // cut and easing onto the new rest pose afterwards. Never dissolve two faces.
 function actorSurface(r,host,hero){
  let cv,paint,art,mesh,live,job=0,last=0,pending=null,arrival=null;
  let running=false,elapsed=0,poseAt=0,released=false,previousPose=null;
  const motions=new Map();
  const breeze=r.lobby821&&!r.night905&&!r.reduced?breeze823():null;
  const silk=breeze&&typeof document.createElementNS==='function'?silk823(r.canvasStyle):null;
  function install(cpu=false){
   const prior=cv;
   cv=sheet();cv.setAttribute('role','img');
   if(r.canvasStyle)cv.style.cssText=r.canvasStyle;
   if(!hero)cv.className='vnRoomActor';
   try{paint=cpu?fallback(cv,mesh.indices):graphics(cv,mesh.indices)}
   catch(err){if(cpu)throw err;return install(true)}
   if(r.night905&&paint.software)r.reduced=true;
   if(!paint.software)cv.addEventListener('webglcontextlost',ev=>{
    ev.preventDefault();
    if(ev.target!==cv||released||!art)return;
    stop();install(true);paint.upload(art.raw,W,H);
    cv.setAttribute('aria-label',art.label);last=0;wake()
   },{once:true});
   if(prior?.parentNode===host)prior.replaceWith(cv)
  }
  function swap(next){
   const {drawing,rig,frame}=next;
   art=drawing;live=frame;mesh=rig;poseAt=elapsed;
   if(!paint)install();
   paint.upload(art.raw,W,H);
   cv.setAttribute('aria-label',art.label);
   if(hero)host.parentNode.dataset.pose=names[art.index];
   if(!motions.has(art.id))motions.set(art.id,ncActing.create(art.id))
  }
  function valid(){
   return running&&!released&&(r.lobby821||r.night905||vnSession===r)&&host.isConnected&&r.actor===art?.id
  }
  function stop(){cancelAnimationFrame(job);job=0;last=0}
  function wake(){
   if(!valid()||r.log||document.hidden||job)return;
   draw(performance.now())
  }
  function draw(now){
   job=0;
   if(!valid()||r.log||document.hidden){last=0;return}
   if(!r.reduced)job=requestAnimationFrame(draw);
   if(last&&now-last<(r.lobby821||r.night905?(paint.software?76:39):(paint.software?37:22))&&!r.reduced)return;
   const dt=last?Math.min(.09,(now-last)*.001):0;
   last=now;elapsed+=dt;
   if(pending&&elapsed>=pending.cutAt){
    const item=pending;pending=null;swap(item);
    arrival={start:elapsed,x:-item.dx,y:-item.dy,angle:-item.angle}
   }
   const m=motions.get(art.id).step(dt,r);
   if(r.lobby821&&!r.reduced){
    if(art.index===0){
     // Keep the gaze near the player, with natural blinks and smaller shifts of balance.
     m.breath*=.84;m.shift*=.32;m.roll*=.37;m.yaw*=.42;m.focus*=.56;m.lag*=.38
    }else if(art.index===1){
     const age=elapsed-poseAt;
     const wave=S(0,.3,age)*(1-S(1,1.65,age));
     m.arm=wave*(.12+.65*Math.sin(8.6*age))
    }
   }
   if(pending){
    const u=S(pending.cutAt-.11,pending.cutAt,elapsed);
    m.joinX=pending.dx*u;m.joinY=pending.dy*u;m.align=pending.angle*u;
    m.blink=Math.max(m.blink,u);m.voice*=1-u
   }else if(arrival){
    const t=elapsed-arrival.start,u=1-S(.0,.235,t);
    m.joinX=arrival.x*u;m.joinY=arrival.y*u;m.align=arrival.angle*u;
    m.blink=Math.max(m.blink,1-S(.018,.133,t));
    if(t>=.235)arrival=null
   }
   // During the pause at the bottom of a breath, an unchanged frame needs
   // neither a mesh upload nor a full CPU scan conversion.
   if(breeze)m.wind=breeze.step(dt,m.lag);
   const same=!breeze&&previousPose&&previousPose.source===art&&previousPose.surface===cv&&cv.parentNode===host&&
    !m.align&&!previousPose.sample.align&&!pending&&!arrival&&
    !previousPose.sample.joinX&&!previousPose.sample.joinY;
   if(same){
    const q=previousPose.sample;
    if(q.shift===m.shift&&q.breath===m.breath&&q.roll===m.roll&&q.yaw===m.yaw&&
     q.focus===m.focus&&q.blink===m.blink&&q.voice===m.voice&&q.wide===m.wide&&q.round===m.round&&
     q.arm===m.arm&&q.nod===m.nod&&Math.abs(m.lag-q.lag)<.0006)return
   }
   previousPose={sample:m,source:art,surface:cv};
   face(art,live,m.blink,m.focus,m.voice,m.wide,m.round);
   paint.draw(mesh.pose(m),live,W,H,1);
   if(cv.parentNode!==host)host.replaceChildren(cv);
   if(silk)silk.draw(mesh,m.wind,host);
   if(hero)host.parentNode.classList.add('ready')
  }
  function offer(drawing,label){
   drawing.id=drawing.legacy||drawing.room||'me';drawing.label=label;
   const item={drawing,rig:bind(drawing,!!breeze),frame:drawing.raw.slice()};
   if(!r.reduced&&running&&art?.id===drawing.id&&!r.log&&!document.hidden&&cv?.isConnected){
    const clamp=(v,max)=>Math.min(max,Math.max(-max,v*.5));
    item.dx=clamp(drawing.pivot-art.pivot,10);
    item.dy=clamp((drawing.ey[0]+drawing.ey[1]-art.ey[0]-art.ey[1])*.5,14);
    item.angle=clamp(Math.atan(drawing.slope)-Math.atan(art.slope),.045);
    item.cutAt=elapsed+.10;
    pending=item;arrival=null;return
   }
   stop();pending=arrival=null;swap(item);running=true;wake()
  }
  function pause(){
   running=false;stop();pending=arrival=null
  }
  function resume(){
   if(art&&!running){running=true;wake()}
  }
  function visibility(){if(document.hidden)stop();else wake()}
  document.addEventListener('visibilitychange',visibility);
  return {offer,pause,resume,wake,
   cancel(){pending=null},
   showing(name){return art?.name===name},
   release(){
    released=true;pause();document.removeEventListener('visibilitychange',visibility);
    if(cv){
     cv.remove();cv.width=cv.height=1;
     if((r.lobby821||r.night905)&&paint&&!paint.software)cv.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext()
    }
    silk?.remove();art=live=mesh=paint=cv=previousPose=null;motions.clear()
   }}
 }
 function activate(r,stage){
  const ids=stage.dataset.ids.split(',').map(Number),kg=+stage.dataset.kg;
  const id=ids.find(i=>cat(i)==='外套')??ids.find(i=>cat(i)==='套装')??ids.find(i=>cat(i)==='上衣')??39;
  const model={kg,id},figure=r.lobby821?stage.firstElementChild:stage.querySelector('.wcFigure');
  const active=()=>(r.lobby821||vnSession===r)&&stage.isConnected;
  const plate=r.natural83||id===39||id===40?Promise.resolve(null):wardrobeMirror.sync.dialogueCloth(ids,kg,active).then(src=>{
   if(!src||!active())return;
   const result=storyTorso(src,kg,id);src.width=src.height=1;return result
  });
  plate.catch(()=>{});
  const offset=id===39?0:6;
  const fit=1-.055*S(52,98,kg)-.075*S(98,150,kg);
  stage.style.setProperty('--actor-fit',fit.toFixed(4));
  const player=actorSurface(r,figure,true);
  let serial=0,usedFallback=false,previous=false,wanted='';
  const current=()=>active()&&r.actor==='me';
  function pause(){
   serial++;wanted='';player.pause();
   if(usedFallback&&!r.lobby821){stage.dataset.paused='1';wardrobeMirror.sync()}
  }
  async function play(name){
   if(usedFallback){stage.dataset.paused=r.reduced?'1':'0';wardrobeMirror.sync();return}
   if(name===wanted)return;
   wanted=name;
   const index=Math.max(0,names.indexOf(name)),request=++serial;
   player.cancel();
   if(player.showing(name)){player.resume();return}
   try{
    // This upper-body crop has already been sized by the wardrobe.
    // Use a neutral secondary fit so the dialogue rig never widens it twice.
    if(r.natural83&&index===0){
     const [face,costume]=await Promise.all([get(0),r.layers84?
       wardrobeMirror.sync.naturalBust84(ids,()=>request===serial&&current()):get('natural/'+id)]);
     if(request!==serial||!current())return;
     const art=makeup({kg:50,natural83:costume},0,face,null);art.name=name;
     // Coordinate conversion follows the .755 natural camera in makeup().
     if(r.lobby821&&cat(id)==='外套')art.homeArm85=[98,482,30,766,137,650,182,568,2,.22];
     if(r.lobby821&&cat(id)==='上衣')art.homeArm85=[122,482,68,771,147,636,205,568,2,.22];
     if(r.layers84)costume.width=costume.height=1;
     player.offer(art,stage.dataset.name+'，自然姿势，'+clothes[id]+'，'+description[index]);
     return
    }
    if(r.lobby821&&r.night905&&id===40&&index===0){
     const pending=()=>request===serial&&current();
     const previous=r.canvasStyle;
     let src;
     try{
      src=await wardrobeMirror.sync.bloomBust(kg,ids,pending);
      if(!pending())return;
      if(!src)throw Error('Portrait unavailable');
      const art=makeup({kg:50,register:[470,459,155,525,163,486,218,27,0]},0,src,null);
      const mass=cut((kg-45.2)/104.8);
      art.bloom=[323-79*mass,346,255-110*mass,577,341-20*mass,441,376,405,2,.22];
      art.name=name;
      stage.classList.add('bloomLead');
      r.canvasStyle='display:block;position:absolute;top:2.7%;left:50%;height:129%;width:auto;max-width:none;max-height:none;transform:translateX(-50%);pointer-events:none';
      player.offer(art,stage.dataset.name+'，'+clothes[id]+'，'+description[index]);
      return
     }catch{
      if(!pending())return;
      r.canvasStyle=previous;
      stage.classList.remove('bloomLead');
      figure.firstElementChild?.classList.remove('bloomWait')
     }finally{if(src)src.width=src.height=1}
    }
    const [image,rest]=await Promise.all([get(index+offset),plate]);
    if(request!==serial||!current())return;
    const art=makeup(model,index,image,rest);art.name=name;
    player.offer(art,stage.dataset.name+'，'+clothes[id]+'，'+description[index]);
    if(!previous&&allowLookahead()){
     previous=true;
     for(let i=r.at+1;i<r.lines.length;i++){
      const [who,line]=r.lines[i];if(who!=='me')continue;
      const k=names.indexOf(storyGesture(r.e,i,who,line));
      if(k>=0&&index!==k){get(offset+k).catch(()=>{});break}
     }
    }
   }catch{
    if(request!==serial||!current())return;
    if(r.lobby821){
     if(r.natural83){
      const waiting=figure.querySelector('img');
      if(r.layers84&&waiting){
       waiting.style.visibility='visible';
       wanted='';
       if(!r.retried84){
        r.retried84=true;
        setTimeout(()=>{if(request===serial&&current())play(name)},1400)
       }
      }
      return
     }
     if(figure.querySelector('img')){
      // On a device without canvas, a decoded sprite can still be switched by tapping.
      get(index+offset).then(img=>{
       if(current()&&request===serial&&figure.firstElementChild?.tagName==='IMG')figure.firstElementChild.src=img.src
      }).catch(()=>{if(current()&&request===serial)wanted=''})
     }else wanted='';
     return
    }
    usedFallback=true;player.release();
    stage.classList.remove('vnPainted');stage.dataset.paused=r.reduced?'1':'0';
    figure.replaceChildren();wardrobeMirror.sync()
   }
  }
  stage.classList.add('vnPainted');
  return {play,pause,wake:player.wake,release(){pause();player.release()}}
 }
// Roommates share the visual novel's camera and mesh renderer. Their
// portraits are independent of the wardrobe and of the heroine's weight.
const roomNames={
 ke:['微笑倾听','雀跃','吓了一跳','挠头道歉','有个主意','认真保证'],
 mian:['静静听着','推眼镜','笑出声','有点迟疑','举起相机','认真解释'],
 ruo:['从容微笑','看表打趣','伸手去接','握拳打气','抱臂正色','竖起拇指']
};
const roomMarks={"ke":[[257,214,337,197,318,282,38,3,21,8,291],[230,208,312,193,287,284,40,1,20,7,260,303,417],[262,209,345,205,314,299,20,2,22,11,293,470,385],[254,234,337,214,319,300,36,1,20,7,292,164,320],[235,206,314,192,291,281,36,1,20,7,273,177,362],[251,223,331,205,313,294,30,0,21,9,289,319,532]],"mian":[[284,179,352,164,335,239,29,3,18,7,301],[276,189,346,175,321,248,29,3,18,7,291,423,223],[288,181,363,165,331,244,30,4,18,0,297,384,275],[286,210,360,194,334,274,25,0,18,6,300,312,462],[266,184,341,168,316,248,35,1,18,8,290,336,486],[253,188,327,177,300,259,28,0,18,8,291]],"ruo":[[287,216,357,210,330,283,33,3,18,7,306],[257,232,329,221,304,295,32,1,18,6,281,333,522],[280,234,355,228,326,316,24,2,20,10,298,248,575],[304,214,375,200,355,282,33,1,18,6,332,193,336],[229,236,301,233,269,306,26,0,18,7,264],[284,223,354,201,339,280,32,3,18,8,316,322,508]]};
function roomArt(key,i,img){
 const [x1,y1,x2,y2,mx,my,lips,kind,half,curve,cx,hx,hy]=roomMarks[key][i];
 // Register each drawing on its own eyes and mouth instead of using
 // a common intersection of the three head silhouettes.
 const a=makeup({kg:50,register:[cx,x1,y1,x2,y2,mx,my,lips,kind]},i,img,null);
 a.room=key;a.half=half;a.curve=curve;
 if(hx){a.hx=hx+M-cx;a.hy=hy}
 return a
}
function allowLookahead(){
 const c=navigator.connection;
 return !c?.saveData&&!['slow-2g','2g','3g'].includes(c?.effectiveType)
}
function preloadRoom(r){
 if(!allowLookahead())return;
 if(!r.lines||r.e.chat||typeof Image==='undefined')return;
 const queue=new Set();
 for(let j=r.at+1;j<r.lines.length&&queue.size<1;j++){
  const [who,line]=r.lines[j],k=vnCast(who);
  if(!Object.hasOwn(roomNames,k))continue;
  const i=roomGesture({e:r.e,at:j,text:line,lines:r.lines},k,who);
  queue.add(k+i)
 }
 for(const name of queue)get(name).catch(()=>{})
}
 // Register single-portrait characters on the same 80px eye baseline as the cast.
 function guestArt(key,img){
  const [w,h,x1,y1,x2,y2,mx,my,eye]=vnMarks[key];
  const k=80/(x2-x1),fix=v=>Math.round(v*k);
  const canvas=sheet(fix(w),Math.min(H,fix(h))),c=canvas.getContext('2d');
  c.imageSmoothingQuality='high';c.drawImage(img,0,0,fix(w),fix(h));
  const register=[fix(w*.5),fix(x1),fix(y1),fix(x1)+80,fix(y2),fix(mx),fix(my),fix(eye*.78),0];
  const a=makeup({kg:50,register},0,canvas,null);
  canvas.width=canvas.height=1;a.legacy=key;a.factor=k;
  return a
 }
 function roomPlayer(r,host){
  const player=actorSurface(r,host,false);
  let ticket=0,wanted='';
  function pause(){ticket++;wanted='';player.pause()}
  async function play(key,i,fail){
   const name=i<0?'guest/'+key:key+i;
   if(wanted===name)return;
   wanted=name;player.cancel();
   const request=++ticket,valid=()=>ticket===request&&(r.night905||r===vnSession)&&r.actor===key&&host.isConnected;
   if(player.showing(name)){player.resume();return}
   try{
    const pic=await get(name);if(!valid())return;
    const art=i<0?guestArt(key,pic):roomArt(key,i,pic);art.name=name;
    player.offer(art,vnName(key)+(i<0?'':'，'+roomNames[key][i]))
   }catch(err){if(valid()){pause();fail()}}
  }
  return {play,pause,wake:player.wake,release(){pause();player.release()}}
 }
return {activate,roomPlayer,preloadRoom,air:{breeze:breeze823,silk:silk823}}
})();
/* Story direction, separate from game state. Numbers index each actor's
   six paintings, not one shared mood list. Entries are line numbers
   (including narration), with dialogue that changes length handled below.
   ke   listen / delighted / startled / sheepish / idea / sincere
   mian listen / glasses / laugh / uneasy / camera / firm
   ruo  listen / time / reach / rally / serious / encourage */
const roomBeats={
 firstTable:{ke:{1:2,2:3,3:3,9:1,10:4},mian:{4:1,15:2,16:3},ruo:{5:1,6:0,13:2}},
 guideCourses:{ke:{0:1,5:4},mian:{2:1,6:5},ruo:{4:1}},
 guideDaily:{ke:{5:4},mian:{3:1},ruo:{1:1,4:5}},
 vnA01:{ke:{1:4,5:1},mian:{6:1}},
 vnA04:{ke:{0:2,2:1,5:1},mian:{1:1,3:2,6:0}},
 vnA10:{ke:{3:3},mian:{0:4,4:3}},
 vnA15:{ke:{0:0,3:0,4:2},mian:{6:5}},
 vnA16:{ke:{1:0}},vnA18:{ke:{0:0,5:4}},
 vnA19:{ke:{2:0,5:5},mian:{0:3,4:5}},vnA20:{ke:{4:5}},
 vnA22:{ke:{1:2,3:5,5:4}},vnAEnd:{ke:{3:5}},
 vnC01:{ruo:{0:5,2:1}},vnC02:{ruo:{0:4,2:1}},vnC03:{ruo:{5:1}},
 vnC04:{ruo:{4:4}},vnC06:{ruo:{3:0,4:1}},vnC07:{ruo:{5:0}},
 vnC08:{ruo:{2:3}},vnC09:{ruo:{3:5}},vnC10:{ruo:{1:3,4:5}},
 vnC11:{ruo:{0:0,2:0,4:4}},vnCEnd:{ruo:{0:0,4:5}},
 vnD01:{mian:{4:3}},vnD02:{mian:{3:5}},vnD03:{mian:{3:1}},
 vnD04:{mian:{2:0,5:1}},vnD08:{mian:{1:0,3:3,5:4}},
 vnD09:{mian:{3:3}},vnD10:{mian:{4:1,5:4}},vnD11:{mian:{1:0}},
 vnDEnd:{mian:{1:0,3:1}},
 legacy_firstTable:{ke:{0:4,4:1},mian:{5:2,6:3},ruo:{1:2}},
 legacy_oldFinish:{ruo:{1:5,3:1,6:4}},
 legacy_channelStart:{ke:{1:4,5:0},mian:{3:4}},
 unusedShot:{ke:{0:4},mian:{1:4,4:0,6:5}},
 laneEight:{ruo:{1:0,3:4,5:1}},firstDeal:{ke:{1:2,7:5},mian:{4:5}},
 fridayChoice:{ke:{2:1,6:0},ruo:{3:5},mian:{5:1}},
 fourVoices:{ke:{1:4},mian:{2:3,4:5,6:3}},
 newShoes:{ke:{0:1},ruo:{1:0,4:1,6:5}},thirdShare:{mian:{1:0,3:1,6:5},ke:{2:3}},
 liveOffer:{ke:{1:0,6:3}},friedRice:{ke:{5:0,7:5}},thirdNotice:{mian:{4:3}},
 juneNotebook:{ke:{2:4,5:0},mian:{4:0},ruo:{3:1}},
 juneOffice:{mian:{0:4,3:0,5:1}},juneRehearsal:{ke:{1:0,3:1,6:5}},
 juneLive:{ke:{3:3}},juneTrack:{ruo:{2:2,4:5,6:1}},juneExam:{mian:{5:5}},
 julyLane:{ruo:{1:0,3:4,5:4,6:3}},julyKeKitchen:{ke:{0:0,3:1,5:5,7:3}},
 julyTicket:{mian:{2:1,4:0,6:4}},augBus:{mian:{2:1,4:0,5:3}},
 augThirtyOne:{ke:{0:4,3:1},ruo:{2:1},mian:{4:0,5:4,7:0,8:1}}
};
function roomScene(r){return r.e?.oldOnly?'legacy_'+r.e.id:r.e?.id}
// A short reaction shot can be silent. Use the script to reconstruct
// the shot on a resumed line or a skip, including after the player replies.
function roomFocus(r){
 const id=roomScene(r);
 for(let i=r.at;i>=0;i--){
  const [who,text]=r.lines?.[i]||['',i===r.at?r.text:''];
  if(who==='ke'||who==='ruo'||who==='mian')return who;
  if(who&&(typeof vnCast==='function'?vnCast(who):true))break;
  if(id==='firstTable'){
   if(/第一次听见雨眠笑|雨眠举起手机/.test(text))return 'mian';
   if(/可可低头看了看/.test(text))return 'ke'
  }
  if(id==='legacy_firstTable'&&i===5)return 'mian';
  if(id==='channelStart'&&i===0)return 'ke';
  if(id==='channelStart'&&/改成了「第一期」/.test(text))return 'mian';
  if(id==='oldFinish'&&(i<2||/若曦把旧鞋/.test(text)))return 'ruo';
  if(id==='vnA04'&&i===2||id==='vnA15'&&i===3)return 'ke';
  if(id==='vnC06'&&i===3||id==='vnCEnd'&&i===0||id==='vnC11'&&/若曦看看表/.test(text))return 'ruo';
  if(id==='augThirtyOne'&&(i===4||i===7))return 'mian'
 }
 return null
}
function roomGesture(r,key,who){
 const id=roomScene(r),beats=roomBeats[id]?.[key];
 // Retain the previous expression through a neutral stage direction.
 for(let i=r.at;i>=0;i--){
  const speaker=i===r.at?who:r.lines?.[i]?.[0];
  const line=String((i===r.at?r.text:null)??r.lines?.[i]?.[1]??'');
  if(beats?.[i]!=null)return beats[i];
  if(id==='firstTable'&&i>=17){
   if(key==='ke'){
    if(/饼干还要|笑得东倒西歪|第一笔共同财产/.test(line))return 1;
    if(/等等，我也|可可低头/.test(line))return 2;
    if(/等四个人都说可以|原图留给自己/.test(line))return 5;
    if(/加个?微信/.test(line))return 4
   }
   if(key==='mian'){
    if(/能听我指挥|右边多留|雨眠举起手机/.test(line))return 4;
    if(/当聊天背景/.test(line))return 1
   }
   if(key==='ruo'){
    if(/编辑问|现在又在笑/.test(line))return 1;
    if(/别甩/.test(line))return 0
   }
  }
  // Optional memories, trial offers and replies move the cue indices.
  if(id==='oldFinish'&&key==='ruo'){
   if(/第四圈|脚踝扭了|来上大学之前|墙上空着|见了教练|万一明天|若曦把旧鞋/.test(line))return 4;
   if(/最后一百米|挑了挑眉/.test(line))return 1;
   if(/我自己停的|别让它成为|多久都要等|我自己来签|剩下那圈|这一段也要留/.test(line))return 3;
   if(/明天跑完|明天也来|白线轻轻|她终于把手松开/.test(line))return 5;
   if(/脚没事|一双是旧钉鞋/.test(line))return 0
  }
  if(id==='common14'&&key==='mian'){
   if(/唐可可的拖鞋/.test(line))return 2;
   if(/四年的纪录片|明天带上相机|看着光|替我拍最后/.test(line))return 4;
   if(/假如这里|最想做什么/.test(line))return 5;
   if(/别动|我猜的|我发现|别人喊你|走西门|你的相册|听出来了|我挺喜欢/.test(line))return 1;
   if(/耳机分你|你说过|窗边录的|接力试训|毕业那天/.test(line))return 0
  }
  if(id==='channelStart'){
   if(key==='ke'){
    if(/不许笑我/.test(line))return 3;
    if(/炸第二锅|负责介绍/.test(line))return 4;
    if(/拍第一期|馄饨掉回/.test(line))return 1;
    if(/签这么靠边/.test(line))return 2;
    if(/最近忙|改天再约/.test(line))return 5
   }
   if(key==='mian'){
    if(/十五秒就好|替你收音/.test(line))return 4;
    if(/然后第二天|改成了「第一期」/.test(line))return 1;
    if(/自己选/.test(line))return 0
   }
   if(key==='ruo'){
    if(/别跑过来|差五分/.test(line))return 1;
    if(/接力组集合|看前面/.test(line))return 3;
    if(/教练也听见|教练提过|有人等你/.test(line))return 5
   }
  }
  if(id==='vnC11'&&/若曦看看表/.test(line))return 1;
  if(speaker)break
 }
 return 0
}
function vnActor(r,who,speak,legacy=false){
 const key=vnCast(who)||roomFocus(r)||r.actor||'me',stage=$('vnCast');
 if(!stage)return;
 r.talk=speak&&!!vnCast(who);
 if(key!==r.actor){
  if(r.actor==='me')r.performance?.pause();else r.room?.pause();
  r.actor=key;stage.classList.toggle('vnSelf',key==='me');
  stage.classList.remove('vnEnter');
  if(!r.reduced){void stage.offsetWidth;stage.classList.add('vnEnter')}
  $('vnOther').replaceChildren()
 }
 if(key==='me'){
  r.performance??=portrait73.activate(r,$('vnHeroStage'));
  r.performance.play(storyGesture(r.e,r.at,who,r.text));return
 }
 const multi=!legacy&&['ke','mian','ruo'].includes(key);
 r.room??=portrait73.roomPlayer(r,$('vnOther'));
 r.room.play(key,multi?roomGesture(r,key,who):-1,()=>{
  if(multi)vnActor(r,key,!!r.talk,true);
  else vnActor(r,'me',false)
 })
}
function vnPlay(e,d,memory=null,chatReturn=false){
 if(e.check80||e.id==='springJobs813'){skillBadge79?.remove();skillBadge79=null}
 vnDispose();
 const replay=!!memory,lines=memory?.lines||e.lines?.(s,e.check80?null:vnRank(s)[0])||vnLegacy(e,s)||[['',e.body]];
 const resume=e.guide?s.vn.guide.at:!replay&&s.vn?.cursor?.id===e.id&&s.vn.cursor.at;
 const r=vnSession={e,d,state:s,lines:lines.slice(),at:resume?clamp(resume,0,lines.length-1):0,done:replay||!!e.guide,replay,chatReturn,
  auto:false,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,stage:vnBG(e)};
 dlg.className='vnDlg';dlg.innerHTML=`<section class="vnScreen scene${r.stage} ${e.chat?'vnWX':''}" style="--plate:url('art/vn/bg${r.stage}.webp')" aria-label="${esc(e.title)}">
 <div class="vnBG"></div>${e.chat?vnPhone(e):`<div id="vnCast" aria-hidden="true">${vnHero(memory||{ids:wornIds(s),kg:s.weight})}<div id="vnOther"></div></div>
 <div class="vnVeil"></div><div class="vnRibbon"><div><small>${vnSample?'试玩 · ':r.replay?'回看 · ':''}${esc(vnLabel(e))}　 <time>${md(e.date)}　${clock[storyHour(e)]}</time></small><strong>${esc(e.title)}</strong><span>${icon('pin',14)} ${esc(e.where)}</span></div>
 <nav>${chapterMusic802.eligible(e)?`<button type="button" id="vnMusic802" aria-label="播放音乐" aria-pressed="false" onclick="chapterMusic802.toggle()"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="musicOn" d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="musicOff" d="m16 10 5 5m0-5-5 5"/></svg></button>`:''}<button id="vnBacklog" onclick="vnLog()">回看</button><button id="vnAuto" onclick="vnAuto()">自动</button><button onclick="vnSkip()" id="vnSkip">快进</button><button onclick="vnClose()" aria-label="暂时退出">${icon('x',17)}</button></nav></div>
 <div id="vnPane"><div id="vnWords"><div class="vnWho"><b id="vnSpk"></b><i></i></div><p id="vnLine" aria-live="polite"></p>
 <div class="vnFoot"><span id="vnCount"></span><i></i><button onclick="vnNext()" id="vnNext">继续　▾</button></div></div><div id="vnAnswers" hidden></div></div>
 <div id="vnLog" hidden></div>`}</section>`;
 r.node=dlg.firstElementChild;showPanel904(!!e.chat);
 dlg.scrollTop=0;
 if(e.chat){
  const n=replay?r.lines.length:Math.min(r.lines.length,r.at+1);r.at=-1;
  for(let j=0;j<n;j++)vnMsg(r);
  if(!replay)vnChatTick(r);else{vnEnd(r);$('vnFeed').scrollTop=0}
 }else{
  r.node.addEventListener('click',ev=>{if(!ev.target.closest('button,#vnAnswers,#vnLog,.wcLoader'))vnNext()});
  preloadShot908(e);chapterMusic802.enter(r);
  vnLine();portrait73.preloadRoom(r)
 }
}
function vnSpeak(r,value){
 r.talk=value&&!!vnCast(r.lines[r.at]?.[0]);const stage=$('vnHeroStage');if(stage)stage.dataset.speaking=r.talk&&r.actor==='me'?'1':'0'
}
function vnLine(){
 const r=vnSession;if(!r||r.e.chat)return;
 clearTimeout(r.timer);clearTimeout(r.next);
 const [who,t]=r.lines[r.at];r.text=heroLine(s,t);
 if(r.e.guide&&s.vn.guide){s.vn.guide.at=r.at;put('auto',s)}
 $('vnSpk').textContent=vnName(who);
 $('vnWords').classList.toggle('narrate',!who);
 $('vnCount').textContent=String(r.at+1).padStart(2,'0')+' / '+r.lines.length;
 $('vnNext').textContent='继续　▾';
 $('vnLine').textContent='';$('vnLine').scrollTop=0;
 r.spoken=0;vnActor(r,who,true);
 if(snap908(r,photoCue908(r,t)))return;
 let idx=0;r.typing=true;vnSpeak(r,true);
 function step(){
  if(vnSession!==r||r.log)return;
  if(r.reduced||++idx>=r.text.length)return vnComplete(r);
  r.spoken=idx-1;$('vnLine').textContent=r.text.slice(0,idx);
  r.timer=setTimeout(step,'。？！…'.includes(r.text[idx-1])?135:27)
 }
 step()
}
function vnComplete(r){
 clearTimeout(r.timer);clearTimeout(r.next);
 r.typing=false;vnSpeak(r,false);
 $('vnLine').textContent=r.text;
 if(r.at===r.lines.length-1)$('vnNext').textContent=r.e.guide?'试试看　▾':r.done?'读完　▾':'选择　▾';
 if(r.auto&&!r.log)r.next=setTimeout(()=>{if(vnSession===r)vnNext()},Math.min(4000,1250+r.text.length*48))
}
function vnNext(){
 if(vnSession?.shot908)return skipShot908(vnSession);
 const r=vnSession;if(!r||r.log||r.choices||r.end)return;
 if(r.e.chat)return vnSkip();
 if(r.typing)return vnComplete(r);
 if(r.at+1>=r.lines.length)return r.done?vnEnd(r):vnChoose(r);
 r.at++;vnLine()
}
function vnAuto(){
 if(vnSession?.shot908)return skipShot908(vnSession);
 const r=vnSession;if(!r||r.log||r.choices||r.end)return;
 r.auto=!r.auto;$('vnAuto').setAttribute('aria-pressed',String(r.auto));
 $('vnAuto').textContent=r.auto?'暂停':'自动';if(!r.typing)vnComplete(r)
}
function vnLog(){
 if(vnSession?.shot908)return skipShot908(vnSession);
 const r=vnSession;if(!r||r.e.chat)return;
 const el=$('vnLog');
 if(r.log){r.log=false;el.hidden=true;if(!r.end&&!r.choices)vnComplete(r);r.room?.wake();r.performance?.wake();return}
 r.log=true;clearTimeout(r.timer);clearTimeout(r.next);vnSpeak(r,false);
 el.hidden=false;el.innerHTML=`<div><header><b>对白记录</b><button onclick="vnLog()">返回剧情　×</button></header>
 ${r.lines.slice(0,r.at+1).map(([who,t])=>`<p><b>${esc(vnName(who))}</b>${esc(heroLine(s,t))}</p>`).join('')}</div>`;
 el.scrollTop=el.scrollHeight
}
function vnSkip(){
 if(vnSession?.shot908)return skipShot908(vnSession);
 const r=vnSession;if(!r||r.log||r.end||r.choices)return;
 clearTimeout(r.timer);clearTimeout(r.next);
 if(r.e.chat){while(r.at<r.lines.length-1)vnMsg(r)}
 else{r.at=r.lines.length-1;const [who,line]=r.lines[r.at];r.text=heroLine(s,line);vnActor(r,who,false);vnComplete(r)}
 if(r.done)vnEnd(r);else vnChoose(r)
}
function vnPanel(r){
 clearTimeout(r.timer);clearTimeout(r.next);
 if(!r.e.chat){vnSpeak(r,false);$('vnWords').hidden=true;$('vnSkip').hidden=true;$('vnAuto').hidden=true}
 const el=$('vnAnswers');el.hidden=false;el.scrollTop=0;return el
}
const vnChoiceOrder803={
 3:[1,2,0,3],4:[3,0,2,1],5:[2,1,3,0],6:[2,0,1,3],7:[1,3,0,2],
 8:[2,0,3,1],9:[3,1,2,0],10:[0,2,1,3],11:[1,3,2,0],12:[2,0,1,3],13:[3,1,0,2]
};
function vnDisplayChoices(s,e){
 const list=visibleChoices(s,e),order=vnChoiceOrder803[e.num];
 return order&&s.vn?.dormGifts?list.sort((a,b)=>order.indexOf(a.i)-order.indexOf(b.i)):list
}
function vnChoose(r){
 if(vnSession!==r||r.state!==s||s.pending!==r.e.id)return;
 r.choices=true;
 const e=r.e,chat=e.chat,offers=e.num===15,el=vnPanel(r);
 el.innerHTML=`<div class="vnSelect"><div>${chat?'选择回复':offers?'选一份邀请，进入对应主线':e.num===14?'选择想体验的活动，稍后可预约':'我的选择'}</div>${vnDisplayChoices(s,e).map(({c,i},j)=>{
  const low=c[2]?.cash<0&&-c[2].cash>s.cash;
  return `<button onclick="vnSelect(${i})" ${low?'disabled':''}><i>${chat?'':offers?vnAxes[i]:String.fromCharCode(65+j)}</i><span>${offers?'<small>'+routes78[vnAxes[i]].name+' · '+vnTitles[vnAxes[i]]+(s.vn.trial===vnAxes[i]?' · 体验邀约':'')+'</small>':''}${esc(heroLine(s,c[0]))}${moveCost80(e,i)?'<small>每月房租 '+yuan(moveCost80(e,i))+' · '+(autoRent80(s,e,i,c)?'预留充足':'仅靠生活费有缺口')+'</small>':''}${low?'（余额不足）':c[2]?.cash<0?'　'+yuan(-c[2].cash):''}</span>${icon(chat?'send':'right',16)}</button>`
 }).join('')}</div>`
 if(chat)vnBottom()
}
function vnSelect(i){
 const r=vnSession;if(!r?.choices||r.done||r.state!==s||s.pending!==r.e.id)return;
 const e=r.e,c=e.choices[i],before=beforeAction79(s),old=s.qing;
 if(c[2]?.full>0&&isFull(s))return rejectFood827();
 const tail=e.answers?.(s,i)||[['',c[1]]];
 const text=resolve(s,i);r.done=true;r.choices=false;sfx908('choice');
 if(s.vn)delete s.vn.cursor;
 r.changes=changesSince(before,s);
 if(s.qing>old)r.changes.push({label:'许清妍',key:'qing',delta:s.qing-old,from:old,to:s.qing});
 r.pick908=i;r.summary=text;r.lines.push(['me',c[0]],...tail);draw();
 if(e.chat){
  $('vnAnswers').innerHTML=vnPending();vnMsg(r);vnChatTick(r)
 }else{
  $('vnWords').hidden=false;$('vnSkip').hidden=false;$('vnAuto').hidden=false;
  $('vnAnswers').hidden=true;r.at+=tail[0]?.[0]==='me'||!e.num?2:1;vnLine()
 }
}
function vnContinue(plan=false){
 const r=vnSession;if(!r?.end||r.state!==s)return;
 if(r.e.guide)return guideNext();
 if(r.replay)return vnClose();
 if(r.e.num===2&&wxWaiting(s))return wxTutorial();
 if(vnSample){if(r.e.num===3)return vnSampleExit();return vnSampleScene(r.e.num)}
 vnDispose();if(plan)gotoPage(8);else goDay()
}
function vnEnd(r){
 if(vnSession!==r||r.end)return;
 r.end=true;const el=vnPanel(r),v=s.vn;
 if(r.e.guide)return guideResult(r,el);
 if(r.e.check80&&!r.replay)return showVisit80(s.clinic80.reports.findIndex(p=>p.date===r.e.date),'live');
 let route=r.e.num===15&&v?.route?'<h3>进入主线 · '+esc(vnTitles[v.route])+'</h3>':'';
 el.innerHTML=`<div class="vnResult">${r.replay?'':storyPhoto908(r.e,r.pick908)}${r.replay?'':route+(r.e.chat||r.e.num?'<p>'+esc(r.summary||'')+'</p>':'<p>已记入手帐 · '+esc(r.e.title)+'</p>')+sceneChanges(r.changes)+(r.e.num===14?vnTryButton():'')}
 <div><button onclick="vnContinue()">${!r.replay&&r.e.num===2&&wxWaiting(s)?'和室友加微信':!r.replay&&r.e.num===1&&guidePhase(s)?'下一场 · 306':vnSample?(['','下一场 · 306','下一段 · 微信','结束试玩'][r.e.num]):r.replay?'返回记录':s.date===r.d?'按日程继续':'继续至 '+md(r.d)} ${icon('right',16)}</button>${r.replay||vnSample||guidePhase(s)||wxWaiting(s)?'':'<button onclick="vnContinue(true)">调整日程</button>'}</div></div>`
 if(r.e.chat)vnBottom()
}
function vnBottom(){const feed=$('vnFeed');feed.scrollTop=feed.scrollHeight}
function vnPending(){return '<button class="vnAll" onclick="vnSkip()">显示全部消息　⌄</button>'}
function vnPhone(e){
 return `<section class="phone ipGlass ip-thread isWx vnPhone">${phoneStatus().replace(/<time>[^<]+/, '<time>'+({breakfastNote:'07:40',common08:'06:00',common10:'22:48'}[e.id]||clock[storyHour(e)]))}
 <div class="ipBar"><button class="ipBack" onclick="vnClose()">${icon('left',21)}返回</button><h1>${esc(e.chat)}</h1><button onclick="vnClose()" aria-label="收起聊天">${icon('x',18)}</button></div>
 <div id="vnFeed" class="phChatLog"><small class="phDay">${md(e.date)}　${esc(e.title)}</small></div>
 <div id="vnAnswers">${vnPending()}</div><div class="vnBar"></div></section>`
}
function vnPhotoCell(t){
 return [/半价/,/角，|分界线|糖壳/,/黑板/,/听见名字/,/等到你了/,/预备/,/两杯水/,/厚蛋烧/,/09 号/,/掀锅盖/,/鲜虾馄饨/,/葱油拌面/,/照烧鸡肉/,/终点线/,/零食、相机/,/口袋是/].findIndex(re=>re.test(t))
}
function vnLight(el){
 const r=vnSession;if(!r)return;
 const overlay=document.createElement('button');overlay.className='vnZoom';overlay.setAttribute('aria-label','收起图片');
 const copy=el.cloneNode(true);copy.removeAttribute('onclick');overlay.append(copy);overlay.onclick=()=>overlay.remove();r.node.append(overlay)
}
function vnMsg(r){
 const [who,t]=r.lines[++r.at],text=heroLine(s,t);
 const cell=/^\[(照片|图片)\]/.test(t)?vnPhotoCell(text):-1;
 const photo=cell>=0?`<span class="vnSnap" role="img" style="background-position:${(cell%4)*100/3}% ${Math.floor(cell/4)*100/3}%" onclick="vnLight(this)"></span>`:'';
 const label=photo?text.replace(/^\[.*?\] */,''):text;
 const feed=$('vnFeed'),known=who==='me'||Object.hasOwn(people,who);
 const face=known?phFace(who):'<span class="phFace">'+esc(vnName(who).slice(0,1))+'</span>';
 feed.insertAdjacentHTML('beforeend',`<div class="phMsg ${who==='me'?'mine':''}">${face}<div>${who!=='me'&&r.e.contact==='306'?'<small>'+esc(vnName(who))+'</small>':''}<div>${photo}${esc(label)}</div></div></div>`);
 feed.scrollTop=feed.scrollHeight
}
function vnChatTick(r){
 if(vnSession!==r)return;
 if(r.at===r.lines.length-1)return r.done?vnEnd(r):vnChoose(r);
 if(r.reduced)return vnSkip();
 r.timer=setTimeout(()=>{
  if(vnSession!==r)return;
  const el=$('vnFeed'),top=el.scrollTop,hold=el.scrollHeight-top-el.clientHeight>60;
  vnMsg(r);if(hold)el.scrollTop=top;vnChatTick(r)
 },Math.min(1250,475+r.lines[r.at][1].length*20))
}

function vnSampleScene(i){
 const e=vnShared[i];
 s.pending=e.id;vnPlay(e,s.date)
}
function vnSampleExit(){
 const url=new URL(location.href);url.hash='';url.searchParams.delete('sample');
 location.replace(url.href)
}


;
function random(s){s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0;return s.seed/4294967296}
const pick=(s,a)=>a[Math.floor(random(s)*a.length)];
const sample=s=>Object.fromEntries(statKeys.map(k=>[k,precise(s[k])]));
function newMonth(s){
 s.month={start:sample(s),trend81:s.mean,goal:s.goal,ledger:[],count:{},posts:0,lives:0,models:0,days:0,missed:0,orders:0,views:0,meal:0,extra:0,attend:0,studio:!!s.equipment.studio};
}
function init(j=true,identity=null){
 const date=j?'2027-06-01':'2026-09-01';
 const bodyType=type979({identity});
 const initial=identity?starting979(bodyType,false):legacy979.kg;
 const weight=identity?starting979(bodyType,j):j?63.2:45.2;
 const s={v:4,saveRev978:1,...(identity?{identity:{name:heroName({identity}),birthday:heroBirthday({identity}),bodyType}}:{}),date,seed:319328,id:j?'june':'sep',cash:j?58128:0,weight,mean:weight,
 goal:'neutral',major:j?64:12,stress:j?35:12,trust:j?95:34,spark:j?67:45,bond:j?96:12,energy:80,fans:j?1037000:0,likes:j?20460000:0,
 flags:j?Object.fromEntries('met dating together channel signed modelJob newHome fair renew privatePic photoPair foursome warned bellStory ferry halfAlbum summerShoot'.split(' ').map(k=>[k,true])):{},
 loveStart:j?'2026-09-05':null,gear:0,equipment:j?{projector:true}:{},habit:{},logs:[],reports:[],weeks:[],ach:[],seen:{},pending:null,decisions:[],npc:[],discovery:[],annual:null,locked:[],weekStart:null,
 closet:starterClothes(weight,date),worn:[0],wardrobeVersion:2,
 stock:j?[2,5,9,2,3,11,6,7,12,4,9,5]:[2,1,1,5,0,0,0,0,0,0,0,0],
 history:j?[['2026-09-01',45.2],['2026-09-30',47],['2026-10-31',49.6],['2026-11-30',51.5],['2026-12-31',53.3],['2027-01-31',55.7],['2027-02-28',57.8],['2027-03-31',59.6],['2027-04-30',61.4],['2027-05-31',63.2]].map(([d,kg])=>[d,round(kg+initial-45.2)]):[[date,initial]],
 routine:null,plan:[],memo:'',noon:!j,offer:0,studioBills:0,streak:0,course:0,records:{},weekend:[],products:0};
 function set(o,a){Object.keys(o).slice(0,a.length).forEach((k,i)=>s[k]=a[i])}
 set(names,j?[84,76,54,39,11,100,99,88,100,94,87,65]:[96,81,85,78,72,45,38,42,18,92,35,55]);
 set(skills,j?[9,7,7,1,7,9,10,6,3,1]:[1,1,1,0,1,1,1,0,0,0]);

 defaults978(s);
 set(people,j?[100,98,93,36,100,42]:[0,25,15,12,51,65]);
 s.weekStart=sample(s);newMonth(s);if(j) money(s,2500,'六月生活费');else {s.job813={choice:'wait'};fatherAllowance813(s)}
 ensureLife(s);s.plan=suggest(s);return s;
}
function money(s,n,note){
 n=Math.round(n);if(!Number.isFinite(n))throw Error('金额异常');if(!n)return;s.cash+=n;
 s.month.ledger.push([s.date,n,note]);
}
function fx(s,o,note='剧情收支'){
 for(let [k,v] of Object.entries(o||{})){
 if(k==='flag'||k==='flags'){for(let flag of [].concat(v)){if(flag==='dating'&&!s.flags.dating)s.loveStart=s.date;s.flags[flag]=true;}continue}
 if(k==='cash'){if(v<0||jobHunt813(s))money(s,v,note);continue}
 if(k==='energy')continue
 if(isSlow(k)){accrueTrait(s,k,v);continue}
 if(typeof s[k]==='number'){
  s[k]=clamp(s[k]+v,0,k==='fans'?1e10:k in skills?10:100);
  if(k==='major'||k==='stress')s[k]=precise(s[k])
 }
 }
}
const isHoliday=d=>[2,7,8].includes(+d.slice(5,7))||d.slice(5)==='01-31'||dow(d)%6===0;
const homeLabel=s=>s.flags.newHome?'云溪花园 1206':s.flags.together?'晴川公寓 502':'女生宿舍 306';
function jobs(s){
 if(!jobHunt813(s))return {paid:false,base:0,posts:0,lives:0,models:0};
 let paid=s.date>='2027-06-01'?!!s.flags.renew:s.date>=(s.job813?'2027-04-01':'2026-12-01')&&!!s.flags.signed;
 return {paid,base:paid?(s.date>='2027-06-01'?s.flags.fair?17500:20000:8000):0,posts:paid?12:0,lives:paid&&s.date>='2027-06-01'?8:0,models:s.flags.modelJob&&s.date>='2027-04-01'?4:0}
}
function baseRoutine(s){
 let d=+s.date.slice(8),wk=dow(s.date),t=jobs(s),m=s.month;
 const axis=plannerAxis(s);
 const balanced=[
  ['walk','photo','family'],['class','train','home'],['workout','friends','spa'],
  ['photo',s.flags.met?'date':'club','review'],['class','walk','solo'],
  ['friends','edit','dinner'],['rest','cafe',s.flags.met?'cook':'home']
 ];
 let a={
 neutral:balanced[wk],
 enjoy:[wk%2?'rest':'photo',wk%3?'home':'cafe',s.flags.met?'cook':'home'],
 love:[wk%2?'photo':'rest',s.flags.met?'date':'club',wk%2?'cook':'partner'],
 study:['class',wk%2?'review':'photo',wk%3?'talk':'spa'],
 career:['train',wk%2?'shoot':'model',wk%3?'edit':'live'],
 friends:[wk%2?'walk':'friends',wk%2?'cafe':'talk',wk%3?'dinner':'family'],
 fit:['workout',wk%2?'class':'walk',wk%3?'spa':'solo']
 }[axis].slice();
 // Vary the automatic timetable without changing the player's template or appointments.
 if(!s.noon&&s.stress<60&&s.cash>300&&d%3!==0){
  const rotation={
   neutral:['press','garden','practice','retouch','improv','volunteer','assist','bake','danceFit'],
   study:['press','seminar','retouch','photo'],career:['assist','column','tutor','train','practice'],
   fit:['danceFit','swim','garden'],enjoy:['bake','quiet','thrift'],friends:['garden','volunteer'],love:['letter','cook']
  }[axis];
  const k=rotation[(Math.floor(utc(s.date)/DAY))%rotation.length];
  if(allowed(s,k,3))a[1]=k
 }
 growthPlan(s,a);
 if(s.flags.warned&&!s.flags.counseled&&s.date<='2027-06-03'&&axis==='study')a[0]='consult';
 if(s.stress>=60)a[0]='rest';
 if(s.stress>=80)a[2]='home';
 if(t.paid&&m.posts<Math.ceil(d*t.posts/30))a[1]='shoot';
 else if(t.models&&m.models<Math.ceil(d*t.models/30))a[1]='model';
 if(t.lives&&m.lives<Math.ceil(d*t.lives/30)&&s.date>='2027-06-07')a[2]='live';
 if(s.cash<260&&!workLock813(s,'job'))a[1]='job';
 if(s.cash<0&&!workLock813(s,'job'))a[0]='job';
 if(s.date==='2026-09-01')a=['checkin','club','dinner'];
 if(s.date==='2027-06-01'&&s.id==='june'&&axis==='neutral')a=['rest','shoot','home'];
 return a
}
function selectStory(s){
 if(s.pending)return byId(s.pending,s);
 if(s.flow?.storyId)return null;
 if(s.seen['@'+s.date])return null;
 const main=fixed.find(e=>e.date===s.date&&(!e.when||e.when(s)));
 let e=main||calendarMilestone(s,s.date);
 if(!e&&s.logs.length>=2&&random(s)<(chapter(s.date)===12?.24:.142)){
 let pool=encounters.filter(x=>(!x.when||x.when(s))&&(!s.seen[x.id]||x.repeat&&s.date>=shift(s.seen[x.id],45)));
 let fresh=pool.filter(x=>!s.seen[x.id]);if(pool.length)e=pick(s,fresh.length?fresh:pool)
 }
 // With no other story the birthday is the regular evening stop. If a
 // story does exist, the scheduler still delivers the birthday afterward.
 if(!e)e=calendarBirthday(s,s.date);
 if(e)s.pending=e.id;else s.seen['@'+s.date]=1;return e
}
// Requirements use the current outfit. Story rewards and progress use the player's base stats.
function visibleChoices(s,e){
 const bonus=wornBonus(s),current={...s};
 for(const k of Object.keys(bonus))current[k]=dressedStat(s,k,bonus);
 const offers=e.num===15?vnOffers(s):null;
 return e.choices.map((c,i)=>({c,i})).filter(({c,i})=>(!offers||offers.includes(vnAxes[i]))&&(!c[3]||c[3](current)))
}
function resolve(s,i,auto=false){
 let e=byId(s.pending,s),c=e.choices[i];if(!c||!visibleChoices(s,e).some(x=>x.i===i)||c[2]?.cash<0&&-c[2].cash>s.cash)throw Error('该选择暂时不可用');
 if(c[2]?.full>0&&isFull(s))return false;
 const text=e.id.startsWith('special-')?c[1]:heroLine(s,c[1]);
 remember908(s,e,i);const memory=vnCapture(s,e,i);fx(s,applyScenePractice(s,c[2]),e.title);s.decisions.push({date:s.date,id:e.id,title:e.title,pick:c[0],text,slot:storyHour(e),...(e.id.startsWith('special-')?{where:e.where,body:e.body}:{}),auto,axis:c[4]||null,goal:s.goal,matched:s.growth.auto!==false&&s.inclination.active.includes(c[4])});
 s.seen[e.id]=s.date;s.seen['@'+s.date]=1;s.pending=null;
 if(e.id==='juneLive')s.month.lives++;
 if(e.id==='springJobs813'){
  s.job813=i===0?{choice:'seek',started:s.date}:{choice:'later'};
 }
 if(e.check80)finishVisit80(s,e,i);else vnAfter(s,e,c,memory,auto);
 return text
}
function moveCost80(e,index){
 if(index!==0)return 0;
 return e.id==='southWindow'?1800:(e.id==='vnA12'||(e.id==='firstKey'&&e.choices[0][2].flag==='together'))?950:0
}
function autoRent80(x,e,i,c){
 const rent=moveCost80(e,i);
 if(!rent)return true;
 const months=20-(Number(x.date.slice(0,4))-2026)*12-Number(x.date.slice(5,7));
 const left=x.cash+(c[2]?.cash||0)-monthlyCosts80(x)-37*(+last(x.date).slice(-2)-Number(x.date.slice(8))+1);
 const firstRent=e.id==='vnA12'&&!x.flags.together?rent:0;
 return left-firstRent>=Math.max(0,rent+37*31+(x.equipment.studio?900:0)-allowance80())*Math.max(1,months)+rent
}
function chooseAuto(s,e){
 if(e.id==='springJobs813')return 1;
 if(e.check80){
  const p=getPeriod80(s);
  return p.stress>=55?2:p.late>p.n/6?0:p.active*7<2*p.n?1:s.clinic80.reports.length%3
 }
 if(e.num===15)return vnAxes.indexOf(vnRank(s)[0]);
 let list=visibleChoices(s,e).filter(({c})=>!(c[2]?.cash<0&&s.cash< -c[2].cash));
 if(isFull(s)){const other=list.filter(({c})=>!(c[2]?.full>0));if(other.length)list=other}
 const withinBudget=list.filter(({c,i})=>autoRent80(s,e,i,c));if(withinBudget.length)list=withinBudget;
 let preferred=[];
 if(s.growth.auto!==false){
  for(const axis of [s.goal,...s.inclination.active.filter(k=>k!==s.goal)]){
   preferred=list.filter(({c})=>c[4]===axis);
   if(preferred.length)break;
  }
 }
 const tilt=growthGoal(s), pool=preferred.length?preferred:list;
 const instinct=tilt?pool.filter(({c})=>c[4]===tilt):[];
 return pick(s,instinct.length?instinct:pool).i
}
const volume=k=>k>79?'大份':k<37?'小份':'常量';
const pantry80=[0,9,11,0,12,6,10,15,8,22,14,12];
const serving80={
 巧克力:.88,薯片:1,曲奇:.96,可乐:.46,奶茶:.81,小蛋糕:1.18,冰淇淋:.76,泡面:1.34,混合坚果:.93,水果:.48,
 焦糖布丁:.76,桂花奶茶:.79,海苔炸鸡:1.65,鲜虾馄饨:1.26,草莓小蛋糕:1.29,酸奶水果杯:.63,
 热粥:.94,当日甜点:1.04,隐藏甜点:.57,试菜小碗:.59,和可可的下午茶:1.06,可可的小饼干:.34,
 甜品店小蛋糕:1.15,分食小蛋糕:.58,果茶:.45,半份甜品:.58,炸鸡和奶茶:2.04,两块炸鸡:.7
};
function servingSize80(name){return Object.hasOwn(serving80,name)?serving80[name]:.88}
function portion80(name){
 const size=servingSize80(name);
 return size<.8?'小份':size<1.2?'常量':'大份'
}
// Fictional menu values for this game. A meal and a snack can share a name
// but have different serving sizes. Day reports keep the actual totals.
const mealCaloriesByName={
 '鸡蛋饼、豆浆':450,'厚蛋烧三明治、热牛奶':490,'酸奶、水果麦片':370,葱油花卷和红豆粥:430,
 '煎蛋吐司、牛奶':460,小馄饨和茶叶蛋:410,'鲜肉包、咸豆花':460,
 番茄牛腩饭:660,鲜虾馄饨:520,糖醋里脊套餐:770,青菜鸡丝面:530,日式鸡排饭:780,酸汤米线:590,蜜汁叉烧饭:710,鱼香茄子盖饭:680,
 蘑菇鸡肉面:590,土豆炖牛肉:660,清蒸鱼和蔬菜:500,鸡丝凉面:540,豉油鸡腿饭:730,番茄鸡蛋面:520,荷包蛋焖饭:650,
 红烧肉配米饭:790,酱香排骨和玉米汤:710,芦笋煎三文鱼:610,奶油蘑菇意面:770,盐焗鸡与冬瓜汤:620,蜜汁叉烧配时蔬:710,香菇炖鸡:620,照烧鸡排饭:740,
 '三明治、牛奶':440,牛肉面与小菜:650,四人小火锅:880,甜品自助:980,炭烤鱼套餐:850,奶茶和牛肉三明治:720,抹茶卷和意面:840,库存泡面:460
};
const snackCaloriesByName={燕麦拿铁:125,拿铁和曲奇:315,奶油摩卡和蛋糕:545,
 巧克力:210,薯片:280,曲奇:240,可乐:140,奶茶:310,小蛋糕:340,冰淇淋:190,泡面:460,混合坚果:230,水果:100,
 焦糖布丁:210,桂花奶茶:290,海苔炸鸡:490,鲜虾馄饨:390,草莓小蛋糕:380,酸奶水果杯:160,
 热粥:180,当日甜点:300,隐藏甜点:160,试菜小碗:170,和可可的下午茶:350,可可的小饼干:90,
 甜品店小蛋糕:340,分食小蛋糕:170,果茶:130,半份甜品:170,炸鸡和奶茶:770,两块炸鸡:240
};
function snackCalories(name){return Object.hasOwn(snackCaloriesByName,name)?snackCaloriesByName[name]:220}
function size81(log,i){
 const n=log.mealPortions80?.[i],dish=log.meals[i];
 return Number.isFinite(n)?n:dish.endsWith('小份')?33:dish.endsWith('大份')?84:52
}
function mealCalories(log,i){
 if(log.meals[i]==='吃不下了')return 0;
 const name=log.meals[i].replace(/^予安做的/,'').split(' · ')[0];
 const kcal=Object.hasOwn(mealCaloriesByName,name)?mealCaloriesByName[name]:[430,640,590][i]||600;
 const delta=size81(log,i)-52;
 return Math.round(kcal*clamp(1+delta*.0048-Math.max(0,delta-8)*.002,.75,1.3))
}
function mealIntake(log={},pending=[]){
 const rows=(log.meals||[]).map((name,i)=>[name,mealCalories(log,i)]);
 for(const name of [...(log.snacks||[]),...(pending||[])])rows.push([name,snackCalories(name)]);
 for(const k of log.keys||[]){
  if(k==='go75Soup')rows.push(['试喝新汤',45]);
  if(k==='go75Read')rows.push(['窗边咖啡',60])
 }
 if(log.energy81?.kcal)rows.forEach((row,i)=>row[1]=log.energy81.kcal[i]??row[1]);
 return {rows,intake:rows.reduce((a,r)=>a+r[1],0)}
}
// Month-opening trend and sport are frozen until the next month. Old saves
// can start mid-month with the original opening snapshot, without a rewrite.
function baseCalories(x){
 if(Number.isFinite(x.month?.energy81?.base))return x.month.energy81.base;
 const day=x.date.slice(0,8)+'01',y=+day.slice(0,4);
 const years=y-2026+(day.slice(5)>=calendarBirthdayMD(x,y)?1:0)-(heroBirthday(x)<='09-01'?1:0);
 const start=x.month?.start||{};
 const w=x.month?.trend81??start.weight??x.weight;
 return BodyRules.metabolism(w,start.sport??x.sport,years)
}
const activityCosts={homework9:20,coffee9:12,
 home:4,rest:3,daySnack:5,partner:6,idle75:16,sunrise:10,pause:4,review:12,class:25,job:54,martShift:49,shop:50,press:51,shoot:46,
 workout:250,walk:90,travel:92,photo:77,date:58,swim:305,danceFit:225,garden:76,go75Gym:255,
 go75Rivers:112,go75Arcade:156,dusk:65,stretch:38
};
// Only completed travel and activities contribute. Keep minutes on the live
// day, so saving in a venue and reopening a receipt cannot replay a journey.
function cityMinutes78(log,key){
 const n=log[key];
 return Number.isSafeInteger(n)&&n>0?Math.min(960,n):0
}
function cityEnergy78(log,w){
 // Game units per hour, net of the ordinary idle activity already in the log.
 const walk=cityMinutes78(log,'walk78'),dance=cityMinutes78(log,'dance78');
 const extra=walk*(activityCosts.walk-activityCosts.idle75)+dance*(activityCosts.danceFit-activityCosts.idle75);
 return Math.round(extra/60*clamp(.55+w*.01,.9,1.85))
}
function activityCalories(log,w){
 // Repeating intense sessions in one day reduces the pace of later ones.
 let track=0,heavy=0,exertion=log.late75==='stretch'?38:log.late75?10:0;
 for(const k of runKeys821(log.keys)){
  if(k==='workout'&&log.runKcal9?.length>track){
   exertion+=log.runKcal9[track++]/(1+.8*heavy++);continue
  }
  const cost=Object.hasOwn(activityCosts,k)?activityCosts[k]:24;
  exertion+=cost>=200?cost/(1+.8*heavy++):cost
 }
 return Math.round((218+exertion)*clamp(.55+w*.01,.9,1.85))+cityEnergy78(log,w)
}
function settleEnergy(s,log){
 const prior=Number.isFinite(s.mean)&&Math.abs(s.mean-s.weight)<1?s.mean:s.weight;
 const base=baseCalories(s),activity=activityCalories(log,prior);
 const {intake,rows}=mealIntake(log),{tef,net}=BodyRules.energy(intake,base,activity);
 log.energy81={intake,base,activity,tef,net,kcal:rows.map(r=>r[1])};
 if(log.walk78||log.dance78)log.energy81.outing78=cityEnergy78(log,prior);
 const m=s.month.energy81??={days:0,base,intake:0,activity:0,tef:0,net:0};
 const before=hunger81(m.net,m.days);
 m.days++;m.intake+=intake;m.activity+=activity;m.tef+=tef;m.net+=net;
 accrueTrait(s,'appetite',hunger81(m.net,m.days)-before);
 // Only the calorie balance changes the trend. Both RNG draws are transient
 // scale noise, preserving the event stream without a random walk in weight.
 const result=BodyRules.weigh(prior,net,random(s),random(s));
 s.mean=result.mean;
 s.weight=result.weight
}
// The recent balance influences portions at the next meals. The calories
// always come from the food actually served, never a hidden weight offset.
function appetiteShift81(x){
 const days=x.logs.slice(-7).filter(l=>l.energy81);
 if(!days.length)return 0;
 const avg=days.reduce((a,l)=>a+l.energy81.net,0)/days.length;
 const heavy=days.reduce((a,l)=>a+Math.max(0,l.energy81.activity-450),0)/days.length;
 // Near the lower end of the avatar range she asks for a larger serving.
 // Its actual energy appears in the diary like any other meal.
 const extra=Math.max(0,43-(x.mean??x.weight))*9;
 return clamp(-avg*(avg<0?.145:.052)+heavy*.048+extra,-10,66)
}
// Only sustained shortfalls affect long-term appetite. The difference between
// two running totals lets the monthly forecast and actual settlement agree.
function hunger81(net,days){
 return clamp((-net-20*days)*.0012,0,.12*days)
}
const movement80={dusk:.25,workout:1,walk:.29,travel:.26,photo:.22,date:.17,swim:1.2,danceFit:.91,garden:.27,go75Gym:1,go75Rivers:.39,go75Arcade:.69};
function dailyFood80(s,log,stretched){
 let amount=0,small=0,large=0;
 for(const [i,dish] of (log.meals||[]).entries()){
  if(dish==='吃不下了')continue;
  // Check-in and saves partway through the old day have no precise portion.
  const size=size81(log,i);
  const menu=/甜品自助|四人小火锅|糖醋里脊|鸡排饭|奶油蘑菇意面|蜜汁叉烧|炭烤鱼/.test(dish)?4:
   /清蒸鱼|凉面|酸奶、水果麦片|鸡丝面|番茄鸡蛋面/.test(dish)?-4:0;
  amount+=clamp(size+menu-52,-30,55)/3;
  if(dish.endsWith('小份'))small++;
  if(dish.endsWith('大份'))large++
 }
 settleEnergy(s,log);
 delete log.mealPortions80;
 const extras=log.snacks.reduce((a,name)=>a+servingSize80(name),0);
 const motion=log.keys.reduce((a,k)=>a+(movement80[k]||0),stretched?.16:0)
  +(cityMinutes78(log,'walk78')*movement80.walk+cityMinutes78(log,'dance78')*movement80.danceFit)/60;
 // The new fields are optional when a 7.x save resumes during the month.
 const m=s.month.food80??={days:0,snacks:0,meals:0,moving:0,small:0,large:0};
 m.days++;m.meals+=log.meals.filter(d=>d!=='吃不下了').length;m.snacks+=log.snacks.length;
 m.small+=small;m.large+=large;if(motion>=.15)m.moving++;
 log.food80=[precise(extras),precise(motion)];
 return {
  appetite:.003*(42-s.appetite)+.001*(s.greed-45)+.00018*amount+.033*Math.min(3,extras)+.018*large-.009*small,
  greed:.002*(45-s.greed)+.047*Math.min(3,extras)+.025*Math.min(2,extras)*(log.overfull827?1:0)
 }
}
function foodDay80(log){
 if(!log.food80)return '';
 const [size,exercise]=log.food80;
 const meal=size===0?'无加餐':size<.8?'加餐较少':size<1.2?'加餐适中':'加餐较多';
 const move=exercise===0?'日常起居':exercise<.7?'轻量活动':exercise<1.5?'运动锻炼':'活动较多';
 return '<small>'+meal+' · '+move+'　日末饱腹 '+symMini901('full',log.after.full)+'</small>'
}
function foodMonth80(r){
 const m=r.food80;
 if(!m?.days)return '';
 return '<small>已记录 '+m.days+' 天 · 外出走动或运动 '+m.moving+' 天<br>正餐 '+m.meals+' 份，小份 '+m.small+'、常量 '+(m.meals-m.small-m.large)+'、大份 '+m.large+'。另有 '+m.snacks+' 份加餐。</small>'
}
function snack(s,hint){
 if(isFull(s))return '';
 let choices=[1,2,4,5,6,7,8,9,10,11].filter(k=>s.stock[k]>0);
 let i=items.findIndex((v,k)=>choices.includes(k)&&hint&&hint.includes(v));
 if(!choices.length)return '';
 const favorites=s.growth?.active.sweet?choices.filter(j=>[1,4,6,7,8].includes(j)):[];
 if(i<0)i=pick(s,favorites.length?favorites:choices);s.stock[i]--;const fill=snackFullness(s,pantry80[i]);fx(s,{full:fill,mood:Math.round(2*comfortBonus827(s,fill)),stress:-Math.round(2*comfortBonus827(s,fill))});s.month.extra++;return items[i];
}
function action(s,p,i,log){
 let k=p.id;
 if(k==='checkin'){log.actions.push('新生报到');return k}
 if(k==='idle75'){log.actions.push(i===5?'按时休息':p.text||'自由活动');fx(s,idleRest77(s));return k}
 if(isFull(s)&&eating827.has(k)){
  log.notes.push('吃不下了，改为自由活动。');log.actions.push('自由活动');return 'idle75'
 }
 let requested=k;
 if(!allowed(s,k,i)){k=naturalSlots[i];log.notes.push(acts[requested][0]+'今天不便安排，换成了'+acts[k][0]+'。')}
 if(acts[k][2]>0&&s.cash<acts[k][2]){log.notes.push(acts[k][0]+'预算不足，临时换了安排。');k=naturalSlots[i]}
 const bite=k==='daySnack'?leisureBite(s):-1;
 if(k==='daySnack'&&bite<0){
  log.notes.push('背包里没有零食，改为自由活动。可以去「手机 › 购物」补货。');
  k='idle75'
 }
 if(k==='idle75'){log.actions.push('自由活动');fx(s,idleRest77(s));return k}

 const [name,,cost]=acts[k],m=s.month,g=activityGroup813(s,k);
 if(g!==acts[k][4])(log.practice813??={})[k]=true;
 log.actions.push(p.trip&&p.text&&requested===k?p.text:p.text&&requested===k?p.text+'〔'+name+'〕':name);
 // A one-to-one night conversation has its own result. Daytime visits
 // and fixed appointments still use the existing group effects.
 if(i===5&&kind76(k)===0&&kind76(requested)===0&&!p.meet&&!p.fixed){
  m.count[g]=(m.count[g]||0)+1;s.habit[k]=(s.habit[k]||0)+1;return k
 }
 const prior821=runKeys821(log.keys);
 const {values,notes}=freeEffects(s,k,i,prior821);
 const good=()=>Number.isInteger(s._grade9)?s._grade9>=3:random(s)<performanceChance(s,k,prior821);
 if(!['sunrise','pause','dusk'].includes(k)){
  m.count[g]=(m.count[g]||0)+1;s.habit[k]=(s.habit[k]||0)+1
 }
 if(cost>0&&['dinner','cafe','solo','cook'].includes(k))m.meal+=cost;
 if(k==='bake'){
  const pieces=s.taste>=5?2:1;s.stock[7]+=pieces;
  log.notes.push('新烤的小蛋糕 ×'+pieces+'，收进了背包。')
 }
 if(k==='coffee9')drink9(s,values,log);
 // Only an executed store shift can pay wages before the spring job search.
 if(k==='martShift'&&values.cash>0){
  money(s,values.cash,name);
  delete values.cash
 }
 fx(s,values,name);
 log.notes.push(...notes);
 if(k==='consult')log.notes.push('辅导员收下了说明，提醒你别错过 6 月 4 日的最后确认。');
 if(k==='shop'){for(let j of [1,2,2,5,6,8,6])s.stock[j]++;log.notes.push('补货入库 · 巧克力、薯片×2、可乐、奶茶×2、冰淇淋。')}
 if(k==='spa'&&s.stock[3]){s.stock[3]--;log.notes.push('用掉一张面膜，今晚早点睡。')}
 if(k==='daySnack'){
  s.stock[bite]--;m.extra++;log.snacks.push(items[bite])
 }
 if((k==='home'||k==='partner')&&s.full<clamp(72+(s.greed-45)*.3,60,90)){
 let n=snack(s,p.text);if(n)log.snacks.push(n);else if(k==='home')log.notes.push('零食架空了，记得补货。')
 }
 if(['shoot','edit'].includes(k)){
 if(!s.flags.channel){s.products++;log.notes.push('素材存进作品集，目前有 '+s.products+' 件个人作品。')}
 else if(!log.posted){
 let goodDay=good(),gain=Math.round((s.photo+s.edit+s.taste+1)*(s.equipment.cameraKit?65:34)*(1+Math.sqrt(s.fans)/130)*(goodDay?1.5:.28)*(random(s)<.07?4:1));
 if(s.job813&&canEarn813(s))m.paidPosts813=(m.paidPosts813||0)+1;
 log.posted=true;fx(s,{fans:gain,fame:goodDay?.72:.15});m.posts++;s.likes+=gain*9;m.views+=gain*16;log.notes.push(pick(s,['《一个人的晚饭》','《七点钟的早市》','《南川探店簿》','《小馆最后一桌》','《今天谁下厨》'])+'上线，新增 '+num(gain)+' 位关注者。')
 }else{log.notes.push('素材存好了，今天的作品只发布一次。')}
 }
 if(k==='model'){
 if(good()){m.models++;if(!jobs(s).models||m.models>4)money(s,(105+s.model*26)*(m.models>4?.8:1),'单次试拍');log.notes.push('交付一组试穿照，摄影师选中了自然笑场的那张。')}
 else log.notes.push('影棚临时换景，只完成试妆。还得再去一趟。')
 }
 if(k==='live'&&s.date!=='2027-06-07'){
 m.lives++;
 let orders=Math.round((s.fans/3e4+3)*(s.live/6+.45)*(s.equipment.mic?1.25:1)*(good()?1.8:.32));m.orders+=orders;money(s,orders*4,'直播佣金');log.notes.push('本场成交 '+num(orders)+' 单，佣金 '+yuan(orders*4)+'。')
 }
 if(k==='business'||k==='brand'){
 let pay=Math.round((k==='brand'?410:155)+s.photo*5+s.biz*18+(s.equipment.studio?200:0));
 if(good()){money(s,pay,'项目尾款');log.notes.push('方案通过，尾款到账 '+yuan(pay)+'。')}else log.notes.push('客户要求重做，今天没有尾款。')
 }
 return k
}
function eat(s,k,i,log){
 if(k==='checkin'){log.meals.push(i===0?'三明治、牛奶':'牛肉面与小菜');return}
 if(isFull(s)){
  log.meals.push('吃不下了');log.notes.push('已经吃饱了，这顿先不吃。');return
 }
 const v=clamp(52+(s.appetite-42)*.68+appetiteShift81(s)+(34-s.full)*.58+(s.greed-45)*.13-(s.discipline-72)*.07+random(s)*12-6,16,124);
 let covers=['dinner','cafe','solo','cook'].includes(k),inHouse=k==='cook'||(s.flags.together&&i!==1&&random(s)<.72);
 let text=k==='dinner'?pick(s,['四人小火锅','甜品自助','炭烤鱼套餐']):k==='cafe'?pick(s,['奶茶和牛肉三明治','抹茶卷和意面']):pick(s,meals[inHouse&&i===2?3:i]);
 let bill=covers?0:i===0?7:inHouse?13:v>80?20:15;
 if(bill>0&&s.cash<bill){
  inHouse=false;
  if(s.stock[9]>0){s.stock[9]--;text='库存泡面';bill=0}
  else if(s.cash>=6){bill=6;text='食堂简餐'}
  else{
   bill=0;text='校园助餐 · 免费';
   s.month.aidMeals77=(s.month.aidMeals77||0)+1
  }
 }
 money(s,-bill,['早餐','午餐','晚餐'][i]);s.month.meal+=bill;
 log.meals.push((inHouse&&s.flags.met?'予安做的':'')+text+' · '+volume(v));
 (log.mealPortions80??=[])[i]=Math.round(v);
 fx(s,{full:clamp(32.5+(v-52)*.17-(s.appetite-42)*.10+(35-s.full)*.22,9,52)});
}
function updateBody(s,log){
 let moves=log.keys.filter(k=>Object.hasOwn(movement80,k)).length;
 const stretched=log.keys.includes('stretch')||log.late75==='stretch';
 if(stretched)moves+=.5;
 if(!moves)log.noSport79=true;
 const {appetite,greed}=dailyFood80(s,log,stretched);
 checkWornSize(s);
 fx(s,{sport:stretched?0:moves?-Math.max(0,(s.sport-70)*.003):-.09*clamp((s.sport-30)/40,.18,1),appetite,greed,
 lazy:moves>1?-.22:moves?-.12:-.025,
 study:campusTerm(s.date)?-Math.max(0,(s.study-60)*.0042):0,
 looks:((88+s.style*.38+(50-s.stress)*.02)-s.looks)*.008});
 if(s.flags.dating)fx(s,{spark:-.21,trust:spentTimeWithZhou78(log)?.14:-.12});
}
function settleMonth(s,log){
 let m=s.month,j=jobs(s),out=[];
 if(j.paid){
 let quota=clamp((Math.min(1,m.posts/12)+(j.lives?Math.min(1,m.lives/8):1))*.5,0,1);
 if(!j.lives)quota=Math.min(1,m.posts/12);
 let due=Math.round(j.base*quota);
 money(s,due,'账号合约结算');out.push('账号 '+yuan(due)+' / '+yuan(j.base)+(quota<1?'，本月交付未满':'，完成约定'));
 if(quota<.65){fx(s,{mian:-4,ke:-4});s.streak++}else s.streak=0;
 if(s.streak>=2){out.push('连续两个月交付不足，公司暂停合作，团队改为独立接单。');s.flags.signed=false;s.flags.renew=false;s.flags.indie=true;s.streak=0}
 }else if(canEarn813(s)&&payablePosts813(s)){let due=Math.min(13000,Math.round(payablePosts813(s)*(25+Math.sqrt(s.fans)*.47)));money(s,due,'独立创作分成');out.push('独立创作分成 '+yuan(due))}
 if(j.models){let due=1500*Math.min(m.models,4);money(s,due,'模特交付');out.push('模特 '+yuan(due)+' / ¥6,000')}
 if(s.flags.newHome&&s.date>='2027-04-01')money(s,-1800,'云溪花园房租');
 else if(s.flags.together&&s.date>='2026-11-01')money(s,-950,'晴川公寓房租');
 if(m.studio)money(s,-900,'工作室租金');
 if(s.flags.mianLeaving&&!s.flags.fair&&s.date==='2027-05-31'){out.push('雨眠接受了实习，团队从下月开始按条支付外包费用。');s.flags.outsource=true;}
 if(s.flags.outsource&&s.date>='2027-06-01')money(s,-m.posts*95,'外包剪辑');
 if(s.flags.dating&&s.trust<35)out.push('予安提出各自冷静一阵。你们该聊聊最近的生活了。');
 let main=Object.entries(m.count).sort((a,b)=>b[1]-a[1])[0]?.[0]||'enjoy';
 let outcome='这个月，留给「'+activityNames[main]+'」的时间最多。'+(s.goal==='neutral'?'我还在摸索自己喜欢的生活。':(main===s.goal?'这正是我最近喜欢的节奏。':'忙完这些，我还是想给「'+goals[s.goal]+'」多留点时间。'));
 const traits=settleTraits(s);
 let report={...m,traits,goal:s.goal,date:s.date,finish:sample(s),body:body(s),out,main,outcome};
 s.reports.push(report);s.history.push([s.date,s.weight]);
 if(s.date==='2027-08-31'){
 const recap=yearSummary80(s,log);
 s.annual={title:recap.title,story:[recap.school,...(recap.memory?[recap.memory]:[]),recap.work,s.flags.peRetry&&!s.flags.makeupPassed?'体测还有遗憾，若曦给你留下一份手写的训练表。':'操场吹起了和开学那天一样的风。',s.flags.dating?(s.trust>=60?'予安把定时器调到十秒。这次他来得及坐稳，你们却又笑着低下了头。':'你们重新商量了晚餐时间。两份课表在冰箱门上挨在一起。'):heroNick(s)+'独自去坐了最后一班渡轮。她请船上的阿姨帮忙拍了一张照。',s.flags.channel?'账号有了 '+fan(s.fans)+' 位关注者，作品里留着许多人说话的声音。':'这一年有些照片只给朋友看，也足够装满一本相册。',s.flags.privatePic?'306 的第一张合照依然只留在寝室群。':s.flags.groupPic?'雨眠重拍的那张还在群里。三个笑得站不稳的人，一块快要掉下来的饼干。':s.flags.paperPic?'四张拍立得又摆在了一起。若曦指着「笑点很低」那一行，说她一个字都不想改。':s.flags.handsPic?'翻到新生相册里的四只手，大家又抢着指认，哪一只差点没捞住手机。':'可可在群里发了四个空座位，约大家开学再聚。',recap.life+'日记翻到下一页，往后的生活还可以继续。'],finish:sample(s)};
 }
 s.reports=s.reports.slice(-48);s.history=s.history.slice(-65);
 return report
}
// Game-specific phases and the calendar used by the settlement coordinator.
const finishDay = createDayCycle({
 isMonthEnd: date=>last(date)===date, isWeekEnd: date=>dow(date)===0,
 closeDayFood, campusEnd, updateBody, restNight, captureDailyProgress, closeWeek,
 chatDay, socialDay, settleMonth, finishPaths, archiveDay, beginNextDay
});
function closeDayFood(s,log){
 if(s.planned)delete s.planned[s.date];
 delete s.seen['@'+s.date];
 if(s.wardSnacks?.length){log.treat=true;log.snacks.push(...s.wardSnacks);s.wardSnacks=[]}
 if(random(s)<(.08+s.greed*.006-s.discipline*.002)*clamp((73+(s.greed-45)*.3-s.full)/45,0,1.25)&&log.snacks.length<2&&!log.keys.some(k=>k==='daySnack'||k==='rest')){
 let n=snack(s);if(n){log.snacks.push(n);discomfort827(s,log,s)}
 }
 if(log.bedtimeFood827){discomfort827(s,log,s);delete log.bedtimeFood827}
}
function captureDailyProgress(s,log){
 log.events=s.decisions.filter(d=>d.date===s.date);
 growthDay(s,log);
 recordInclination(s,log);
 mobileDay(s,log);
 let memory=log.highlight||memoryLine(s,log);if(memory&&!log.notes.includes(memory))log.notes.push(memory);
 delete log.highlight;
 if(!log.notes.length)log.notes.push(pick(s,['今天的天空很好看，'+heroNick(s)+'拍了一张，存在自己的相册里。','听完最后一首歌，她才想起来给手机充电。','可可发了一张糊掉的晚霞，寝室群里有人接了一张月亮。',heroNick(s)+'把今天的票根夹进书里，给未来的自己当一枚书签。']));
 s.month.days++;
 if(s.memo)log.memo=s.memo;
 s.memo='';
}
function closeWeek(s){
 let updates=['可可试了一家新店，早早给靠窗的位置做了记号。','若曦跟队出发去集训，发来张清晨的跑道。','雨眠的短片交了终稿，给自己放了一天假。','雨桐刚打完新一季样衣，给你发了色卡。','王老师更新了作品展的征稿要求。'];
 if(s.flags.met)updates.push('予安试出新菜谱，把打烊后的第一份留给了家人。');
 let msg=pick(s,updates);s.npc.unshift([s.date,msg]);s.npc=s.npc.slice(0,30);
 s.weeks.push({date:s.date,start:s.weekStart,finish:sample(s),msg});s.weeks=s.weeks.slice(-78);s.weekStart=sample(s);
 for(let k in s.habit)s.habit[k]*=.78;
}
function archiveDay(s,log,already){
 log.after=sample(s);log.delta=s.cash-log.before.cash+already;
 s.logs.push(log);s.logs=s.logs.slice(-400);
 if(s.logs.length>35)delete s.logs[s.logs.length-36].changes;
 for(let [name,yes] of Object.entries({'特约作者':s.major>=60,'主笔':s.major>=85,'第一卷胶片':s.photo>=3,'手里有余':s.cash>=10000,'恋爱一百天':s.loveStart&&s.date>=shift(s.loveStart,99),'十万人的餐桌':s.fans>=100000,'百万人认识我':s.fans>=1e6,'还好有你':s.mian>80&&s.ke>80&&s.ruo>60,'店主的邀请':s.flags.brand,'一整本日记':s.annual})){
 if(yes&&!s.ach.some(x=>x[1]===name))s.ach.push([s.date,name]);
 }
}
function beginNextDay(s,log,night,monthEnd){
 delete s.flow;
 delete s.city;
 s.noon=false;
 s.date=shift(s.date);
 fx(s,night);
 refreshMorning(s,log);
 vnDay(s,log);
 log.night={stress:precise(s.stress-log.after.stress)};
 if(monthEnd){
  newMonth(s);
  fatherAllowance813(s);
  ensureGrowth(s)
 }
 adoptJobs813(s);
 s.decisions=s.decisions.slice(-500);
 s.plan=suggest(s)
}
// Each existing story keeps its own hour, independent of when the player
// starts or resumes the simulation. Times use the six chronological slots.
const storyPeriods=[
 'breakfastNote',
 'laneEight lastDesk modelContract xEnglishFinal xSpringEntry juneNotebook juneOffice juneTrack juneExam julyTicket augMakeup eCurve eStudy eShift',
 'channelStart ticketsHome thirdShare thirdNotice xReceipt xThirdTable xFamilyBill xHolidayPlan xKeOffer julyKeKitchen eMapBack eMath eCaption eDough ePocketMail eLine',
 'firstTable oldFinish unusedShot firstDeal southWindow chairTest noNarrator liveOffer twoExtra xSoloMic xFinalReview xBusHome xTicketStub xMayLetter juneRehearsal juneBrand augPocket eSoundShelf eDoorbell eBookfair eFair eClocks eDoorNote eOldCamera eDye',
 'namePhoto wetMarket fridayChoice snowCard halfBook newShoes xPlatform xAudience juneLastDoor julyTripod augThirtyOne eOnionPan eFinish eRota eTurn eStand',
 'ferryDate secondChance firstKey oldClass fourVoices friedRice xPoll xCurtain xRainMatch xLastMinute juneLive julyLane augNight augBus eWindow eAudio eAir eRemote eSolo eCrop eTicket eQuiet eNightCut ePace'
];
const storyClock=Object.fromEntries(storyPeriods.flatMap((row,i)=>row.split(' ').map(id=>[id,i])));
function storyHour(e){
 return Number.isInteger(e?.slot)&&e.slot>=0&&e.slot<6?e.slot:storyClock[e?.id]??3;
}

// Recurring events do not enter the random encounter pool. A pending event
// contains only its dated ID. Recreating it never spends money or consumes RNG.
const calendarDays=['01-14','03-14','06-23','10-08','12-07'];
// Store the actual month and day, not the observed one. A Feb 29 birthday
// returns to Feb 29 during leap years even after multiple saves or imports.
function calendarBirthdayMD(state,year){
 const md=heroBirthday(state);
 const y=Number(year);
 return md==='02-29'&&(y%4!==0||y%100===0&&y%400!==0)?'02-28':md
}
function calendarExamReady(x,date){
 const t=x?.campus?.current;
 if(!t||!t.records||date<t.start||date>t.end)return false;
 let attended=0,held=0;
 for(const id of t.ids){
  if(courseFor78(t,id)?.kind==='club')continue;
  const r=t.records[id];if(!r)continue;
  held+=r.total;
  attended+=r.attend+.65*(r.late+r.early);
 }
 return held>=3&&attended>=.75*held;
}
function calendarBirthday(state,date){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.slice(5)!==calendarBirthdayMD(state,date.slice(0,4)))return null;
 // An NPC birthday and a player's birthday can occupy the same evening.
 // Use a different ID on shared dates so either choice can be safely resumed.
 const id=(calendarDays.includes(date.slice(5))?'special-birthday-':'special-')+date;
 const card=(slot,title,where,body,choices)=>({id,date,slot,title,where,body,choices});
 return card(5,(heroName(state))+'的生日','南川湖 · 钟楼下',
  '湖岸的灯一盏接一盏地亮了。手机里是妈妈发来的老照片，小时候的你踮着脚，对着自己的生日蛋糕许愿。今天的愿望，想留给谁听？',[
  ['先打给妈妈，问问照片后来的故事','「你吹完蜡烛，转过头来问我怎么还不许愿。」这一次，电话两头的人一起闭上了眼睛。',{mood:6,stress:-2},null,'enjoy'],
  ['叫上室友，在湖边拍一张生日照','可可把手机举过头顶。大家挤在小小的取景框里，雨眠按住发送键，「只发给我们四个」。',{ke:3,mian:3,ruo:3,photo:.22},null,'friends'],
  ['把愿望写给下一年的自己','你把纸折好放进相机包。明年的今天，想记得问问自己，拍到了最喜欢的那一张没有。',{discipline:1,photo:.32,mood:4},null,'study'],
  ['牵着予安的手，走到钟声停下','你把愿望小声讲给他听。他把手机里的闹钟调好，备注是「陪'+(heroNick(state))+'看一次日出」。',{zhou:4,bond:4,trust:2,mood:4},x=>x.flags.dating,'love']
 ]);
}
function calendarSpecial(state,date){
 return calendarMilestone(state,date)||calendarBirthday(state,date)
}
function calendarMilestone(state,date){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 const key=date.slice(5);
 if(!calendarDays.includes(key)||fixed.some(e=>e.date===date))return null;
 const f=state?.flags||{};
 const card=(slot,title,where,body,choices)=>({id:'special-'+date,date,slot,title,where,body,choices});
 if(key==='10-08')return card(4,'唐可可的生日','大学路 · 面包店',
  '唐可可在面包店门前停下，指着一排小蛋糕。「今年能不能换个规矩？我想给你们每人许一个愿望。」她已经把纸皇冠戴反了。',[
  ['给她录一段专属开场白','「接下来登场的是今天的寿星，唐可可！」她把收音的手机抢过去，自己接上了下半句。',{ke:5,live:.24,mood:2},null,'friends'],
  ['把纸皇冠戴正，请她先给自己许愿','可可闭上眼睛，安静了十几秒。「好啦，这个我暂时不告诉你。」',{ke:3,mood:4},null,'enjoy'],
  ['买四块不同口味的切片蛋糕','你在盒盖内侧写下她刚许的愿望。她咬着叉子，补上没给自己许的那一个。',{cash:-48,taste:.18,ke:6,mood:4},null,'enjoy'],
  ['把她的愿望做成一页私人相册','她挑出那张戴反皇冠的照片。「留着啊，明年咱们要原样再拍一次。」',{ke:4,photo:.32},x=>x.ke>=30||x.photo>=2,'career']
 ]);
 if(key==='12-07')return card(5,'陈雨眠的生日','306 寝室群 · 语音',
  '陈雨眠把群名改成了「今晚禁止大合唱」。十秒后，群里多出一条很轻的语音。「不过……你们可以一人送我一个声音吗？」',[
  ['录下寝室钥匙相互碰撞的声音','她把声音调大听了两遍。「这个我认得，听见它我就知道有人回来了。」',{mian:5,mood:2},null,'friends'],
  ['轻声念一段只有她听得到的祝福','你没在群里发。私聊框里跳出四个字，「我存好了」。',{mian:4,mood:3},null,'enjoy'],
  ['把每个人的录音剪成微型广播剧','片尾的最后一声是她的笑。她亲手把文件改名，叫《今晚的门开着》。',{mian:7,edit:.38,stress:1},x=>x.edit>=2&&x.mian>=25,'career']
 ]);
 if(key==='03-14'){
  if(!f.met)return null;
  return card(5,'周予安的生日','周家小馆 · 靠窗的座位',
   '小馆打烊了。周予安还在忙着给大家煮面，自己那只碗却空着。周妈妈把围裙递过来，冲你指了指桌上那支生日蜡烛。',[
    ['接过围裙，替寿星煮一碗长寿面','他坐下来抱着碗，一口气把那根长面吃到头。「明年我还坐这个位子。」',{zhou:5,cook:.38,trust:1},null,'friends'],
    ['请大家每人写一句新菜单上的祝福','最上面一行是周妈妈写的，「过生日的人今天免洗碗」。予安读着读着笑出了声。',{zhou:4,mood:3},null,'enjoy'],
    ['等大家走后，给他一个生日拥抱','他在你肩上靠了一会儿，说今天终于轮到自己被照顾了。',{zhou:6,bond:4,spark:3,mood:2},x=>x.flags.dating,'love']
   ]);
 }
 if(key==='01-14')return card(1,'秋季考试 · 新闻实务','新闻楼 · 201',
  '卷子最后一页夹着两份采访记录。两位当事人说的是同一场雨，停雨的时间却足足差了一小时。监考老师提醒，还剩十五分钟。',[
  ['给冲突的说法逐条标注来源','你把能核实的内容放在开头，无法判断的部分保留了两个人的原话。交卷铃刚好响起。',{study:2,discipline:1,stress:1},null,'study'],
  ['先做完基础题，留下待核实的问题','你在页脚列了三件需要补证的事。走出考场，才发觉一直握得很紧的手松了下来。',{study:1,mood:2},null,'enjoy'],
  ['借用课堂练过的时间线，找出证据链','两个人站在河的两岸。你把地名写进时间线，那场雨终于有了完整的路径。',{study:5,wang:2,stress:2},x=>calendarExamReady(x,date)&&x.study>=65,'study'],
  ['从底片里的钟面还原现场','你把试卷附图转了半圈。玻璃上的钟是镜像，指针的位置恰好说明了问题。',{study:4,photo:.24,stress:2},x=>x.photo>=3,'career']
 ]);
 return card(1,'春季考试 · 课程答辩','新闻楼 · 放映室',
  '答辩老师把投影停在一个摇晃的镜头上。「只给你两分钟，你会怎样说服我们把这一段留下？」同组同学把话筒递到你手中。',[
  ['按采访顺序，从第一份记录讲起','你没有回避镜头里的失误。最后十秒，全班听清了那句被风吹散的回答。',{study:2,live:.15,stress:1},null,'study'],
  ['请搭档补充，你负责把结论说清楚','你们交换了一下眼神。最后一句话落下，计时器还剩三秒。',{study:1,mood:2},null,'friends'],
  ['对照整个学期的课堂笔记作答','从第一份分镜到这一次补拍，每一次修改你都记得。老师放下笔，让你把后半段也播完。',{study:5,wang:2,discipline:1,stress:2},x=>calendarExamReady(x,date)&&x.discipline>=40,'study'],
  ['现场比较两个剪辑版本','删掉那一秒，镜头更稳，话却断了。你按下暂停，老师点了点头。',{study:4,edit:.25,camera:.15,stress:2},x=>x.edit>=3||x.camera>=4,'career']
 ]);
}
function calendarLookup(id,state){
 if(typeof id!=='string'||!/^special-(?:birthday-)?\d{4}-\d{2}-\d{2}$/.test(id))return null;
 const date=id.slice(-10);
 const e=id.startsWith('special-birthday-')?calendarBirthday(state,date):calendarSpecial(state,date);
 return e?.id===id?e:null
}
function calendarRange(state,from,to){
 const events=[];
 if(!from||!to||to<from)return events;
 for(let y=+from.slice(0,4);y<=+to.slice(0,4);y++){
  const days=new Set([...calendarDays,calendarBirthdayMD(state,y)]);
  for(const day of [...days].sort()){
   const date=String(y).padStart(4,'0')+'-'+day;
   if(date<from||date>to)continue;
   const event=calendarMilestone(state,date),birthday=calendarBirthday(state,date);
   if(event)events.push(event);
   if(birthday)events.push(birthday);
  }
 }
 return [...events,...visitRange80(state,from,to)].sort((a,b)=>a.date.localeCompare(b.date)||storyHour(a)-storyHour(b));
}

;
// The transcript is save data. A class occurrence is derived from the selected IDs
// and the calendar, never copied into a reusable action template.
const campusMin=10, minElectives78=2;
const campusCatalog=Object.fromEntries([
 ['news','required',1,1,'新闻学概论','新闻楼 201','新闻理论与新闻史基础',{knowledge:.4,stress:3,newsStudy:.4},
 '王老师把同一条新闻的三个标题贴到黑板上，大家读出了三件完全不同的事。',
 '你把三份报道的来源连成一条线，起点竟然是同一张裁过的照片。'],
 ['writing','required',4,3,'新闻采访与写作','采编室','采访与消息写作训练',{expression:.2,stress:4,writingSkill:.5,interview:.4},
 '两人交换采访本，雨眠只在你的最后一个问题旁边画了颗星。',
 '那颗星旁边的提问当了新稿的开头。受访人读完说，「这下像我说的话了。」'],
 ['editing','required',3,1,'新闻编辑','编辑室','选题、改稿与版面编排',{stress:3,editing:.5},
 '老师把一篇稿子拆成三段，让你们重新排顺序。',
 '你排的版本被选中贴到墙上，旁边写着「节奏对了」。'],
 ['comment','required',4,4,'新闻评论','研讨室','时评与观点写作',{expression:.3,stress:3,writingSkill:.4},
 '同一件事，五个人写出了五种立场。老师只问了一句，「你站哪边？」',
 '你把立场写清楚了。同桌看完说，「这下知道你在想什么了。」'],
 ['avlang','required',5,6,'广播电视概论','新闻楼放映厅','视听语言与影像叙事',{knowledge:.2,stress:2,avLang:.4},
 '放映厅的灯暗下来，老师只放了三十秒的空镜头。',
 '你看懂了那个空镜头在说什么。笔记上多了一行自己的话。'],
 ['photo','required',1,7,'新闻摄影','光影教室','新闻现场拍摄与图片编辑',{photo:.5},
 '摄影课布置了一组肖像。卖花阿姨说，「别拍我，拍我的手。」',
 '洗出的黑白照片里，指缝间夹着半截花梗。阿姨挑了这张，摆在收款码旁边。'],
 ['fusion','required',3,4,'融合报道','新媒体实验室','多媒体与数据新闻',{knowledge:.3,stress:4,editing:.3,edit:.2},
 '同一条新闻，老师要求用三种形式交。',
 '你交的图文被选进了院网首页。数据那一栏，有人点了收藏。'],
 ['pe','required',2,3,'体育','田径场','体能训练与球类',{sport:.5,lazy:-.2,stress:-2},
 '热身跑完，老师让大家自己选项目。',
 '跑完最后一圈，你发现自己没怎么喘。'],
 ['feature','elective',4,1,'特稿与非虚构写作','写作工坊','长篇人物与深度写作',{stress:3,writingSkill:.5},
 '老师说，「把一个人写活，比把一件事写清楚难。」',
 '你写的那篇人物稿，被贴到了工坊的墙上。'],
 ['shortvideo','elective',5,7,'短视频制作','剪辑室 1','短视频拍摄与剪辑',{expression:.2,edit:.4,camera:.2},
 '三分钟，一个主题。老师说，「别解释，让画面自己说话。」',
 '你的片子被选中在课上放了。有人看完说，「我想再看一遍。」'],
 ['photopractice','elective',3,6,'摄影实践','老街','外拍与个人作品集',{photo:.5},
 '外拍只有一个小时。你在巷口等了很久。',
 '带回的那张照片，被老师选进了本周的示范。'],
 ['newmedia','elective',4,6,'新媒体运营','新媒体实验室','账号运营与内容策划',{expression:.4,stress:2,pr:.3,camera:.2},
 '老师给每个人分了一个空账号，说，「一周后看数据。」',
 '你的第一条内容有人评论了。虽然只有一句，但你截了图。'],
 ['pr','elective',4,7,'公共关系','研讨室','品牌传播与危机应对',{expression:.4,stress:2,pr:.5},
 '模拟发布会，你被分到了发言人的位置。',
 '结束后有人说，「你刚才那句回应，挺稳的。」'],
 ['psych','elective',2,1,'心理学','明德楼 103','观察与理解他人',{expression:.2,stress:-2,psychSkill:.5},
 '练习只听不打断。可可足足讲了十分钟，末了说，「你今天好安静。」',
 '换可可当听众。你讲完上次的争执，才发觉自己一直在等一句道歉。'],
 ['hosting','elective',3,3,'出镜与主持','演播厅','出镜表达与主持训练',{expression:.5,stress:3,camera:.5},
 '镜头对着你，老师说，「先别想词，想你要让谁听懂。」',
 '录完回看，你发现自己没有躲镜头。'],
 ['food','club',1,6,'美食社','活动室 104','试吃与品鉴',{greed:.3,appetite:.2,full:15,taste:.4},
 '周予安推来两杯布丁。「没有标准答案。喜欢哪杯，就在杯底贴颗星。」',
 '你掀开试吃会的红布，菜单上多了一样「星星布丁」。周予安偷偷给你留了一杯。'],
 ['dance','club',2,4,'舞蹈社','排练厅','跟练与登台',{sport:.3,expression:.2,stress:-2,camera:.2},
 '排练厅的镜子起了雾。若曦用指尖画了两双脚，教你怎么跟上她的步子。',
 '舞台灯一灭，若曦握住你的手。那支总差半拍的双人舞，今天终于对上了。'],
 ['lens','club',1,3,'摄影社','老钟楼下','冲洗与供图',{photo:.5},
 '入社第一卷胶片由全社轮流拍。你按下快门时，正好有人从钟楼的窗里探出头。',
 '校刊把整卷胶片排成一圈。钟楼窗口的人认出了自己，提着相机来报名了。'],
 ['council','club',5,3,'学生会','学生活动中心','活动策划与协调',{expression:.4,stress:3,pr:.4},
 '刚领到工作牌，两家社团就为了门口同一个摊位找上了你。',
 '校园节入口支起两块招牌，白天卖花，晚上放电影。两位社长约好了一起收摊。']
].map(([id,kind,day,slot,name,place,desc,effect,first,last])=>[id,{id,kind,day,slot,name,place,desc,effect,first,last,credits:kind==='club'?0:2,span:1}]));
campusCatalog.photo.span=2;
campusCatalog.pe.span=2;
campusCatalog.shortvideo.span=2;
const campusGroup=kind=>Object.keys(campusCatalog).filter(k=>campusCatalog[k].kind===kind);
const campusRequired=campusGroup('required'),campusElectives=campusGroup('elective'),campusClubs=campusGroup('club');
// A legacy term keeps its original timetable, grading rubric and reused IDs until it ends.
// New terms always use campusRequired/campusElectives derived above.
const legacyCatalog78=Object.fromEntries([
 // ID, kind, weekly day + period, name, location, focus, full-session effect, story beats
 ['news','required',1,1,'新闻传播学','新闻楼 201','辨析消息来源，练习新闻播报',{major:.45,live:.1,stress:6,wang:.3,study:.37,discipline:.08},
 '王老师把同一条新闻的三个标题贴到黑板上，大家读出了三件完全不同的事。',
 '你把三份报道的来源连成一条线，起点竟然是同一张裁过的照片。'],
 ['writing','required',2,3,'采访与写作','采编室','采访同学，剪出一分钟人物短片',{major:.42,edit:.1,stress:7,study:.25,discipline:.08},
 '两人交换采访本，雨眠只在你的最后一个问题旁边画了颗星。',
 '那颗星旁边的提问当了新稿的开头。受访人读完说，「这下像我说的话了。」'],
 ['field','required',5,6,'影像基础','新闻楼放映厅','练构图，轮流掌镜与出镜',{major:.36,photo:.08,camera:.06,stress:6,study:.25,discipline:.08},
 '只许带一张底片出门。你在校门口等了很久，终于等到两把伞交错。',
 '再去同一个路口，撑伞的人已经换了，等人的姿势却一模一样。'],
 ['photo','elective',3,3,'摄影实践','光影教室','外拍老街，筹备个人摄影展',{major:.3,photo:.14,stress:6,wang:.28,study:.25,discipline:.08},
 '摄影课布置了一组肖像。卖花阿姨说，「别拍我，拍我的手。」',
 '洗出的黑白照片里，指缝间夹着半截花梗。阿姨挑了这张，摆在收款码旁边。'],
 ['psych','elective',2,6,'心理学','明德楼 103','听懂对方的需求，模拟谈判',{major:.26,biz:.1,stress:4,trust:.15,study:.25,discipline:.08},
 '练习只听不打断。可可足足讲了十分钟，末了说，「你今天好安静。」',
 '换可可当听众。你讲完上次的争执，才发觉自己一直在等一句道歉。'],
 ['nutrition','elective',4,7,'营养学','食科楼 302','设计食堂菜单，做盲品实验',{major:.24,taste:.13,stress:5,discipline:.17,study:.25},
 '你领到一份食堂菜单，老师让大家给住校生重新搭配早餐。',
 '收回来的菜单上，有人给你搭配的小米粥画了五颗歪歪扭扭的星。'],
 ['drama','elective',3,3,'表演基础','小剧场','试镜与即兴表演，参加汇演',{major:.28,camera:.15,stress:7,aura:.12,study:.25,discipline:.08},
 '试镜只有一句「你怎么才来」。老师让你把同一句话说出三种心情。',
 '汇演那晚，观众还在笑。你等笑声小下去，才轻声说出那句「你怎么才来」。'],
 ['kitchen','elective',4,7,'烹饪实作','共享厨房','火候练习，挑战限时料理',{major:.24,cook:.15,taste:.04,stress:6,study:.25,discipline:.08},
 '你第一次把鸡蛋翻进锅里，锅盖却滚到门外去了。搭档去捡，两个人笑了好久。',
 '限时赛只剩一分钟，你从容地翻了个面。搭档在一旁稳稳地按住了锅盖。'],
 ['cutting','elective',1,3,'纪录片剪辑','剪辑室 2','和雨眠做一部三分钟短片',{major:.36,edit:.15,stress:9,mian:.4,study:.25,discipline:.08},
 '你和雨眠挑了同一个开场，一个空座位，画外有人喊「过来坐呀」。',
 '短片放到最后，那张空椅子上坐满了挨在一起的人。雨眠暗暗朝你竖起拇指。'],
 ['food','club',3,4,'美食社','活动室 104','试吃新菜，遇见周予安',{taste:.08,cook:.08,stress:-4,zhou:.8,ke:.35,mood:1,flag:'met'},
 '周予安推来两杯布丁。「没有标准答案。喜欢哪杯，就在杯底贴颗星。」',
 '你掀开试吃会的红布，菜单上多了一样「星星布丁」。周予安偷偷给你留了一杯。'],
 ['dance','club',2,4,'舞蹈社','排练厅','跟若曦排练双人舞，登台演出',{sport:.65,camera:.05,stress:-6,ruo:.72,aura:.1,mood:1},
 '排练厅的镜子起了雾。若曦用指尖画了两双脚，教你怎么跟上她的步子。',
 '舞台灯一灭，若曦握住你的手。那支总差半拍的双人舞，今天终于对上了。'],
 ['council','club',4,4,'学生会','学生活动中心','策划校园节，协调摊位和预算',{biz:.13,stress:5,wang:.42,discipline:.12},
 '刚领到工作牌，两家社团就为了门口同一个摊位找上了你。',
 '校园节入口支起两块招牌，白天卖花，晚上放电影。两位社长约好了一起收摊。'],
 ['lens','club',1,3,'摄影社','老钟楼下','冲洗胶卷，给校刊供图',{photo:.1,fame:.35,stress:-2,mian:.52,mood:1},
 '入社第一卷胶片由全社轮流拍。你按下快门时，正好有人从钟楼的窗里探出头。',
 '校刊把整卷胶片排成一圈。钟楼窗口的人认出了自己，提着相机来报名了。']
].map(([id,kind,day,slot,name,place,desc,effect,first,last])=>[id,{id,kind,day,slot,name,place,desc,effect,first,last,credits:kind==='club'?0:2,span:1}]));
const knownCourses78=[...new Set([...Object.keys(campusCatalog),...Object.keys(legacyCatalog78)])];
function isLegacyTerm78(ids){
 return ids.includes('field')||ids.some(id=>Object.hasOwn(legacyCatalog78,id)&&!Object.hasOwn(campusCatalog,id))||
  (ids.includes('news')&&ids.includes('writing')&&!ids.some(id=>!Object.hasOwn(legacyCatalog78,id)))
}
function courseFor78(term,id){
 return (term?.legacy78&&legacyCatalog78[id])||campusCatalog[id]||legacyCatalog78[id]
}
const campusCredits=ids=>ids.reduce((n,id)=>n+courseFor78(null,id).credits,0);
const campusWhen=e=>{
 const base='周'+'日一二三四五六'[e.day]+' · '+label821(e.slot);
 if(e.span===2){const i=periods821.indexOf(e.slot);if(i>=0&&i<periods821.length-1)return base+'-'+label821(periods821[i+1]);}
 return base;
};
const campusClean=(a,list)=>Array.isArray(a)?[...new Set(a.filter(id=>list.includes(id)))]:[];
function campusTerm(date){
 if(typeof date!=='string'||date.length!==10)return null;
 const y=+date.slice(0,4),md=date.slice(5);
 const spring=md>='03-01'&&md<='06-30';
 if(!spring&&md>'01-15'&&md<'09-01')return null;
 const year=md>='09-01'?y:y-1;
 const start=spring?(year+1)+'-03-01':year+'-09-01';
 return {key:start,start,year,spring,end:(year+1)+(spring?'-06-30':'-01-15'),label:start.slice(0,4)+(spring?' 春季':' 秋季')};
}
function campusEnsure(s){
 if(!s.campus||typeof s.campus!=='object'||Array.isArray(s.campus))s.campus={};
 const c=s.campus;
 if(!Array.isArray(c.history))c.history=[];
 c.history=c.history.filter(h=>h&&typeof h.key==='string'&&typeof h.start==='string'&&typeof h.end==='string'&&
  ['earned','possible','attended','held'].every(k=>Number.isFinite(h[k]))&&Array.isArray(h.stories)&&Array.isArray(h.rows)&&
  h.rows.every(r=>r&&knownCourses78.includes(r.id)&&[r.attended,r.total,r.earned].every(Number.isFinite)));
 for(const h of c.history){
  h.legacy78??=isLegacyTerm78(h.rows.map(r=>r.id));
  // A broken 9.0.60-77 grade becomes null on JSON export. No end-of-term attributes
  // survive in those rows, so do not substitute the player's present-day ability.
  for(const row of h.rows)if(!row.rating&&!Number.isFinite(row.score))row.score=null;
 }
 if(!Number.isFinite(c.credits))c.credits=0;
 if(!Number.isInteger(c.year))c.year=null;
 c.clubs=campusClean(c.clubs,campusClubs);
 const t=c.current;
 if(!t||!Array.isArray(t.ids)||!campusTerm(t.key||'')||campusTerm(t.key).key!==t.key)c.current=null;
 else{
  t.ids=campusClean(t.ids,knownCourses78);
  t.legacy78??=isLegacyTerm78(t.ids);
  if(!t.legacy78&&!t.checked78){
   // Keep valid player choices. Find a free pair for an old fifth-period double booking.
   t.placements=fitPlacements78(t.ids,t.placements);
   t.checked78=true;
  }
  t.records=t.records&&typeof t.records==='object'?t.records:{};
  t.quit=campusClean(t.quit,campusClubs);
  if(!Array.isArray(t.stories))t.stories=[];
 }
 return c;
}
function campusNeeds(s){
 const t=campusTerm(s.date);
 return !!t&&s.campus?.current?.key!==t.key;
}
const classPeriods78=periods821;
function courseSlots(e){
 const i=classPeriods78.indexOf(e.slot),span=e.span||1;
 if(i<0||i+span>classPeriods78.length)return [];
 return classPeriods78.slice(i,i+span);
}
function coursePlace(t,id){
 const e=courseFor78(t,id),p=t?.placements?.[id];
 return {day:p?.day??e.day,slot:p?.slot??e.slot,span:e.span||1};
}
function placedCourse78(t,id){
 return {...courseFor78(t,id),...coursePlace(t,id)}
}
function campusClash(a,b,pl){
 const pa=coursePlace({placements:pl},a),pb=coursePlace({placements:pl},b);
 return pa.day===pb.day&&courseSlots(pa).some(i=>courseSlots(pb).includes(i));
}
function fitsCourse78(id,others,placements){
 const p=coursePlace({placements},id);
 return Number.isInteger(p.day)&&p.day>=1&&p.day<=5&&courseSlots(p).length===p.span&&
  !others.some(k=>campusClash(k,id,placements));
}
function fitPlacements78(ids,proposed={}){
 const placements={},taken=ids.filter(k=>campusRequired.includes(k)),retry=[];
 for(const id of ids.filter(k=>!campusRequired.includes(k))){
  const p=proposed?.[id];
  if(p)placements[id]={day:p.day,slot:p.slot};
  if(fitsCourse78(id,taken,placements))taken.push(id);
  else {delete placements[id];retry.push(id)}
 }
 for(const id of retry.sort((a,b)=>campusCatalog[b].span-campusCatalog[a].span)){
  const base=campusCatalog[id],day=proposed?.[id]?.day||base.day;
  const days=[...new Set([day,base.day,1,2,3,4,5])];
  search:for(const d of days)for(const i of new Set([base.slot,...classPeriods78])){
   placements[id]={day:d,slot:i};
   if(fitsCourse78(id,taken,placements)){taken.push(id);break search}
   delete placements[id]
  }
 }
 return placements
}
function campusLabel(s){
 const t=campusTerm(s.date);
 if(!t)return s.date.slice(5,7)<='02'?'寒假 · 成绩单':'暑假 · 成绩单';
 if(campusNeeds(s))return t.spring?'春季选课':'秋季选课';
 return (t.spring?'春季':'秋季')+' · '+campusCredits(s.campus.current.ids)+' 学分';
}
function campusEditable(s){
 const t=s.campus.current;
 const beforeFirst=!s.flow||(guidePhase(s)&&s.flow.i===3&&!s.flow.offer);
 return campusNeeds(s)||!!(beforeFirst&&t&&!t.legacy78&&t.start===s.date&&!Object.keys(t.records).length&&!t.quit.length);
}
function campusEnrollmentOpen(s,t){return false}
function campusEnroll(s,electives,clubs,proposed=campusDraft?.placements||{}){
 const c=campusEnsure(s),t=campusTerm(s.date);
 if(!t||!campusEditable(s))return false;
 const recruit=campusEnrollmentOpen(s,t);
 if(clubs===undefined)clubs=recruit?[]:c.clubs;
 if(!Array.isArray(electives)||electives.length<minElectives78||!Array.isArray(clubs))return false;
 if(campusClean(electives,campusElectives).length!==electives.length||campusClean(clubs,campusClubs).length!==clubs.length)return false;
 if(!recruit&&clubs.some(id=>!c.clubs.includes(id)))return false;
 const ids=[...campusRequired,...electives,...clubs];
 const placements={};
 for(const k of [...electives,...clubs]){
  const p=proposed?.[k];
  if(p){
   if(!Number.isInteger(p.slot)||!Number.isInteger(p.day))return false;
   placements[k]={day:p.day,slot:p.slot}
  }
 }
 if(campusCredits(ids)<campusMin||ids.some((k,i)=>!fitsCourse78(k,ids.slice(0,i),placements)))return false;
 c.year=t.year;c.clubs=[...clubs];
 c.current={...t,start:s.date,ids,records:{},stories:[],quit:[],recruit,usesMajor:true,legacy78:false,checked78:true,placements,work9:{since:s.date,weeks:{}}};
 return true;
}
function campusRecommendation(s){
 const [a,b]=({
  study:['photopractice','psych'],career:['shortvideo','hosting'],fit:['psych','photopractice'],
  friends:['psych','pr'],love:['photopractice','feature'],enjoy:['shortvideo','psych'],
  neutral:['photopractice','psych']
 })[s.goal]||['photopractice','psych'];
 const clubs=[...s.campus.clubs],electives=[a,b];
 return {electives,clubs,placements:fitPlacements78([...campusRequired,...clubs,...electives])}
}
function campusEnrollDefault(s){
 campusEnsure(s);
 if(!campusNeeds(s))return false;
 const {electives,clubs,placements}=campusRecommendation(s);
 return campusEnroll(s,electives,clubs,placements);
}
function campusAt(s,date,slot){
 const t=s.campus?.current;
 if(!t||date<t.start||date>t.end||!classPeriods78.includes(slot))return null;
 const d=date.slice(5),wd=dow(date);
 if(slot===1&&examName(date)||!wd||wd===6||d==='09-01'||d==='01-01'||(d>='10-01'&&d<='10-07')||(d>='05-01'&&d<='05-03')||(date==='2027-06-04'&&slot===3))return null;
 const id=t.ids.find(k=>{
  const p=coursePlace(t,k);
  return p.day===wd&&courseSlots(p).includes(slot)
 });
 return id?placedCourse78(t,id):null;
}
function campusDrop(s,id){
 const c=s.campus,t=c?.current;
 if(!t||s.flow?.offer||!c.clubs.includes(id))return false;
 c.clubs=c.clubs.filter(k=>k!==id);
 t.ids=t.ids.filter(k=>k!==id);
 if(!t.quit.includes(id))t.quit.push(id);
 return true;
}
const campusPairs=[
 ['photo','food','会发光的菜单','你把课堂学的逆光用在厨房。予安端着那碗汤等到手酸，最后把照片贴到了菜单第一面。',{photo:.28,taste:.26,zhou:3}],
 ['nutrition','dance','排练厅的晚餐','你把菜单带到排练厅，若曦指着一份饭团说，「想要这个。谢幕的时候总能闻到楼下的海苔香。」',{ruo:3,sport:1,taste:.3}],
 ['psych','council','无人认领的意见箱','你在意见箱旁摆了两把椅子。起初谁也不坐，后来有人一开口就聊到闭馆。',{biz:.3,wang:2}],
 ['drama','lens','一张剧照','你把同一张剧照送给台前和幕后的人。翻到背面，每个人看到的都是自己的台词。',{camera:.3,photo:.25,fame:1}],
 ['kitchen','food','最后一块蛋糕','可可把蛋糕切成歪歪扭扭的两半。「露馅了，芋泥是你做的吧？」她隔了好几桌都能尝出来。',{ke:3,cook:.4}],
 ['cutting','dance','谢幕以后','雨眠把片尾拉长了八秒。散场后，台上的人互相鞠了一躬，若曦说这是她最想留下的画面。',{edit:.3,mian:2,ruo:2}]
];
function campusRecord(t,id){
 return t.records[id]||{total:0,attend:0,late:0,leave:0,skip:0,early:0};
}
// A shared, side-effect-free quotation for the planner and the actual class.
// The cost is fixed. Proficiency gains depend on how rested the player is at the start.
function classEffects(state,event,mode='attend'){
 const e=courseFor78(state.campus?.current,event?.id);
 if(!e||mode==='leave')return {};
 const club=e.kind==='club';
 if(mode==='skip')return club?{stress:1}:{study:-.85,wang:-.3,discipline:-.15,stress:3};
 if(!['attend','late','early'].includes(mode))return {};
 const whole=mode==='attend',late=mode==='late';
 const result={};
 for(const [k,base] of Object.entries(e.effect)){
  if(typeof base!=='number'){result[k]=base;continue}
  if(k==='stress'){
   const value=whole?base:Math.round(base*.65);
   result[k]=value+(late&&k==='stress'?2:0);
   continue
  }
  if(k==='discipline'&&!whole){result[k]=-.12;continue}
  // Arriving late misses the explanation. Leaving early misses the practical exercise.
  const skill=Object.hasOwn(skills,k);
  const portion=whole?1:k==='major'?(late?.5:.75):skill?(late?.75:.5):.6;
  const training=skill||['study','major','sport','aura','discipline'].includes(k);
  // Class attendance gives a foundation. Most higher levels come from hands-on work.
  const theory=skill&&['news','avlang','fusion','comment','psych'].includes(e.id)&&!state.campus?.current?.legacy78;
  const pace=skill?.46*(theory?1+clamp(state.knowledge??0)*.002:1):k==='major'?.66:1;
  result[k]=precise(base*portion*pace*(training?effortFactor(state,k)*learningRate(state,k):1));
  if(training&&base>0)result[k]=Math.max(.01,result[k]);
 }
 const teamwork=club?.18:e.id==='writing'?.12:e.id==='psych'?.15:0;
 if(teamwork)result.communication=precise(teamwork*(whole?1:.6));
 return applyGrade(state,result,'class')
}
function campusAttend(s,event,mode,log){
 const t=s.campus?.current;
 if(!event||!t||t.end<s.date||!t.ids.includes(event.id))return false;
 const e=courseFor78(t,event.id),id=e.id,club=e.kind==='club';
 if(!['attend','late','early','leave','skip'].includes(mode))return false;
 const r=campusRecord(t,id);
 if(r.last===s.date)return false;
 const atRisk=r.total>=3&&attendance80(r)<.7;
 r.last=s.date;r.total++;r[mode]++;t.records[id]=r;
 if(!club&&['attend','late','early'].includes(mode)){
  const participation=mode==='attend'?1:.65;
  r.quality9=precise((r.quality9||0)+2*(academicTier9(s._grade9)-2)*participation)
 }
 if(!club&&!atRisk&&r.total>=3&&attendance80(r)<.7)log.notes.push(e.name+' · 折算出勤低于 70%。学期末不足一半，这门课无法取得学分。');
 fx(s,classEffects(s,e,mode));
 if(mode==='skip'){
  if(!club)s.month.missed++;
  log.notes.push(e.name+(club?'没能赴约，值班表留了一格空白。':'点名时没到，记一次缺勤。'));
  return true;
 }
 if(mode==='leave'){
  log.notes.push(e.name+'已请假，今天的'+(club?'分工有人接手。':'笔记会发到班级群。'));
  return true;
 }
 if(!club)s.month.attend++;
 const whole=mode==='attend';
 if(!whole)log.notes.push(e.name+(mode==='late'?'迟到了，后半程才跟上进度。':'提前离场，落下了最后一段。'));
 const n=r.attend+r.late+r.early;
 if(n===1)log.notes.push(e.first);
 if(n===6){
  log.notes.push(e.last);
  fx(s,club?{mood:2}:{study:.7,wang:.45});
  t.stories.push(e.name+' · '+(club?'完成首次合作':'完成课程作品'));
 }
 for(const [a,b,title,line,effect] of campusPairs){
  if((id===a||id===b)&&!t.stories.includes(title)&&t.ids.includes(a)&&t.ids.includes(b)&&t.records[a]?.attend>=3&&t.records[b]?.attend>=3){
   t.stories.push(title);log.notes.push('《'+title+'》'+line);fx(s,effect);
  }
 }
 return true;
}
// The credits awarded by the actual course records are independent of the English/PE scenes.
function attendance80(r){
 return r?.total?(100*(r.attend||0)+65*((r.late||0)+(r.early||0))+25*(r.leave||0))/(100*r.total):1
}
function lowAttendance80(x){
 const t=x.campus?.current;
 if(!t||x.date>t.end)return [];
 return t.ids.filter(id=>{
  const r=t.records[id];return courseFor78(t,id)?.credits&&r?.total>=3&&attendance80(r)<.7
 })
}
function yearRecords80(x){
 const y=+x.date.slice(0,4)-(x.date.slice(5)<'09-01'?1:0);
 return (x.campus?.history||[]).filter(h=>h.key>=y+'-09-01'&&h.key<=(y+1)+'-06-30'&&h.held>0)
}
function academicRisk80(x){
 return !!(lowAttendance80(x).length||yearRecords80(x).some(h=>h.earned<campusMin||h.rows.some(r=>courseFor78(h,r.id).kind==='required'&&r.total&&!r.earned)))
}
function academicStatus80(x){
 const low=lowAttendance80(x),terms=yearRecords80(x),f=x.flags;
 const issues=terms.filter(t=>t.earned<campusMin||t.rows.some(r=>courseFor78(t,r.id).kind==='required'&&r.total&&!r.earned));
 const parts=issues.map(t=>t.label+' · '+t.earned+' 学分，'+(t.earned<campusMin?'学分不足':'有必修课未通过')+'，请查看成绩单。');
 if(low.length)parts.push('出勤提醒 · '+low.map(id=>courseFor78(x.campus.current,id).name).join('、')+'折算出勤不足 70%，请核对课表。');
 if(x.date<'2027-09-01'){
  const msg=examStatus80(f)||(f.counseled?'已说明出勤情况。':f.warned?'教务预警中，请核对补交时间。':'');
  if(msg)parts.push(msg)
 }
 return parts.join(' ')||'暂无待处理提醒'
}
function examStatus80(f){
 const subjects=[f.failed?'英语':'',f.peRetry?'体测':''].filter(Boolean).join('和');
 if(f.makeupPassed)return (subjects||'单项')+'补考通过了。';
 if(subjects||f.summerRetake)return (subjects||'个别科目')+'还要补考或重修。';
 return f.passed?'英语期末通过了。':''
}
function yearSummary80(x,log){
 const terms=yearRecords80(x),f=x.flags,credit=total(terms.map(t=>t.earned));
 const grades=terms.flatMap(t=>t.rows.filter(r=>r.total&&Number.isFinite(r.score)).map(r=>({...r,course:courseFor78(t,r.id)})));
 const pass=terms.length===2&&terms.every(t=>t.earned>=campusMin)&&!grades.some(r=>r.course.kind==='required'&&!r.earned);
 const mean=grades.length?total(grades.map(r=>r.score))/grades.length:0;
 const exams=examStatus80(f);
 const failed=[...new Set(grades.filter(r=>!r.earned).map(r=>r.course.name))];
 let school=terms.length?'本学年已记录 '+credit+' 学分。':'本学年没有可核对的成绩单。';
 school+=terms.some(t=>t.earned<campusMin)?'有学期未修满 10 学分，开学要重新排课。':pass?'两学期学分达标，必修课都通过了。':terms.length<2?'只统计有出勤记录的学期。':'有必修课需要重修。';
 if(failed.length)school+='未通过的课程有'+failed.join('、')+'。';
 school+=exams;
 const {personal,count}=personalActions80(x,log);
 const wrote=count('press','column'),headline=pass&&mean>=75&&x.major>=65&&wrote>=6;
 const top=Object.keys(personal).sort((a,b)=>personal[b]-personal[a])[0];
 const camera=count('photo','shoot','edit','retouch','go75Clip')>=12&&x.photo>=6;
 const axis=x.vn?.route,end=x.vn?.book?.find(b=>b.id==='vn'+axis+'End');
 const memories={
  A:['那盏小灯印上地图的时候，我们给第十二家店留了一整页。','有一天我没有带相机，店里仍然有人给我留座。','新生说，她也想把家乡的早饭画进地图。'],
  B:['橱窗亮起来的时候，我等她自己喊了开始。','石子滚下车的那场戏，署名里多了我的名字。','封面上是两个人跳起来的瞬间。那张照片是我挑的。'],
  C:['报名纸上，她的名字后面又跟着我的名字。','计时器换了主人。我跟若曦又跑了一个弯道。','我把第一次训练时回头的画面留在了招新海报上。'],
  D:['新学期第一期校报，给第一次举起相机的人留了一个栏目。','第二天四点去老街。包里放着雨眠偷偷塞进来的电池。','寄件人一栏写着我的名字。下一部短片从一个问号开始。']
 };
 const memory=axis?'《'+vnTitles[axis]+'》'+(memories[axis]?.[end?.i]||'九月那份邀请，改变了我后来的日子。'):'';
 const tag={study:'凌晨的新闻楼',fit:'多跑一圈的理由',career:'第一次独立接单',friends:'永远给你留张椅子',love:'两把钥匙',enjoy:'把时间还给自己'};
 const annualTitle=headline?'写在校报头版的名字':top==='career'&&f.brand&&x.style>=5?'缝在衣角的名字':top==='career'&&x.fans>1000000?'百万人的餐桌':camera&&top==='study'?'镜头背后的夏天':tag[top]||'大一这一年';
 const title=(axis?vnTitles[axis]+' · ':'')+annualTitle;
 const work=headline?'校报排最后一期时，编辑让你在头版签下了自己的名字。':wrote?'翻到最早那篇稿子，才想起第一次按下录音键时手心全是汗。这一年主动采写和约稿共 '+wrote+' 次。':'新闻楼的灯还亮着。你把这一年的练习稿装进了同一个文件夹。';
 const life=top?'自己安排的时间里，留给「'+activityNames[top]+'」的最多。':'这一年我跟着课表走，空白处还留着下学期的可能。';
 return {title,school,memory,life,work}
}
function personalActions80(x,log){
 const actions={},personal={};
 for(const d of log?[...x.logs,log]:x.logs){
  if(d.date<'2026-09-01'||d.date>'2027-08-31')continue;
  function add(id){
   const axis=d.practice813?.[id]?'study':acts[id]?.[4];if(!activityNames[axis])return;
   actions[id]=(actions[id]||0)+1;personal[axis]=(personal[axis]||0)+1
  }
  d.keys?.forEach((id,i)=>{if(['M','R'].includes(d.intent?.[i])&&!(i===5&&d.night76?.id==='empty'))add(id)});
  if(d.late75)add(d.late75)
 }
 return {personal,count:(...keys)=>keys.reduce((n,k)=>n+(actions[k]||0),0)}
}
function editorial80(x){
 if(x.id!=='sep'||x.annual||x.date>'2027-08-31')return '';
 const n=personalActions80(x).count('press','column');
 return '<div class="caNotice"><b>校报头版 · 采写与约稿 '+n+' / 6 次</b><br>大一两学期各修满 10 学分、必修全过、课程均分至少 75，「新闻」达到 65。亲自安排或用模板完成校报采写、专栏约稿共 6 次，八月底结算。</div>'
}
// A semester owns its assignments. An older in-progress save starts where it is
// resumed, without inventing missed assignments in the weeks that preceded it.
function firstHomeworkDay9(x){
 const live=x.flow;
 if(!live)return x.date;
 const periods=hasExtendedDay(x)?periods821:periods75;
 return periods.some(i=>!slotDone(x,i)&&!lockedStory(x,x.date,i))?x.date:shift(x.date)
}
function homeworkWeek(x,date=x.date){
 const term=x.campus?.current;
 if(!term||date>term.end||x.date>term.end)return null;
 const start=weekStart5(date),old=term.work9?.weeks?.[start];
 if(old)return {...old};
 const since=term.work9?.since||firstHomeworkDay9(x);
 const days=weekDays5(date).filter(d=>d>=since&&d>=term.start&&d<=term.end&&!off75(d));
 return days.length?{start,target:Math.min(3,days.length),due:days.at(-1),done:0,quality:0,closed:false}:null
}
function homeworkLedger9(x){
 const t=x.campus?.current;
 if(!t||x.date<t.start||x.date>t.end)return null;
 const book=t.work9??={since:firstHomeworkDay9(x),weeks:{}};
 const row=homeworkWeek(x);
 return row?(book.weeks[row.start]??=row):null
}
function academicTier9(grade){
 return Number.isInteger(grade)?clamp(grade,0,4):2
}
function recordHomework9(x,log,grade){
 const w=homeworkLedger9(x);
 if(!w||w.closed||off75(x.date))return;
 // Every completed study period counts. Repeating extra tasks still trains
 // skills but cannot erase earlier misses or farm term score bonuses.
 if(w.done<w.target){
  w.done++;w.quality+=academicTier9(grade);
  log.notes.push('本周专业作业 '+w.done+'/'+w.target+(w.done===w.target?' · 已交齐。':' · '+md(w.due)+' 截止。'))
 }else log.notes.push('本周作业已齐，这节用来打磨稿件。');
 return w.done
}
function settleHomework9(x,log){
 const w=homeworkLedger9(x);
 if(!w||w.closed||x.date<w.due)return;
 w.closed=true;
 const missing=w.target-w.done;
 if(missing)log.notes.push('本周专业作业缺 '+missing+' 次，计入主修成绩。');
 log.homework9={done:w.done,target:w.target,missing}
}
function homeworkSummary9(t){
 let done=0,target=0,quality=0;
 for(const w of Object.values(t.work9?.weeks||{})){
  if(!w?.closed)continue;
  done+=w.done;target+=w.target;quality+=w.quality
 }
 const missed=target-done,penalty=Math.min(18,missed);
 const bonus=target?Math.round(quality/(2*target)):0;
 return {done,target,missed,bonus,penalty,delta:bonus-penalty}
}
function homeworkCaption9(h){
 return h?.target?'专业作业 '+h.done+'/'+h.target+' · 质量加 '+h.bonus+' 分 · 缺交扣 '+h.penalty+' 分，计入各门主修。':''
}
// Work on a snapshot. Count previously booked sessions independently of free
// spaces so pressing the button again never creates duplicate assignments.
function homeworkBooking9(x,w,plans,collect=false){
 let queued=0;
 const slots=[];
 if(!plans)return {queued,slots};
 weekDays5(w.start).forEach((d,j)=>{
  if(d<x.date||d>w.due||off75(d))return;
  const day=plans[j],today=d===x.date;
  if(!day)return;
  const windows=hasExtendedDay(x,d)?periods821:periods75;
  const row=collect?{d,existing:0,open:[],source:today?day:weekRaw(d)}:null;
  const blocked=collect?new Set(dayCards(d).map(storyHour)):null;
  const ctx=collect?pickerState(d,day):null;
  for(const i of windows){
   const p=day[i];
   if(!p||today&&slotDone(x,i)||lockedStory(x,d,i))continue;
   if(d==='2026-09-23'&&x.vn?.booked&&x.vn.slot===i)continue;
   if(p.id==='homework9'&&(!p.fixed||['skip','leave'].includes(p.mode))){
    queued++;if(row)row.existing++;
    continue
   }
   if(!row||blocked.has(i)||p.id!=='idle75'||p.fixed||p.manual||p.repeat||p.meet||p.trip||p.text||p.project813)continue;
   if(today&&!canEditSlot(x,i)||campusAt(x,d,i)||!allowed(ctx,'homework9',i))continue;
   // A projected fallback or a future course may hide a real booked activity.
   const raw=row.source[i];
   if(!raw||raw.fixed||raw.manual||raw.text||raw.meet||raw.trip||raw.project813||raw.repeat||raw.id!=='idle75')continue;
   if(!today&&!raw.autoFill&&!raw.infill)continue;
   row.open.push(i)
  }
  if(!row)return;
  if(today)row.existing+=(x.flow?.log?.keys||[]).filter(k=>k==='homework9').length;
  row.open.forEach((i,k)=>slots.push({d,i,source:row.source,priority:row.existing+k}))
 });
 slots.sort((a,b)=>a.priority-b.priority||a.d.localeCompare(b.d));
 return {queued,slots}
}
function fillHomework9(){
 if(page!==8||!weekFocus)return;
 const w=homeworkWeek(s,weekFocus);
 if(!w||w.closed)return toast('本周没有待交作业');
 const {queued,slots}=homeworkBooking9(s,w,weekDays5(weekFocus).map(weekPlan),true);
 const need=w.target-w.done-queued;
 if(need<=0)return toast('本周作业已排够');
 const chosen=slots.slice(0,need);
 if(!chosen.length)return toast('没有可用的空档，请先调整日程');
 for(const {d,i,source} of chosen){
  source[i]={id:'homework9',manual:true};
  if(d!==s.date)(s.planned??={})[d]=source
 }
 draw();
 toast('已补排 '+chosen.length+' 次作业'+(chosen.length<need?'，还差 '+(need-chosen.length)+' 个空档':''))
}
function homeworkCard9(x,date=x.date,plans){
 const w=homeworkWeek(x,date);
 if(!w)return '';
 const todo=Math.max(0,w.target-w.done);
 const {queued}=homeworkBooking9(x,w,plans);
 const label=!todo?'已交齐':w.closed?'缺交 '+todo+' 次':(queued?'已排 '+queued+' 次 · ':'')+md(w.due)+' 截止';
 const fill=plans&&todo>queued&&!w.closed?'<button type="button" class="caFill9" onclick="fillHomework9()">补排作业</button>':'';
 return '<div class="caWork9'+(!todo?' ready':w.due===x.date?' due':'')+'"><div class="caWorkMain9"><div><b>专业作业 '+w.done+' / '+w.target+'</b><small>'+label+'</small></div><div class="caWorkBar9" role="progressbar" aria-label="专业作业" aria-valuemin="0" aria-valuemax="'+w.target+'" aria-valuenow="'+w.done+'">'+Array.from({length:w.target},(_,i)=>'<i class="'+(i<w.done?'filled':i<w.done+queued?'planned':'')+'"></i>').join('')+'</div></div>'+fill+'</div>'
}

function campusGrade(s,t,id){
 const e=courseFor78(t,id),r=campusRecord(t,id),went=r.attend+r.late+r.early;
 const ratio=r.total?attendance80(r):0;
 const row={id,attended:went,total:r.total,late:r.late,early:r.early,leave:r.leave,skip:r.skip,earned:0};
 if(e.kind==='club'){
  row.rating=t.quit.includes(id)?'已退社':!r.total?'未活动':ratio>=.8&&went>=6?'核心成员':ratio>=.6?'积极成员':went?'偶尔参与':'尚未参加';
  return row;
 }
 const bonus=wornBonus(s),study=clamp(forecast79(s,'study')+(bonus.study||0));
 const skillMap=t.legacy78?{
  news:['live'],writing:['edit'],field:['photo'],photo:['photo'],psych:['biz'],
  nutrition:['taste'],drama:['camera'],kitchen:['cook'],cutting:['edit']
 }:{
  news:['newsStudy'],writing:['writingSkill','interview'],editing:['editing'],comment:['writingSkill'],
  avlang:['avLang'],photo:['photo'],fusion:['editing','edit'],pe:['sport'],feature:['writingSkill'],
  shortvideo:['edit','camera'],photopractice:['photo'],newmedia:['pr','camera'],pr:['pr'],
  psych:['psychSkill'],hosting:['expression','camera']
 };
 const fields=skillMap[id]||[];
 const practice=fields.length?total(fields.map(k=>k==='sport'?clamp(forecast79(s,'sport')+(bonus.sport||0)):clamp((s[k]||0)*10)))/fields.length:0;
 const foundation=t.legacy78?study*.18:(study+clamp(forecast79(s,'knowledge')||0))*.09;
 const academic=48*ratio+foundation+s.discipline*.07+(s.major??0)*.11+practice*.16;
 const prior=48*ratio+study*.23+s.discipline*.10+practice*.19;
 row.coursework9=e.kind==='required'?homeworkSummary9(t).delta:0;
 row.performance9=r.total?clamp(Math.round((r.quality9||0)/r.total),-4,4):0;
 const score=clamp(Math.round(t.usesMajor?academic:Math.max(academic,prior))+row.performance9+row.coursework9);
 row.score=!r.total?null:ratio<.5?Math.min(59,score):score;
 if(row.score>=60)row.earned=e.credits;
 return row;
}
function campusEnd(s,log){
 settleHomework9(s,log);
 const c=s.campus,t=c?.current;
 if(!t||s.date!==t.end||c.history.some(h=>h.key===t.key))return;
 const rows=[...t.ids,...t.quit].map(id=>campusGrade(s,t,id));
 const courses=rows.filter(r=>r.score!==undefined),clubs=rows.filter(r=>r.rating);
 const earned=total(courses.map(r=>r.earned)),possible=campusCredits(t.ids),attended=total(courses.map(r=>r.attended)),held=total(courses.map(r=>r.total));
 const report={key:t.key,label:t.label,legacy78:!!t.legacy78,start:t.start,end:t.end,earned,possible,attended,held,rows,stories:[...t.stories],homework9:homeworkSummary9(t)};
 c.credits+=earned;c.history.push(report);c.history=c.history.slice(-24);
 const short=held&&earned<campusMin&&courses.some(r=>r.score!==null&&r.score<60);
 if(short)fx(s,{study:-2,wang:-1});
 else if(earned>=campusMin)fx(s,{study:1,mood:2});
 const core=clubs.filter(r=>r.rating==='核心成员');
 if(core.length)fx(s,{fame:core.length});
 log.termReport=t.label+'学期取得 '+earned+'/'+possible+' 学分，出勤 '+attended+'/'+held+' 次。'+(short?'学分不足，王老师约你一起复盘。':'')+clubs.map(r=>campusCatalog[r.id].name+' · '+r.rating).join('，');
 log.notes.push(log.termReport);
 return report;
}

// The registration draft stays local to the dialog. Closing it cancels the edits.
let campusDraft=null;
function campusPreviewOverlap(s,t,ids){
 const preview={campus:{current:{start:s.date,end:t.end,ids,placements:campusDraft?.placements}}};
 const days={...s.planned,[s.date]:s.plan};
 const clashes=[];
 for(const d of Object.keys(days).sort()){
  if(d<s.date||d>t.end||!Array.isArray(days[d]))continue;
  for(const i of periods821){
   const one=days[d][i],p=one?.fixed?one.spare:one;
   if(!p||p.infill||p.autoFill||!(s.planned?.[d]||p.text||p.manual||p.meet))continue;
   const e=campusAt(preview,d,i);
   if(e)clashes.push(md(d)+'的「'+(p.text||acts[p.id]?.[0]||'预排')+'」与'+e.name+'冲突');
  }
 }
 return clashes.length?'<div class="caNotice">'+esc(clashes[0])+'。共有 '+clashes.length+' 项原安排与课表重叠。确认后默认按课表进行，到当天可点固定时段，请假并沿用原安排。</div>':'';
}
function campusPanel(view=''){
 if(guidePhase(s)==='meeting')return goDay();
 if(guidePhase(s)==='courses')return guideShow();
 const c=campusEnsure(s),t=campusTerm(s.date),need=campusNeeds(s);
 const edit=!!t&&campusEditable(s)&&(need||view==='edit');
 let electives=[],clubs=[];
 if(!need&&t){
  electives=c.current.ids.filter(k=>campusElectives.includes(k));clubs=[...c.clubs];
 }else if(t&&!campusEnrollmentOpen(s,t))clubs=[...c.clubs];
 campusDraft={edit,electives,clubs,term:t,view:view==='history'||!t?'history':'week',date:s.date,placements:need?fitPlacements78([...campusRequired,...clubs]):{...c.current?.placements}};
 guideRestore(campusDraft);campusRender();
}
function campusTab(view){
 campusDraft.view=view==='clubs'?'week':view;campusRender();
}
function campusSuggest(){
 const d=campusDraft;
 if(!d?.edit)return;
 for(const id of campusRecommendation(s).electives){
  if(d.electives.length>=minElectives78)break;
  if(!d.electives.includes(id))d.electives.push(id)
 }
 d.placements=fitPlacements78([...campusRequired,...d.clubs,...d.electives],d.placements);
 campusTab('week');
}
function campusConfirm(){
 const d=campusDraft;
 if(!d?.edit||s.date!==d.date)return;
 const guided=guidePhase(s)==='enroll';
 if(!campusEnroll(s,d.electives,d.clubs))return toast('请检查学分及时间冲突');
 campusDraft=null;if(guided)return guideEnrolled();campusChanged();
}
function campusResign(id){
 if(!s.campus?.clubs.includes(id))return;
 ask('退出'+campusCatalog[id].name,'退社后这个时段恢复自由，已参加的活动仍会保留。退出后无法重新加入。',()=>{
  if(campusDrop(s,id))campusChanged();
 });
}
// Course cards describe the direction of practice. Reports keep exact results.
function campusDirection(key,value){
 if(!Number.isFinite(value)||!value)return '';
 const tone=key==='stress'?(value>0?' class="caStrain"':' class="caRelief"'):'';
 return '<span'+tone+'>'+statLabels[key]+(value>0?'↑':'↓')+'</span>'
}
function campusGains(e,details=false){
 if(e.kind!=='club')return '';
 const keys=Object.keys(e.effect);
 const focus=keys.filter(k=>k!=='stress').slice(0,2);
 const quote=classEffects(s,e);
 const shown=[...focus.filter(k=>!isSlow(k)),...training79,'stress'];
 return '<span class="caGains">'+shown.map(k=>campusDirection(k,quote[k])).join('')+'</span>'
}
function campusWorkload(ids){
 const effects=ids.map(id=>classEffects(s,campusCatalog[id]));
 const sum=k=>precise(total(effects.map(x=>x[k]||0)));
 return '<div class="caBudget"><small>每周满勤</small>'+campusDirection('major',sum('major'))+campusDirection('stress',sum('stress'))+'</div>'
}
function campusRow(id,progress=false){
 const e=placedCourse78(s.campus.current,id),r=progress?campusRecord(s.campus.current,id):null;
 const estimated9=e.credits&&r?.total?campusGrade(s,s.campus.current,id).score:null;
 const note=r?(r.total?'到场 '+(r.attend+r.late+r.early)+'/'+r.total+' 次'+(r.skip?' · 缺席 '+r.skip:'')+(r.leave?' · 请假 '+r.leave:'')+(r.late?' · 迟到 '+r.late:'')+(r.early?' · 早退 '+r.early:''):'尚未开始'):'主修 · 2 学分';
 return '<div class="caRow"><span>'+campusWhen(e)+'</span><div><b>'+e.name+'</b> <small>'+e.place+'</small><small>'+note+'</small>'+(estimated9!==null?'<small class="'+(estimated9<60?'down':'')+'">当前预估 '+estimated9+' 分</small>':'')+(e.credits&&r?.total?'<small class="'+(attendance80(r)<.7?'down':'')+'">折算出勤 '+Math.floor(100*attendance80(r)+1e-7)+'%'+(attendance80(r)<.5?' · 不足一半，结课时无法及格':attendance80(r)<.7?' · 留意出勤':'')+'</small>':'')+campusGains(e,true)+'</div>'+
 (e.kind==='club'?'<button class="btn" onclick="campusResign(\''+id+'\')">退社</button>':'')+'</div>';
}
function campusScheduleGrid(ids){
 const edit=campusDraft?.edit,term=edit?campusDraft:s.campus.current;
 const place=k=>coursePlace(term,k);
 const covered=new Set();
 for(const k of ids){const p=place(k);if(p.span===2){const i=periods821.indexOf(p.slot);if(i>=0&&i<periods821.length-1)covered.add(p.day+'-'+periods821[i+1]);}}
 const slots=classPeriods78;
 let html='<div class="wkGrid" style="margin:8px 0;grid-template-columns:42px repeat(5,minmax(0,1fr))">';
 html+='<span class="wkMonday" style="grid-column:1;grid-row:1">'+icon('clock',16)+'</span>';
 for(let d=1;d<=5;d++)html+='<span class="wkDate" style="grid-column:'+(d+1)+';grid-row:1"><small>周'+'一二三四五'[d-1]+'</small></span>';
 slots.forEach((slot,ri)=>{
  const row=ri+2;
  html+='<span class="wkTime" style="grid-column:1;grid-row:'+row+'">'+label821(slot)+'<small>'+time821(slot)+'</small></span>';
  for(let day=1;day<=5;day++){
   if(covered.has(day+'-'+slot))continue;
   let e=null;for(const k of ids){const p=place(k);if(p.day===day&&p.slot===slot){e=courseFor78(term,k);break;}}
   const isSpan=e&&place(e.id).span===2,col=day+1;
   const pos='grid-column:'+col+';grid-row:'+row+(isSpan?' / span 2':'');
   if(!e){
    html+=edit?'<button class="wkCell free" style="'+pos+'" onclick="campusPickSlot('+day+','+slot+')">'+icon('plus',17)+'</button>':'<button class="wkCell free" style="'+pos+'" disabled>·</button>';
   }else{
    html+='<button class="wkCell '+e.kind+'" style="'+pos+'" '+(edit&&e.kind!=='required'?'onclick="campusRemove(\''+e.id+'\')"':'disabled')+'>'+e.name+'</button>';
   }
  }
 });
 return html+'</div><div class="caLegend"><span class="required">主修</span><span class="elective">选修</span>'+(edit?'<small>点 + 选课，点选修可取消</small>':'')+'</div>';
}
function campusRemove(id){
 const d=campusDraft;if(!d?.edit)return;
 const i=d.electives.indexOf(id);if(i>=0)d.electives.splice(i,1);
 const j=d.clubs.indexOf(id);if(j>=0)d.clubs.splice(j,1);
 if(d.placements)delete d.placements[id];
 campusRender(true);
}
function campusPickSlot(day,slot){
 const d=campusDraft;if(!d?.edit)return;
 const taken=new Set([...campusRequired,...d.electives,...d.clubs]);
 const avail=campusElectives.filter(id=>!taken.has(id)&&fitsCourse78(id,[...taken],{...d.placements,[id]:{day,slot}}));
 if(!avail.length)return toast('此处无可选课程，连堂课需要连续两个空档');
 const list=avail.map(id=>{const e=campusCatalog[id];return '<button class="tile" onclick="campusPlace(\''+id+'\','+day+','+slot+')"><strong>'+e.name+(e.span===2?' · 连堂':'')+'</strong><small>'+e.desc+'</small></button>';}).join('');
 modal('选择选修','<small>周'+'日一二三四五六'[day]+' · '+label821(slot)+'</small><div class="stack">'+list+'</div>');
}
function campusPlace(id,day,slot){
 const d=campusDraft;if(!d?.edit||!campusElectives.includes(id))return;
 const ids=[...campusRequired,...d.electives.filter(k=>k!==id),...d.clubs];
 const test={...d.placements,[id]:{day,slot}};
 if(!fitsCourse78(id,ids,test))return toast('此处无法排课，连堂课需要连续两个空档');
 if(!d.placements)d.placements={};
 d.placements[id]={day,slot};
 if(!d.electives.includes(id))d.electives.push(id);
 closeModal();campusRender(true);
}
function campusReport(h,open){
 const courses=h.rows.filter(r=>courseFor78(h,r.id)?.credits),clubs=h.rows.filter(r=>campusClubs.includes(r.id));
 return '<details '+(open?'open':'')+'><summary>'+esc(h.label)+' · '+h.earned+'/'+h.possible+' 学分</summary>'+
 '<small>'+md(h.start)+' 至 '+md(h.end)+' · 课程出勤 '+h.attended+'/'+h.held+' 次</small>'+
 (h.homework9?.target?'<small>'+homeworkCaption9(h.homework9)+'</small>':'')+
 '<table class="data"><thead><tr><th>课程</th><th>出勤</th><th>成绩</th><th>学分</th></tr></thead><tbody>'+
 courses.map(r=>'<tr><td>'+courseFor78(h,r.id).name+'</td><td>'+r.attended+'/'+r.total+'</td><td class="'+(r.score===null?'muted':r.earned?'up':'down')+'">'+(r.score??(r.total?'旧档缺分':'未开课'))+'</td><td>'+r.earned+'</td></tr>').join('')+'</tbody></table>'+
 clubs.map(r=>'<div class="caResult"><b>'+campusCatalog[r.id].name+'</b><small>'+r.attended+'/'+r.total+' 次 · '+esc(r.rating)+'</small></div>').join('')+
 (h.stories.length?'<div class="caStories">'+h.stories.map(esc).join('　/　')+'</div>':'')+'</details>';
}
function campusTranscript(c){
 const work=c.current&&!c.history.some(h=>h.key===c.current.key)?homeworkSummary9(c.current):null;
 return homeworkCard9(s)+(work?.target?'<small>已结算 · '+homeworkCaption9(work)+'</small>':'')+'<div class="caSub"><b>累计取得 '+c.credits+' 学分</b><small>每学期目标 '+campusMin+' 学分</small></div>'+
 (c.history.length?c.history.slice().reverse().map((h,i)=>campusReport(h,i===0)).join(''):'<div class="caNotice">本学期还没有成绩单。秋季在 1 月 15 日结算，春季在 6 月 30 日结算。</div>')+
 editorial80(s)+'<small>每门课满分 100 分，满 60 分取得学分。出勤占 48 分、智力与学识各 9 分、自律 7 分、新闻 11 分、对应技能或运动 16 分。旧课表沿用原评分。课堂表现最多增减 4 分。迟到、早退折算 65%，请假 25%，缺席 0%，出勤不足一半最高 59 分。只统计选课后开过的课。</small><small>每周完成 3 次专业作业，遇短周按上课日数折算。每缺一次，各门主修扣 1 分，每学期最多扣 18 分。作业质量另加 0 至 2 分，选修不受作业影响。</small>';
}
function campusRender(keep=false){
 const d=campusDraft,c=s.campus,t=d.term,ids=d.edit?[...campusRequired,...d.electives,...d.clubs]:(c.current?.ids||[]),credits=campusCredits(ids);
 const tabs=!t?[]:d.edit?[['week','选课'],['history','成绩单']]:[['week','周课表'],['history','成绩单']];
 const scroll=keep?dlg.scrollTop:0;
 const focus=keep?document.activeElement?.getAttribute?.('onclick'):null;
 const nav=t?'<div class="caTabs">'+tabs.map(([k,n])=>'<button aria-pressed="'+(k===d.view)+'" onclick="campusTab(\''+k+'\')">'+n+'</button>').join('')+'</div>':'';
 const termText=t?t.label+'学期 · '+md(t.start)+' 至 '+md(t.end):campusLabel(s).split(' · ')[0]+'期间没有固定课表';
 const aside=t?(d.edit?(t.start<s.date?'按今天起的实际出勤结算，之前的日程不补记缺勤。':''):'周末、元旦、五一前三天、国庆前七天及寒暑假停课。'):s.date.slice(5,7)<='02'?'3 月 1 日开放春季选课。':'9 月 1 日开放秋季选课。';
 let body='',footer='';
 if(d.view==='week'){
  body=campusScheduleGrid(ids)+(d.edit?'':homeworkCard9(s));
  if(d.edit){
   body+=campusPreviewOverlap(s,t,ids);
   body+='<div class="caNotice">每学期至少选两门选修，期末修满 10 学分。确认后按周重复，周末和假期停课。每周完成 3 次专业作业，每缺一次各门主修扣 1 分。单科不足 60 分或折算出勤不足一半，无法取得学分。<br>'+(guidePhase(s)?'继续下午的日程前可调整。':'确认当天开始日程前可调整。')+'</div>';
  }else{
   const active=c.current,sorted=ids.slice().sort((a,b)=>{
    const x=coursePlace(active,a),y=coursePlace(active,b);
    return x.day-y.day||classPeriods78.indexOf(x.slot)-classPeriods78.indexOf(y.slot)
   });
   body+='<div class="caSub"><b>本学期出勤</b><small>在修 '+credits+' 学分</small></div><div>'+sorted.map(k=>campusRow(k,true)).join('')+'</div>'+
   (active.stories.length?'<div class="caStories">'+active.stories.map(esc).join('　/　')+'</div>':'')+
   (campusEditable(s)?'<button class="btn" onclick="campusPanel(\'edit\')">调整报名</button>':'');
  }
 }else body=campusTranscript(c);
 if(d.edit){
  const missing=Math.max(0,minElectives78-d.electives.length);
  const back=d.view!=='week',ready=!missing&&credits>=campusMin;
  const label=back?'返回选课':ready?'确认课表':'推荐搭配';
  const fn=back?"campusTab('week')":ready?'campusConfirm()':'campusSuggest()';
  footer='<div class="caFoot"><div aria-live="polite"><b>'+credits+' 学分</b><small>'+(missing?'还差 '+missing+' 门选修':'已选 '+d.electives.length+' 门选修')+'</small></div>'+
   '<button class="btn main" onclick="'+fn+'">'+label+icon('right',17)+'</button></div>';
 }
 modal(d.edit?'学期选课':'校园课表','<section class="caPanel"><div class="caHead"><strong>'+icon('calendar',18)+termText+'</strong>'+(aside?'<small>'+aside+'</small>':'')+'</div>'+nav+guideCampusHint(d,credits)+body+footer+'</section>',true);
 if(keep){
  dlg.scrollTop=scroll;
  if(focus)[...dlg.querySelectorAll('button')].find(el=>el.getAttribute('onclick')===focus)?.focus({preventScroll:true});
 }
}

;
// Six moments a day. Offers are data, including their text, so a suspended
// decision reads identically after reload. No calls to the simulation RNG.
function scHash(x){
 let h=313;
 for(let n=0;n<x.length;n++)h=Math.imul(h^x.charCodeAt(n),16777619);
 return h>>>0;
}
function scReserved(s,i){
 return s.plan[i]?.id==='checkin'||(s.flags.renew&&
  ((s.date==='2027-06-04'&&i===3)||(s.date==='2027-06-07'&&i===5)));
}
function scPlanName(p){
 return p?.fixed&&p.mode!=='skip'&&p.mode!=='leave'?p.fixed.name:p?.text||acts[p?.id]?.[0]||'原计划';
}
function sceneChoiceOK(s,c){
 if(!c||typeof c.label!=='string'||typeof c.text!=='string')return false;
 if(c.keep)return true;
 if(c.cost>0&&s.cash<c.cost)return false;
 if(c.target==null)return true;
 const i=c.target,p=s.plan[i];
 return Number.isInteger(i)&&i>=(s.flow?.i||0)&&i<6&&!!p&&!scReserved(s,i)&&
  !!acts[c.action]&&allowed(s,c.action,i)&&
  (p.fixed?.id||'')===c.fixed;
}
function sceneOffer(s,day){
 if(vnIsTrial(s,day.i)||s.plan[day.i]?.trip||day.i===0||day.i===2)return null;
 const i=day.i, p=s.plan[i],d=s.date,m=s.moments||{},seen=m.seen||{};
 if(!p||s.noon||d==='2026-09-01'||scReserved(s,i)||s.pending||
    (m.last&&shift(m.last,2)>d)||s.decisions.at(-1)?.date===d)return null;
 const age=m.last?(utc(d)-utc(m.last))/DAY:999;
 // Prefer a real timetable conflict. If that is far away, interrupt a free
 // period instead. Cooldowns are in calendar days, independent of speed.
 const commitments=s.plan.map((x,j)=>j<6&&x?.fixed&&(!x.mode||x.mode==='attend')&&!scReserved(s,j)?j:-1).filter(j=>j>=0);
 const seed=scHash(d+'|'+s.id);
 const due=Array.isArray(m.mail)?m.mail.find(t=>t.due<=d&&(!seen[t.id]||shift(seen[t.id],90)<=d)):null;
 if(!due&&s.stress>=85&&acts[p.id]?.[5]>0&&!p.fixed&&!p.meet&&p.id!=='consult'&&!lockedStory(s,d,i)&&
    (!seen.pressure||shift(seen.pressure,5)<=d)){
  const source=scPlanName(p);
  return {id:'moment_pressure',slot:i,source,title:'在门口停了半分钟',place:acts[p.id][1],
   body:'本来该去「'+source+'」，你却在楼梯口站了一会儿，连着看了三遍时间。雨眠发来消息，「要不要下来坐坐？」',
   choices:[{label:'去树下坐坐，今天少做一件事',text:'你把手机放进包里，听雨眠说起最近在看的漫画。',axis:'enjoy',target:i,action:'quiet',fixed:'',change:(day.extended821?label821(i):slots[i])+' · 改为静心听歌',effects:{mian:1,mood:2}},
    {label:'请雨眠帮忙理清头绪',text:'你们在便签上写下最要紧的两件事。再看那张清单，心里安定了些。',axis:'friends',effects:{stress:-7,mian:1}},
    {label:'按原计划进行',text:'你把清单折好收进口袋，先把眼前的事情做完。',keep:true}]}
 }
 if(!due&&age<3&&seed%5===0)return null;
 let target=commitments.length&&seed%4!==0&&!due?commitments[seed%commitments.length]:[1,2,3,4,5][(seed>>>5)%5];
 if(scReserved(s,target))target=2;
 if(i!==target)return null;
 const f=p.fixed,regular=f&&(!p.mode||p.mode==='attend'),club=f?.kind==='club',flags=s.flags;
 const prev=runKeys821(day.log.keys),source=scPlanName(p),pool=[];
 function side(label,text,axis,effects={},later=null){return {label,text,axis,effects,later}}
 function change(action,label,text,axis,effects={},later=null,slot=i){
  const dest=s.plan[slot];
  if(!dest||!dayPlanOK9(s,action,slot)||dest.trip||slot===0||slot===2||dest.id===action||slot<i||!acts[action]||!allowed(s,action,slot)||scReserved(s,slot))return null;
  if(slot!==i&&dest.fixed)return null;
  if(dest.fixed&&dest.mode&&dest.mode!=='attend')return null;
  const note=dest.fixed?(dest.fixed.kind==='club'?'缺席活动':'缺课'):'';
  return {...side(label,text,axis,effects,later),target:slot,action,cost:acts[action][2],
   fixed:dest.fixed?.id||'',change:(day.extended821?label821(slot):slots[slot])+' · '+scPlanName(dest)+' → '+acts[action][0]+(note?' · '+note:'')};
 }
 function add(id,title,body,options,keep,rank=0){
  if(seen[id]&&shift(seen[id],32)>d)return;
  const choices=options.filter(Boolean);
  if(!choices.some(c=>sceneChoiceOK(s,c)))return;
  choices.push({label:'按原计划进行',text:keep,keep:true});
  pool.push({id:'moment_'+id,title,body,slot:i,source,place:f?.place||acts[p.id]?.[1]||'',choices,rank});
 }
 // A promise can return on a later date even after saving and loading.
 if(due){
  if(due.id==='sound')add('sound','那段没录完的声音','雨眠发来一段粗剪。你上次替她录下的脚步声里，夹着一句「等等我」。她问你想怎么收尾。',[
   side('留下脚步，剪去陌生人的声音','雨眠把最后一拍留给那扇合上的门。片尾的收音栏里也添上了你的名字。','career',{edit:.24,mian:2}),
   change('talk','去找雨眠，自己补录那句话','你们约在图书馆外。这次换她走在前面，你在身后喊住她。','friends',{mian:3})
  ],'你给雨眠回了个电话，告诉她可以自己决定。',99);
  if(due.id==='ticket')add('ticket','留在柜台上的底片','照相馆来电。上次送洗的胶卷里有两个人并排站着，只拍到了影子。老板想把这张贴进橱窗。',[
   side('同意展出，只署两个人的名字','你把底片编号抄给可可。半小时后，她发来了自己和橱窗的合照。','friends',{ke:3,fame:.75,photo:.12}),
   side('请老板留两份冲印给你们','「这张给我，另一张给你。」可可把自己的那张夹进了手机壳里。','enjoy',{mood:4,ke:2})
  ],'你道了谢，请店里替你收好底片，等有空再去。',99);
  if(due.id==='soup'&&flags.met)add('soup','汤匙旁边的铅笔字','周予安寄来菜单的校样。你上次提议的那碗汤终于有了名字，他留了一行空白给你。',[
   side('写「记得趁热喝」','他发回一张刚打印出来的菜单。末尾多了个你画的小太阳。','love',{zhou:3,bond:1,taste:.12}),
   change('photo','把这道汤拍成今日菜单','你借来两张白卡纸。予安已经把最好看的碗留在靠窗的位置了。','study',{photo:.25,zhou:2})
  ],'「听老板的。」他笑着圈出那道汤，在旁边画了颗星。',99);
 }
 if(regular){
  const clash=club?'社团活动':'课';
  if(flags.met)add('zhou','还差一个试吃的人','周予安发来一张小馆的照片。「新熬的汤只够盛两碗，来得及过来吗？」你看了眼时间，正好撞上「'+source+'」。',[
   change('date','先去见予安，放掉这次'+clash,'你把地址发给他。「吃完陪我走一段吧，沿江那条路。」','love',{zhou:2,taste:.12},'soup'),
   side('照常去，让他把配方发来','你把「最后再加陈皮」写在便签背后。两分钟后，他发来一张照着改的汤方。','study',{zhou:1,cook:.11},'soup'),
   i<5?change('cook','先去'+(club?'社团活动':'上课')+'，约好晚上一起试','你发了句「汤先留着，晚点我来掌勺」。他回了个系围裙的表情。','love',{bond:.7},'soup',5):null
  ],'你发了张课表截图。予安说下回会提前一天问你。',4);
  if(club)add('backup','临时多出的一把钥匙','「'+source+'」的负责人临时有事，把活动室的钥匙递了过来。「今天能帮我带一次新人吗？」',[
   side('接过钥匙，让新人自己分组','你把椅子围成圈。刚才还不敢抬头的女生，第一个举手做了示范。','friends',{fame:1,stress:1}),
   side('请搭档一起带，把流程写在白板上','活动散场后，有人给你拍的白板照片补了一行「下次轮到我」。','career',{biz:.22,discipline:.42,stress:1})
  ],'你帮她找到了另一位熟悉场地的同学，自己照常参加。',5);
  if(!club)add('interview','窗边的旁听席','「'+source+'」开课前，前排同学问能不能临时和你搭档。她手里那页发言稿已经改得看不清了。',[
   side('合上发言稿，和她演练一遍','轮到她的时候，你在台下冲她点了点头。最后一段，她没有再低头看稿。','friends',{study:.42,stress:1}),
   side('把最难的问题写给她，先交换答案','她在你的答案上圈了一处小错误。你们同时伸手去拿橡皮。','study',{study:.68,discipline:.35})
  ],'你坐回原来的位置。她笑着向旁边的同学挥了挥手。',3);
  if(f.id==='photo'||f.id==='lens')add('double','今天只许拍一张','可可想把今天的外拍改成一场赌局。两人只能按一次快门，各自交出一个隔着玻璃的故事。',[
   side('跟可可一起拍橱窗，约好送洗','冲洗单上写着两个名字。可可刚把单子收起来，就开始猜谁会拍糊。','friends',{ke:2,photo:.16},'ticket'),
   side('试试只拍玻璃上的字','玻璃后面的人不停地走过。你等到那行字的影子刚好落进画框里。','study',{photo:.21,study:.4})
  ],'你按原定的练习做完一组镜头，把底片装回信封。',9);
  if(f.id==='kitchen'||f.id==='nutrition'||f.id==='food')add('bowl','最后半张食谱','试吃桌上只放着半张旧食谱，后半张被水打湿了。有人说是甜的，有人坚持应该加盐。',[
   side('分两份各试一次，让大家盲选','一桌人吵了半天，最后最受欢迎的是两碗对半混合的那份。','enjoy',{taste:.25,cook:.14,mood:2}),
   side('按食材的先后次序推一遍','你找到了那行被水泡开的字，竟然是「小火，耐心等」。','study',{cook:.27,discipline:.35})
  ],'你跟着原来的搭档完成记录。桌上的小碗一只只摞了起来。',9);
  if(['drama','dance','council','cutting','psych'].includes(f.id))add('voice','一段无人认领的旁白','小组缺一个人录开场白。雨眠发来一条语音，「我写的有点长，你先念给我听听？」',[
   side('亲自录一版，把开头改成一句问候','「你好，今天过得怎么样？」雨眠听完说，她想把这句放在最前面。','career',{camera:.24,live:.12,mian:2}),
   side('改用活动室门口的脚步声','你蹲在门边举着手机。脚步渐渐消失，走廊里留下一段回声。','friends',{edit:.18,mian:2},'sound')
  ],'你提议让每个人念一句，自己回去完成分内的部分。',8);
 }
 if(prev.includes('photo')||prev.includes('walk')||prev.includes('shoot'))add('glass','谁动了快门','你翻看早些时候的照片，店铺橱窗里有一小块模糊的倒影。可可认出那是自己，怂恿你把这张也冲出来。',[
  side('一起送去照相馆','你们把底片交给老板，约好谁都不许提前去看。','friends',{ke:2,mood:2},'ticket'),
  change('edit','留下这张，试着剪一段街角随拍','你打开素材库，把街道的声音拖到镜头前面。','career',{edit:.11})
 ],'你单独标了颗星，留到有空再和可可慢慢挑。',3);
 if((s.stress>=65||prev.includes('workout'))&&i>=2)add('legs','下楼还是上楼','刚走到楼梯口，若曦问你要不要去操场吹吹风。楼上的空调正好修好了，你突然很想找张椅子坐下。',[
  change('walk','拉着若曦慢慢走一圈','你跟她说好，今天谁也不许计步。','fit',{ruo:2,mood:1}),
  change(i===5?'home':'rest','先找个舒服的地方歇歇','你把手机调成静音。这一次，若曦回了个抱着枕头的小猫。','enjoy',{mood:2})
 ],'你约她下次再走，扶着楼梯慢慢回到了原来的路线。',4);
 if(prev.includes('class')||prev.includes('review'))add('paper','那页没记完的笔记','刚才的笔记落了两行。班群里有人贴了个版本，偏偏和你记得的不一样。',[
  change('review','回去核对一遍原始材料','你找到了原稿。两处不同的说法，原来讲的是相邻的两年。','study',{study:.44}),
  side('把两种说法和疑问发给同学','群里安静了几秒，接着跳出一张清晰的黑板照片。','friends',{study:.21})
 ],'你在页角折了一个小三角，决定等下次碰见老师再问。',3);
 if(flags.channel&&s.mian>=20)add('cut','多出来的一秒','雨眠发来两个片尾。一个停在招牌上，另一个多了一秒，能看见老板关灯后舒了口气。',[
  change('edit','帮她再剪一个版本','你们约好先把粗剪拿给老板看，决定权留给镜头里的人。','career',{mian:2,edit:.14}),
  side('留招牌，私下把另一版送给老板','半小时后，老板回了一条语音。「我女儿说，一眼就认出了我。」','friends',{mian:2,mood:2})
 ],'你把选择交还给剪辑的人。雨眠说，她想再想一个晚上。',2);
 if(flags.met&&i>=2)add('table','今天的汤有点薄','周予安问你，「试菜的客人说少了点什么。你上次说的那种香味，到底是什么？」',[
  change('cook','去厨房和他一起找味道','你让他留下一小锅清汤，等你过去再开火。','love',{zhou:2,cook:.12},'soup'),
  side('发一张陈皮的照片给他','他过了一会儿才回消息。「找到了，就在我妈的茶叶罐旁边。」','enjoy',{zhou:1,taste:.16},'soup')
 ],'你让他先别急着改，也许还得问问其他桌。',2);
 if(s.flags.dating&&i>=3)add('postcard','最后一班船的邮戳','码头今天有一台旧邮戳机。予安问，「想不想给明年的我们寄一张明信片？」',[
  change('date','在江边碰头，把收件人写成两个人','予安说他负责买邮票，你负责想第一句话。','love',{bond:.8,spark:1}),
  side('请他替你盖个章，信等见面再写','他把空白明信片拍给你看。收件人那一栏，两个名字已经靠在一起。','love',{trust:.6})
 ],'你问他能不能先把邮局的地址发来。有些话想留到明年讲。',2);
 if(i>=3&&s.ke>=25)add('lights','寝室群里的四个句号','可可在群里发了个句号。雨眠和若曦也跟着发了。你想起入学时定的暗号，谁都没安排就回 306 聚一聚。',[
  change('friends','把第四个句号补上','可可立刻发了张桌子的照片。四把椅子已经围好了。','friends',{ke:2,mian:1,ruo:1}),
  change('dinner','让大家先别坐下，一起出去吃','可可把四个人爱吃的菜写成了一张长长的纸条。','enjoy',{mood:2})
 ],'你回了一只挥手的小猫。可可说，下次轮到你发第一个句号。',2);
 if(s.cash<450&&!workLock813(s,'job'))add('shift','柜台后的一张便签','咖啡店临时空出一班。店长把排班表拍给你，「有空就来，忙的话我再问别人。」',[
  change('job','接下今天这一班','店长在你的名字旁边打了个勾，嘱咐你带上围裙。','career',{biz:.12}),
  side('转给也在找兼职的同学','同学很快接了班，给你发来一张画着爱心的收据。','friends',{mood:2})
 ],'你跟店长说今天有安排，约好下次提前一天联络。',2);
 if(s.mian>=10)add('steps','雨眠的三十秒','雨眠的短片缺一段走廊上的环境音。她说不用刻意找，手机录三十秒就够。',[
  side('替她录下门口的脚步声','你按下停止，听见录音末尾有人小声说了句话。雨眠要了原文件。','friends',{mian:2,edit:.11},'sound'),
  change('talk','约她一起去找合适的声音','她把两只耳机塞进背包，说这次让你当录音师。','friends',{mian:2})
 ],'你把常去的那条走廊位置发给她，继续忙手上的事。',1);
 if(i<5)add('seat','靠窗那张桌子','图书馆一楼今天有旧书交换。可可换回一册夹满剪报的相簿，问你要不要回寝室一起看看。',[
  change('friends','跟可可一起翻完相簿','你让她先别揭开最后一页，等你来一起看。','friends',{ke:2}),
  side('托她拍一张目录，课后慢慢找','目录上有个你熟悉的地名。可可帮你在旁边画了圈。','study',{study:.25})
 ],'你们约好下次带自己的旧书去换。');
 if(i>=3)add('lamp','谁还没睡','妈妈发来一张家里的照片。书桌上那盏总是接触不良的台灯，今天终于修好了。',[
  change('family','现在打电话回家','屏幕那边，爸爸举着螺丝刀得意地晃了两下。','friends',{mood:3}),
  side('回一张今天的照片','妈妈回了条语音，「这张好看，给我留原图。」','enjoy',{mood:2})
 ],'你给照片点了个赞，想等手里的事忙完再聊。');
 // Short campus and holiday alternatives keep the days between callbacks
 // distinct. No promise letter can be queued twice or repeat within 90 days.
 if(!regular&&i<4&&s.study<76)add('desk','午后借来的半张桌子','同学在自习室替你留了半张桌子。她带着上周没弄懂的几页资料，「我们一人查一半？」',[
  change('class','带上书，去自习室找她','你把桌子靠窗的那半边留给她。书页摊开，正好拼成一张完整的图。','study',{study:.5,discipline:.22}),
  side('把自己标过的那几页发给她','她回了一张用三种颜色画的图。你也跟着记下了一处易错的地方。','friends',{study:.22})
 ],'你谢过她的好意，让她把空位留给更需要的人。',1);
 if(!regular&&i>=3&&s.ruo>=12)add('relay','慢半拍的接力棒','若曦发来一小段跑步视频。「你看得出来吗？每到最后几步，我就开始看后面的人。」',[
  change('walk','去操场，陪她走一遍交棒的路线','她塞来一根卷起的报纸。没有计时器，只有脚步和一声很轻的「接住」。','fit',{ruo:2,sport:.2}),
  side('给她截下回头前的那个瞬间','她把你截的那张放大又缩小。「原来是我肩膀先动了。」','friends',{ruo:1,photo:.12})
 ],'你拜托若曦把视频先留着，等见面时一起看。',1);
 if(i>1&&!regular&&s.ke>=18)add('flavour','被撕掉价格的菜单','可可传来一页只剩菜名的菜单。「如果只能选一道，你会先点什么？」照片边缘露出她没擦干净的铅笔印。',[
  change('cafe','当面揭晓答案，换一家店坐坐','你把小票折好藏进掌心，约她猜猜今天谁先反悔。','friends',{ke:2,taste:.1}),
  side('先说自己的答案，再问她想吃什么','你们写下了同一道菜。可可说她这次真的没有偷看。','enjoy',{ke:1,mood:2})
 ],'你把菜单收进收藏夹，约好下次轮到你出题。',1);
 if(!regular&&i>=3&&s.stress<85)add('song','连廊尽头的观众','有人在连廊排练毕业短片，缺一个走远又回头的人。导演拿着场记板追了两步，问你愿不愿意试试。',[
  change('train','先和导演试录两句台词','台词只有一个「好」字。你试着说了三遍，最后一遍突然有了离别的味道。','career',{camera:.18,fame:.4}),
  side('借他们一双手，帮忙打一次板','「第一场，一次，开拍。」话音刚落，原本在聊天的几个人都安静下来。','friends',{mood:1})
 ],'你轻声道了谢，绕过收音杆，沿着连廊的另一侧离开。',1);
 if(!regular&&i>=2&&s.photo>=2)add('awning','一条窄窄的光','斜斜的亮光从门缝钻进来，刚好照到一封没拆开的信。这样的角度，一天里只有几分钟。',[
  change('photo','拿起相机，试试用信封做前景','你避开信封上的名字，拍下纸边那道窄窄的光。','study',{photo:.14}),
  side('用手指描着，画进手帐里','纸上的两根斜线，成了这一页最显眼的书签。','enjoy',{mood:2})
 ],'你没有碰那封信。推门走出去的时候，光也跟着挪了位置。',1);
 if(!regular&&i<=3&&s.lazy>54)add('alarm','五分钟之后再说','同一条提醒已经被推迟了三次。'+heroNick(s)+'把下巴搁在书包上，犹豫要不要先给自己一点空白。',[
  change('rest','再休息一会儿','她把手机调成静音，终于不用惦记那条提醒。','enjoy',{mood:1}),
  side('把要做的事拆成三小步','她在纸上划掉第一行。原来最难的只是把包打开。','study',{discipline:.4})
 ],heroNick(s)+'把手机塞进口袋，照着原定的安排出发。',1);
 add('wind','被风吹走的征稿启事','校园报栏上有一张快要掉下来的征稿启事。主题只有四个字，今天的风。',[
  change('photo','试着拍一张看不见的风','你挑了一条晾着床单的小路，等第一次快门。','study',{photo:.18}),
  side('写一句话发去编辑部','「今天的风把别人的故事送到了我鞋尖。」值班编辑回了个笑脸。','career',{fame:.42})
 ],'你把松掉的图钉按紧，带着包继续往前走。');
 if(!pool.length)return null;
 const best=Math.max(...pool.map(x=>x.rank)),opts=pool.filter(x=>x.rank===best);
 return opts[(seed>>>11)%opts.length];
}
function sceneAuto(s,day){
 const choices=day.offer.choices;
 const axes=s.growth.auto!==false?[s.goal,...s.inclination.active]:[];
 let best=-1,score=-Infinity;
 choices.forEach((c,j)=>{
  if(!sceneChoiceOK(s,c))return;
  // A temporary invitation may change a smart suggestion, never a class,
  // appointment, repeating template or personally reserved time under auto.
  const p=s.plan[c.target];
  if(p&&(p.fixed||p.manual||p.repeat||p.meet||day.reserved||s.routine||
   ['model','job','martShift','business','live','meeting','consult','shoot','brand'].includes(p.id)||
   (c.cost>0&&s.cash<c.cost+120)))return;
  const n=c.keep?0:axes[0]===c.axis?4:axes.includes(c.axis)?3:1;
  if(n>score){best=j;score=n}
 });
 return best;
}
function sceneResolve(s,day,index,auto=false){
 const offer=day.offer,c=offer?.choices?.[index];
 if(!sceneChoiceOK(s,c)||day.chosen||s.moments?.last===s.date)return '';
 if(c.target!=null){
  const p=s.plan[c.target],alt={id:c.action,manual:!auto};
  s.plan[c.target]=p.fixed?{...alt,fixed:p.fixed,mode:'skip',spare:p.spare}:alt;
 }
 // Actions themselves bill the player and update attendance when performed.
 const effects={};
 for(const [k,v] of Object.entries(c.effects||{}))
  if(Number.isFinite(v)&&(Object.hasOwn(names,k)||Object.hasOwn(skills,k)||Object.hasOwn(people,k)||['bond','trust','spark','stress','major'].includes(k)))
   effects[k]=k==='stress'?clamp(v,-12,12):clamp(v,-5,5);
 fx(s,applyScenePractice(s,effects));
 const id=offer.id.slice(7);
 const m=s.moments??={last:'',seen:{},mail:[]};m.seen??={};m.mail??=[];
 m.last=s.date;m.seen[id]=s.date;
 m.mail=m.mail.filter(item=>item.id!==id);
 if(['soup','ticket','sound'].includes(c.later)&&!m.mail.some(item=>item.id===c.later)&&
    (!m.seen[c.later]||shift(m.seen[c.later],90)<=s.date))
  m.mail.push({id:c.later,due:shift(s.date,3+scHash(offer.id+s.date)%5)});
 const text=c.text+(c.change?'\n'+c.change:'');
 const axis=c.axis||null;
 s.decisions.push({date:s.date,id:offer.id,title:offer.title,pick:c.label,text,auto,axis,goal:s.goal,
  matched:s.growth.auto!==false&&s.inclination.active.includes(axis),body:offer.body,where:offer.place,slot:day.i});
 day.log.notes.push((day.extended821?time821(day.i):clock[day.i])+' · '+offer.title+'，'+(c.change||c.label)+'。');
 return text;
}
// Individual beats are chosen independently from the simulation seed, with
// separate memories by activity. Changing playback speed never changes a day.
const scLines={
 martShift:['晴川便利店的门铃响了。知晴系好围裙，把零钱盘往前推了推。','冷柜门蒙着一层白雾。她擦出一小块，照着送货单清点牛奶。','知晴刚把饭团排好，学校那边就涌来一群下课的学生。'],
 proof:['一篇稿子里，南川湖有了三个名字。她给编辑圈出来，收到了三个捂脸的表情。','她对着采访录音改了一处引号，原来后半句是旁边卖花的阿姨说的。','校样发回来，自己改的那个字也跟着上了头版。'],
 transcribe:['把进度条往回拉了三次，终于听清了老店的名字。','采访里有一段长长的笑声。她在括号里端端正正地敲下了「众人笑」。','最后一句藏在关门声里。戴上耳机，才听清那声谢谢。'],
 stretch:['窗边刚好够铺一张瑜伽垫。她伸直胳膊，指尖碰到了晾着的衬衫。','她跟着视频慢慢转动肩膀。做完一组，脖子终于松快了。','收好垫子，她给自己倒了杯水，拉开了一点窗帘。'],
 journalLove:['她给这页起了个标题，叫「会让我多看一眼的瞬间」。第一行只写了四个字，认真听讲。','纸上列了好几条理想型，最后画了个圈，圈住了「一起笑」。','她想起路口那对共用一副耳机的情侣，在页脚画了两颗相连的小音符。'],
 press:['值班编辑划掉了第一段。她重新读了一遍，原来故事从第二段才开始。','校车换了站点。知晴在新旧站牌间跑了两趟，把等车的人也写进了稿子。','排版还剩两行，她把版面留给了门卫师傅的一句原话。'],
 seminar:['研讨室里只剩下白板笔的沙沙声。她站起来，把黑板两端的观点连在一起。','有人问了个她答不上来的问题。散场后，两个人留下来一起找答案。','每人只能带走一条结论。知晴把那张画满圈的便签夹在了书页里。'],
 improv:['同伴递来一个根本不存在的箱子。知晴双手去接，顺势被压得坐到了地上。','灯一亮，台上只有一把伞。三个人即兴演完了一整天的雨。','有人忽然忘了下一句。她学着后台的猫叫了一声，戏居然又接上了。'],
 retouch:['把照片放到两倍大，才看清玻璃里还映着另一个故事。','白平衡来回调了几次，终于找回记忆里那点黄昏的暖色。','差一点就把镜头边缘的小手裁掉了。知晴试着往左挪了半格。'],
 tutor:['学生把最难的那道题讲给她听，讲着讲着，自己先发现了漏掉的条件。','她画了两只分蛋糕的小熊。下课前，学生给每只熊都添了一顶帽子。','这回她没急着翻答案。两个人各用一种解法，最后在纸中央碰了头。'],
 assist:['知晴把反光板往下压了半寸。取景器里，模特的眼睛一下亮了。','影棚的布景换了三回。收工时，地上的彩色胶带拼成了一张小地图。','她第一次独自收好了整套灯架，没让一根电线打结。'],
 column:['编辑让她给稿子换一个能闻到味道的开头。她想起早市上那锅刚揭盖的粥。','她把最后一句念了两遍，删掉一个形容词，终于按下发送。','校样上贴着一张黄便签。编辑圈出了她写得最顺手的那一句。'],
 practice:['两边眉尾总差一点。知晴把镜子拿远，决定先放下眉笔。','她在窗边和走廊各照了一次镜子，原来同一抹腮红也会变颜色。','抽屉里压着一张旧妆容笔记。她在旁边补了今天试出的配色。'],
 thrift:['在长长的衣架尽头，她发现一条没人注意的丝巾，正好能给素色衬衫收个尾。','把袖口挽两折，再系上细腰带。镜子里那件大外套忽然有了新样子。','知晴用同一件背心试了三套搭配，把最意外的那套拍下来。'],
 danceFit:['她对着落地镜数了四遍拍子，最后一次终于没再低头看脚。','转身时发圈掉了。知晴索性披着头发把剩下的动作跳完。','练到鞋底发热，那个总抢半拍的转身终于踩准了。'],
 swim:['第一趟只顾着追前面的人。再蹬池壁时，她慢下来，专心数自己的呼吸。','耳朵没进水里，岸上的声音都远了。池底那条蓝线一直伸到指尖。','换气时瞥见顶窗的一小片天。她伸出手，水面碎成一片细光。'],
 quiet:['把手机翻过去，闭上眼睛，直到耳机里的最后一点余音散掉。','知晴听见一段平时没留意过的和声，手指跟着在膝盖上轻轻敲了几下。','窗帘被风鼓起来。今天这首歌，她从头到尾都没碰进度条。'],
 garden:['浇到最后一盆，若曦拨开叶子，露出一颗还没变红的小番茄。','若曦扶正被风吹歪的竹签，知晴给新长出的枝条让了一点位置。','薄荷的气味沾在指尖。两个人把空水壶放好，站在天台上吹了会儿风。'],
 volunteer:['她推着还书车穿过书架，把一本借了三个月的书放回它原来的位置。','有人只记得封面有一只蓝鲸。两个人找了三排书架，终于对上了。','从书缝里掉出一张旧明信片。知晴把它送到了服务台的失物盒里。'],
 bake:['她在烤盘上给两种配方各留了一半位置，出炉时先看了看饼干边缘的颜色。','计时器还没响，黄油香已经飘到了门口。知晴在配方旁记下了这一分钟。','第一块切得有点歪。她把切面举到灯下，仔细看了看里面的小气孔。'],
 letter:['写到「今天路过小馆」就停了笔。知晴想了想，在空白处画了个冒热气的碗。','开头改了三遍，最后只留下两个字，「予安」。后面的话一下就顺了。','她把纸折成刚好能塞进口袋的大小，想象他展开时会先看到哪一句。'],
 sunrise:['扣好最后一颗扣子。书桌上只剩一小块被阳光晒热的地方。','水龙头刚拧开，镜子里的人先打了个哈欠。','挑了条发圈扎在手腕上，备用的那支笔也塞进了侧袋。','从书包里翻出一张旧车票，夹回了今天要用的本子。','洗完脸，窗外已经传来第一趟校车报站的声音。','拉链卡住了耳机线。她坐在门口的小凳上，一点点把它解开。'],
 pause:['隔着眼皮，窗外的太阳变成一小片橘红色。','眯了十分钟。醒来时，袖子上还压着书页的折痕。','明明只想靠一下，睁开眼睛已经换了一首歌。','手机调成静音，午后的空白只留给自己。','窗帘轻轻响了几声。她把手搭在眼睛上，又躺了一会儿。','枕边闹钟响起之前，她先听见了楼下的车铃。'],
 dusk:['最后一只白鹭从水面掠过，湖对岸的窗子一格格亮了。','风把课间的铃声吹得很远。知晴沿着湖边多走了一站。','桥上的人停下来拍云，她在桥下拍他们的倒影。','远处有人在练口琴，吹错的地方每一次都不一样。','树影铺到了步道尽头，路过的人都被夕阳镶了道金边。','从南岸走到北岸，天空正好从薄粉色变成了靛蓝。'],
 class:['从书架的缝里看见一小块天。第一道题终于有了思路。','知晴调小耳机的音量，用铅笔画出一页新的提纲。','桌脚有点晃。她把废纸折了四次，刚刚好。','对面的同学去还书了，空出来的地方刚好摊开两本笔记。'],
 review:['把几个挤在页边的问号，挪到了明天要问老师的那一页。','上次划过的重点，今天终于能用自己的话讲了。','拿两种颜色的笔，给今天最绕的一段画了张图。','把最后一行补全，顺手给笔记加了个有点傻的标题。'],
 workout:['第二次经过弯道时，脚步和呼吸终于合上了拍。','跑过看台下的阴影，迎面是一阵带着青草味的风。','跑道上有两个人在比谁更慢。她差点笑岔了气。'],
 walk:['若曦的鞋带又散了。知晴弯下腰，陪她一起系好。','她们一人踩着一条白线，直到有人先笑场。','若曦没带秒表。今天的话题从操场一直聊到食堂门口。'],
 daySnack:['窗外的光落在桌上，知晴把手里的零食慢慢吃完。','她在窗边坐了一会儿，吃完最后一口，心里松快了些。'],
 rest:['她把闹钟翻了个面，枕头也翻到凉的一边。','梦里还在找教室，醒来才发现书包好好地放在椅背上。','把手机搁在够不着的地方。房间里渐渐只剩下呼吸声。'],
 cafe:['可可把两只纸杯靠在一起，先拍了一张合影。','菜单上没有写甜度。两个人尝完第一口，同时伸手找水。','碰到一家只有三张桌子的小店。可可坚持要给窗台上的猫也算一席。'],
 shoot:['一双筷子夹起热气，画面外的人都在等她点头。','拍了三次都觉得太端正。手持的那一条，倒正好拍到店主在笑。','她换到侧光的位置，汤面上也跟着亮起了一小块窗。'],
 dinner:['筷子伸到半路，四个人忽然想起还没拍合照。','可可把菜单推到桌子中间，提议每个人给右边的人点一道菜。','最后一口刚吃完，大家已经开始商量下一次吃什么。'],
 home:['知晴把一只脚缩进毯子，屏幕上的人刚好说了一句「再等五分钟」。','片尾的字幕快滚完了，她才发现自己还在替女主角着急。','剧情猜中了，凶手猜错了。知晴把开头那段又看了一遍。','她给可可发了一段笑声，附上精确到秒的进度。'],
 date:['予安把步子放慢了些。两个人沿着江堤，走过了一整排卖花的小摊。','江风吹得说话也得靠近一点。予安认真听完，才发现她在讲冷笑话。','路边有只狗把球叼到他们脚下。两个人蹲下来，谁都没急着走。'],
 cook:['知晴扶稳砧板，予安把袖子挽高。厨房的灯一亮，玻璃上就有了两个人。','「你来尝最后一口。」予安把汤匙放凉了才递过来。','菜端上桌的时候，两个人才发现，谁也没把围裙摘下来。'],
 consult:['推开教务楼的玻璃门，知晴把准备好的说明放在桌上。','老师把日历翻过一页，替她圈出了下一次见面的日期。'],
 edit:['知晴戴上耳机，左右拖动两条音轨，终于对上了那声关门响。','最后多留了半秒。她把粗剪重放一遍，这次看完没有再按暂停。','字幕挪到左边，画面里那双忙个不停的手终于露出来了。'],
 model:['试衣镜旁贴满了小纸条。知晴照着其中一张，试了个没做过的动作。','摄影师放下相机讲了个笑话。她还没反应过来，快门已经响了。','站在胶带围出的小方框里，她先舒展了一下肩膀。'],
 live:['指示灯亮起。知晴看着第一条弹幕，临时换了一句开场白。','有人问镜头外是谁在笑。她指了指自己，弹幕立刻跟着笑了起来。','播到一半，知晴把提词卡扣在桌上，照着自己的节奏聊了下去。'],
 job:['整整一排杯子，知晴在最后一只杯盖上画了朵花。','蒸汽散去，吧台上多了一列排得整整齐齐的牛奶盒。','交班时，店长把那支总断墨的签字笔换成了新的。'],
 photo:['知晴蹲下来，取景框里的街道一下子安静了。','到处都是走动的人，她等到那扇玻璃门合上才按快门。','路灯下有一辆旧自行车。车篮里装着一束刚买回来的花。'],
 talk:['雨眠把一只耳机递给她，两个人一起听完了那段没剪过的街声。','话说到一半，雨眠突然拿起纸和笔。「等等，这句我想记下来。」','雨眠踢了踢脚边的小石子，过了好一会儿，才把后半句说完。'],
 shop:['知晴把购物篮放到收银台上，最上面那包薯片差点滑了出去。','货架尽头换了陈列。找了两圈，她才在拐角看见熟悉的包装。','回来的路上，两个购物袋在膝盖边轻轻碰着。'],
 club:['试吃单背面有一行小字，「写吃完以后还记得什么」。','托盘从长桌那头传过来，几张写满字的便签跟在后面。','活动室打开了窗。一股奶香顺着走廊跑了出去。'],
 spa:['洗完脸，知晴把灯光调暗，头发松松地挽了起来。','床头的水杯已经接满，手机也扣在了桌上。','她把窗帘拉紧，给明天的自己留了张便签。'],
 solo:['掀开锅盖，白汽一路飘到窗边。她给这道菜随口取了个名字。','她没开菜谱，凭记忆复原了家里的味道。','最后撒了点葱。原本空荡荡的小厨房，一下有了烟火气。'],
 business:['对方把样品挪近窗户，知晴顺手拍下了第一张构图。','商量到最后，大家把不必要的道具一件件搬出了画面。','她带着两套样片赴约，先把最喜欢的那一张递过去。'],
 meeting:['桌上排了一圈饮料。知晴把争了半天的两个想法都写进了备忘录。','讨论到最后，白板上剩下了三个名字和三件要做的事。','每个人都把最担心的事写在纸上，折起来打乱，再一张张拆开。'],
 travel:['海边的风有点咸。知晴把相机带又绕紧了一圈。','车窗外忽然露出一片蓝，整车人都往同一边看。','潮水退去，礁石之间留下了一汪一汪的天空。'],
 brand:['布料铺了满桌。雨桐挑出两片颜色相近的，请知晴站到日光下再看。','纸样上满是细细的铅笔线。她把自己的意见写在最容易翻到的角上。','你一言我一语，原本打算去掉的那个口袋又被画了回去。'],
 friends:['306 的门一开，几个人的笑声就从里面涌了出来。','雨眠让出半张椅子，若曦分了她一只耳机。','可可刚要给大家拍照，镜头前突然多了一只举着水杯的手。'],
 family:['接通视频的第一秒，画面里只有妈妈的半张脸和身后的阳台。','家里人轮流出现在手机里，最后连新买的盆栽也露了个面。','明明没约好，电话两边的人同时问了句「吃了吗」。'],
 train:['录到第三遍，知晴把那句拗口的开场白划掉，重新说了一次。','她把镜头想象成可可的眼睛，语气一下轻松了不少。','把录音速度调慢，知晴数了一遍自己说了多少个「然后」。'],
 partner:['片子放了一半，予安才发现自己的袖口被她攥得紧紧的。','两个人猜了两个结局，电影偏偏挑了第三个。','他们把字幕倒回去看了两遍，还是为同一句台词笑出了声。']
};
const scLessons={
 news:['同一段视频，三家媒体选了三个不同的开头。王老师关掉声音，让大家再看一遍。','她把采访来源按时间重新排了一遍，发现最早那条消息并不在现场。','讲到最后，王老师把标题擦掉，让每个人用十个字概括今天的事。'],
 writing:['提问的纸条被收走了。知晴第一次试着只靠倾听做完采访。','她把「你觉得」改成「你记得」，对面的人突然多说了好多话。','同学互换稿件，知晴在一段写得太满的描述旁边留了个小问号。'],
 field:['放映室熄灯，第一排的人跟着镜头轻轻歪了一下头。','把同一组素材倒过来放，离别的车站忽然有了重逢的意味。','镜头对着一扇门。老师说，今天要拍一个没有出场的人。'],
 photo:['反光板歪了一点，模特眼里忽然有了一颗小小的星。','她关掉连拍，在快门响起之前多等了一口气。','课上只准拍背影，知晴挑了一个把花藏在身后的人。'],
 psych:['搭档说话的时候，知晴把自己急着回答的那句话咽了回去。','看着同一张图片，邻座先注意到了门，她先注意到门外的影子。','大家开动脑筋，给同一句迟来的回复找了十种解释。'],
 nutrition:['三个人各自拟了一份食堂菜单，最后都在早餐那栏画上了鸡蛋。','老师把包装正面翻了过去，请大家读背面的那一行小字。','知晴对照食堂价目表，给一份简单的午餐换了三种搭配。'],
 drama:['今天的道具只有一把椅子。有人拿它当钢琴，有人拿它当船。','对手临时换了台词。她愣了一下，顺着那句意外接了下去。','台下一片安静，直到她转过身，第一排才笑起来。'],
 kitchen:['刀背贴着指节，第一盘土豆丝总算切得差不多粗细了。','隔壁组探过头来问香味从哪儿来，知晴把锅盖掀开一条缝。','把火调小，调味料最后再放。她在笔记旁边画了口平底锅。'],
 cutting:['雨眠按下空格键，两个镜头之间只剩一声短短的车铃。','剪掉了两句解释。知晴才发现，画面自己就说清了这件事。','她把清晨的街景与傍晚的收摊放在了一起。'],
 food:['活动室门口摆着两只小碗。予安让她先闻再猜，哪碗加了柠檬皮。','知晴在评分卡上写了四个字，「想再吃点」。','可可认真给每道菜起了个小名，菜单传了一圈才回到她手里。'],
 dance:['排练厅的镜子前，若曦把八拍拆成了四个转身。','音乐停了，大家还在凭记忆把最后几个动作做完。','练到第三遍，两排人终于在镜子里合成了同一条斜线。'],
 council:['活动室里铺开一张校园地图。知晴把出口旁边的位置空了出来。','拿到预算表，知晴先用铅笔圈出最容易忘记的那一笔。','她挨个打电话确认时间，终于给最后一场演出排好了位置。'],
 lens:['钟楼的指针动了一格，几个人的快门几乎同时响起。','大家把底片举到窗前，挨个猜是谁按下的快门。','雨眠指向钟楼下面的街口。「看，又有人停下来拍我们。」']
};
function sceneLine(s,day,i,k,p){
 if(scReserved(s,i))return i===3?(s.flags.rehearsed?'联排结束，提词卡的四个角都被翻得有点卷了。':'她攥着文件袋，把教务楼的门再推开一次。'):'倒计时归零，红灯亮了。知晴看向镜头，先对大家说了一声晚上好。';
 const id=p.fixed?.id;
 if(p.fixed&&p.mode==='late')return '她轻轻合上门，找了个靠边的位置，低声问搭档刚刚讲到了哪里。';
 if(p.fixed&&p.mode==='early')return '离开前，知晴把自己负责的部分交给同组同学。走廊里静悄悄的。';
 if(k==='coffee9')return '我点了'+(day.log.snacks.at(-1)||'一杯咖啡')+'，把手机扣在桌上，看窗外的人骑车经过。';
 if(k==='homework9')return '我把录音和采访笔记摊开，挑出今天要写的那一段。';
 const a=scLessons[id]||scLines[k]||['知晴合上随身的手帐，给今天的安排打上一个小勾。'];
 const n=id?(s.campus?.current?.records?.[id]?.total||1):Math.floor(utc(s.date)/DAY)+day.log.keys.filter(x=>x===k).length;
 return a[(n+scHash(id||k))%a.length];
}

// The clock belongs to this specific DOM node. A stale animation cannot
// resume another day, another save, or another dialog.
// Numeric keys are persistent IDs. Only the presentation and execution order changed.
const runOrder821=[0,1,6,2,3,7,4,5];
function runRows821(log){
 return runOrder821.filter(i=>log.actions?.[i]!=null)
}
function runKeys821(keys=[],stop){
 const order=stop==null?runOrder821:runOrder821.slice(0,runOrder821.indexOf(stop));
 // Empty projected cells break adjacency. Holes in a live save are not activities.
 return order.filter(i=>stop==null?keys?.[i]!=null:i<(keys?.length||0)).map(i=>keys[i])
}
function runExtra821(f){
 const i=f?.i===2?6:f?.i===4?7:null;
 return i!=null&&f.extended821&&!f.extraDone821?.[i]?i:null
}
function runBase821(i){return i===6?1:i===7?3:i}
function runSlot821(log,i){
 return log.actions.length>6?label821(i):slots[log.actions.length===3?2*i+1:i]
}
function scTimeline(i,extended=false){
 const ids=extended?runOrder821:[0,1,2,3,4,5],current=ids.indexOf(i);
 return '<div class="scTimes" aria-label="今日进度">'+ids.map((id,n)=>{
  const text=extended?label821(id):slots[id];
  return '<span class="'+(n===current?'scNow':n<current?'scDone':'')+'"'+(n===current?' aria-current="step"':'')+' aria-label="'+text+'">'+text.replace(/^第/,'')+'</span>'
 }).join('')+'</div>';
}
// The last value is real text. Only a strip of CSS-generated numbers moves over
// it, so pausing, skipping or reducing motion can never strand a partial gain.
function scCounter(c){
 const delta=c.delta,scale=Number.isInteger(delta)?1:Number.isInteger(delta*10)?10:100;
 const units=Math.round(delta*scale),steps=Math.min(7,Math.abs(units));
 const ticks=Array.from({length:steps},(_,i)=>{
  if(i===0)return '0';
  return esc(deltaText({...c,delta:Math.round(units*i/steps)/scale}))
 });
 return `<b class="scNumber" aria-hidden="true" data-roll="${ticks.join('&#10;')}" style="--steps:${steps}">${esc(deltaText(c))}</b>`
}
// All displays use the same three readings. The day's result uses the saved snapshot.
const vitals9=['full','mood','stress'];
const scales9={
 full:{name:'饱腹',thresholds:[0,10,25,45,76,86,96],states:['饿极了','饥饿','微饿','舒适','满足','过饱','太撑'],mods:[-40,-20,-5,10,5,-10,-25],guide:'每限消化，三餐与加餐补充饱腹。适量进食有助于发挥，太饿或太撑都会分心。'},
 mood:{name:'心情',thresholds:[0,20,40,60,80],states:['低落','烦闷','普通','愉快','开心'],mods:[-30,-15,0,5,10],strain:[150,125,100,85,70],guide:'每天清晨刷新。顺利时更开心，受挫时容易失落。心情好，学习和工作时压力积累得更慢。'},
 stress:{name:'压力',thresholds:[0,20,40,60,80,90],states:['轻松','平稳','忙碌','疲惫','过载','崩溃'],mods:[10,5,0,-15,-30,-50],guide:'学习和工作会积攒压力，睡一晚也会带到明天。补觉、跑圈或去咖啡店坐坐能让你放松。'}
};
function bandIndex9(key,v){
 if(key==='full')v=fullnessLevel({full:v});
 const list=scales9[key].thresholds;
 let i=0;
 while(i+1<list.length&&v>=list[i+1])i++;
 return i
}
function ringWarning9(x){
 if(fullnessLevel(x)<10)return '肚子饿得咕咕叫，先吃点东西吧。';
 if(fullnessLevel(x)>=96)return '好撑……还是等会儿再吃吧。';
 if(x.stress>=90)return '脑子里塞得太满了，我得歇一会儿。';
 if(x.mood<20)return '今天提不起劲，想给自己放个小假。';
 if(x.stress>=80)return '排得有点满，下一限去放松一下吧。';
 return ''
}
// Phase artwork shares the resolver's band lookup. Vector geometry remains readable on a phone.
let stampSerial901=0;
function stageArt901(key,band,cls=''){
 const wrap=body=>`<svg class="sign901 ${cls}" data-phase="${band}" viewBox="0 0 40 40" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><g stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
 const path=(d,fill='none',edge='none',w=2.15)=>`<path d="${d}" fill="${fill}" stroke="${edge}" stroke-width="${w}"/>`;
 const dot=(x,y,r,c,ry=r)=>`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${c}" stroke="none"/>`;
 const shine=(x,y,a,c)=>path(`M${x} ${y-a}q.6 ${a-.6} ${a} ${a}q-${a-.6} .6 -${a} ${a}q-.6 -${a-.6} -${a} -${a}q${a-.6} -.6 ${a} -${a}Z`,c);
 if(band<0)return wrap(path('M10 20h20','none','#a6a3ba',3));
 const n=band;
 if(key==='full'){
  const ink=['#b34849','#b96536','#b36a29','#ae5c1a','#aa571d','#bc552d','#a33649'][n];
  const bright=['#ffc1a3','#ffb36e','#ffbd56','#ffb33d','#ff9c36','#ff8351','#f56563'][n];
  const fill=['#f5948e','#f08a48','#ed952e','#f18b20','#ee7826','#ee603f','#d84156'][n];
  const top=[32,28,24,20,16,12,8][n],clip='gut901'+ ++stampSerial901;
  const sh=n<2?'M13 5h6c-.4 4.2.3 7.1 2.7 8.3C29 10 35 14 34 21.8 32.6 31.7 24 34.2 17.2 31 13.7 29 12 30.6 11 34L6 31C8.6 24.3 12 24 16.2 24.6 20 25 20 21 18.7 19.7 14.3 16.6 13 12.4 13 5Z':
    n>4?'M12 4h6c-.4 4.3.6 7.3 3 7.5C28.8 5.2 37 11 36.5 21.5c-.7 11-10.4 16-19.3 11.1C13.8 30.8 12.5 31 11 35l-5-3Q8.6 23 15 25c4 1 5-3.7 2.8-5.3Q11.7 16 12 4Z':
    'M13 4h6c-.5 4.3.4 7.3 2.2 8.3C29 7 36.5 13.1 35.4 21.6 34.5 31 26 36 17.6 32 14.2 30.5 12.6 30.8 11 34.8L6 32Q8 23.8 15.5 25C19.3 25.7 20.5 21.8 18.7 19.5Q12.6 15.6 13 4Z';
  let body=`<defs><clipPath id="${clip}"><path d="${sh}"/></clipPath></defs>`+
   path(sh,n>4?'#ffe6cf':'#ffefd3')+`<g clip-path="url(#${clip})">`+
   path(`M3 ${top}q7 3 15 0t12 0t10 0v25H3Z`,bright)+
   path(`M8 ${top+6}Q28 ${top+12} 36 ${top-1}V37H6Z`,fill)+'</g>'+path(sh,'none',ink,2.35)+
   path(n<2?'M29 17q2 1 2 4':n>4?'M27 13q4 .3 5 4':'M27 15q3 0 4 3','none','#fff',2.5);
  if(n===0)body+=path('M4 14l5 3-5 3 5 2M24 19q3-2 5 0M23 23q3-2 5 0','none',ink,2.3);
  if(n===1)body+=path('M5 16l4 2M6 22l3-1','none',ink)+dot(25,24,1.6,'#e8a563');
  if(n===2)body+=dot(24,21,1.5,'#ebad55')+dot(28,26,1.4,'#ffdf96');
  if(n===3)body+=shine(8,13,5,'#ed9b25')+dot(25,24,1.5,'#ffe8a5');
  if(n===4)body+=path('M6 13q-2-5 2-5 2 0 2 2 3-4 5 0 1 2-5 7Z','#f48a43')+path('M21 25l3 2 5-6','none','white',2.6);
  if(n===5)body+=path('M5 13l4 3M4 20l4 .2M29 5l-1 2','none',ink,2.4)+dot(27,20,1.8,'#ffdd9e');
  if(n===6)body+=path('M6 11l3 4M3 18h5M29 4l-1 2','none',ink,2.7)+path('M27 17l-.8 6','none','#fff',3.6)+dot(25.9,27.5,1.9,'#fff');
  return wrap(body)
 }
 if(key==='mood'){
  const ink=['#416a87','#387578','#34766d','#176e60','#12695b'][n],light=['#dceefa','#dcf3f1','#d8f5ec','#bbf1e1','#a5f1da'][n],shade=['#a4cbe9','#aededa','#93dfcf','#71d7bf','#50cda9'][n];
  const glint=n===4?shine(33,8,5.8,'#f7ab30')+shine(6,12,3.9,'#ffbe40'):'';
  let body=dot(20,20.5,15.3,shade)+dot(20,18.8,14.4,light,12)+path('M4.7 20.5a15.3 15.3 0 1 0 30.6 0 15.3 15.3 0 1 0-30.6 0','none',ink,2.25);
  if(n>=2)body+=dot(10.5,23.8,3,'#f8af9c',1.9)+dot(29.5,23.8,3,'#f8af9c',1.9);
  const eyes=['M10.5 17q3 .6 6-3M23.5 14q3 3.5 6 3M11 20q2.6 2.5 5 0M24 20q2.6 2.5 5 0','M11 15l5 2.5M29 15l-5 2.5','','M11.3 20q2.5-5.3 5 0M23.7 20q2.5-5.3 5 0','M10.5 19l5-2.6-4.8-2.8M29.5 19l-5-2.6 4.8-2.8'][n];
  if(eyes)body+=path(eyes,'none',ink,2.25);
  if(n===1||n===2)body+=dot(13.5,19.8,1.7,ink,2.15)+dot(26.5,19.8,1.7,ink,2.15);
  if(n===0)body+=path('M11.5 22c-1.5 2-5.7 7-1 8.3 5 1.2 4.4-3.3 1-8.3Z','#50b4e8','#3982ba',1.4);
  if(n===4)body+=path('M14.6 22.4Q20 24 25.4 22.4C24.8 31.7 15.2 31.7 14.6 22.4Z',ink,ink,1.5)+path('M17.2 27q2.8-2.7 5.6 0-2.8 3-5.6 0','#ff9a91');
  else body+=path(['M16.6 28.1q4.1-6.2 8.2 0','M17 26.4q3-2 6 0','M17 25.5h6','M15.2 23.8q4.8 6.6 9.6 0'][n],'none',ink,2.35);
  if(n===1)body+=path('M27 7l3 3 2-4 4 2','none','#b07ed1',2.25);
  return wrap(body+glint)
 }
 const ink=['#7763b8','#715bb6','#6958ac','#6451a6','#583990','#513487'][n];
 const top=['#f3edff','#ede7ff','#dcd1ff','#ccbcff','#a889f1','#8260c7'][n],under=['#dbcafa','#d3c1ff','#b69bea','#a188e2','#845dd6','#643fa5'][n];
 let sky='';
 if(n===0)sky+=path('M14 3V6M4 13h3M6 5.6l2.7 2.6M21.5 5l-2 2.7','none','#df9034',2.2)+dot(14.5,14,6.8,'#ffcc5b')+path('M7 31h13M17 35h8','none',ink,2);
 if(n===1)sky+=path('M4 9h7q3 0 3-3M6 33h16q4 0 4-3','none','#a089d7',2.4);
 if(n===2)sky+=dot(10,14,7,'#c1adee')+dot(27,11,6.2,'#b59ce8');
 const cloud='M11 27C2.3 27 2 15 10.3 14.3 12.4 3.2 27.5 3.5 29 14 38.4 13.8 39.1 27 30 27Z';
 sky+=`<g transform="translate(0 ${[5,2,2,-1,-1,-2][n]})${n===0?' translate(7 0) scale(.82)':''}">`+path(cloud,under)+path('M7 20q0-4 5-4C14 5 26 6 27 16q6.6-1 6.6 4Q29 24 21 23H10Q7 23 7 20',top)+path(cloud,'none',ink,2.4)+path('M15 14q1-3 5-3','none',n<4?'white':'#d6befb',2.45)+'</g>';
 if(n===2)sky+=path('M8 33h23','none',ink,2.2);
 if(n===3)sky+=path('M13 29l-2 4m10-4-3 7m11-7-2 4','none','#8c72db',2.8);
 const bolt='M20 19h7l-5 7h4L16 37l2.5-8.4h-5Z';
 if(n===4)sky+=path(bolt,'#ffce5e',ink,1.6);
 if(n===5)sky+=path('M6 7l3 4M31 9l3-5M7 29l-2 4m28-5-2 5','none','#c64a68',2.6)+`<g transform="translate(-2 6)scale(.8)">${path(bolt,'#ffbd51',ink,1.95)}</g><g transform="translate(10 6)scale(.8)">${path(bolt,'#ffbd51',ink,1.95)}</g>`;
 return wrap(sky)
}

function symName901(k,n){return Number.isFinite(n)?scales9[k].states[bandIndex9(k,n)]:'暂无'}
function symMini901(k,v,words=true){
 const label=scales9[k].name,stage=symName901(k,v);
 return `<span class="mini901 meter-${k}9" role="img" aria-label="${label} · ${stage}" title="${label} · ${stage}">${stageArt901(k,Number.isFinite(v)?bandIndex9(k,v):-1)}${words?stage:''}</span>`
}
function symArrow901(k,n){
 return `<span class="phaseArrow901" aria-label="${scales9[k].name}${n>0?'上升':'下降'}">${scales9[k].name}${n>0?'↑':'↓'}</span>`
}
function ringPanel9(x,kind,before=null){
 const tiles=vitals9.map(k=>{
  const a=scales9[k],ok=Number.isFinite(x[k]),v=ok?clamp(x[k]):0;
  const from=Number.isFinite(before?.[k])?clamp(before[k]):v;
  const idx=ok?bandIndex9(k,v):-1,prev=ok?bandIndex9(k,from):-1;
  const state=idx===-1?'暂无':a.states[idx];
  const alert=ok&&(k==='full'?idx===0||idx===6:k==='mood'?idx===0:idx>=4);
  const wide=kind==='detail'||kind==='report',change=ok&&idx!==prev;
  return `<button type="button" class="ring9 meter-${k}9${alert?' warn9':''}" data-vital="${k}" data-band="${idx}" aria-label="${a.name} · ${state}，查看规则" title="${a.name} · ${state}" aria-haspopup="dialog" onclick="showRing9(this)">
    <span class="track9">
     <svg class="arc901" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <circle cx="24" cy="24" r="20.5"></circle>
      <circle class="ink9${from!==v?' sweep9':''}" cx="24" cy="24" r="20.5" transform="rotate(-90 24 24)" stroke-dasharray="128.8053" stroke-dashoffset="${(100-v)*1.288053}" stroke-linecap="${v>0?'round':'butt'}" style="--start9:${(100-from)*1.288053}"></circle>
     </svg>${change?stageArt901(k,prev,'old901'):''}${stageArt901(k,idx,change?'arrive901':'')}
    </span>
    <span class="ringLabel9">${a.name}${wide?`<small>${state}</small>`:''}</span>
   </button>`
 }).join('');
 return `<section class="rings9 ${kind}9" role="group" aria-label="饱腹、心情和压力">${tiles}</section>`
}
const strainNames901=['最快','偏快','正常','较慢','最慢'];
function phaseEffect901(n){
 return n>5?'明显提升':n>0?'略有提升':n===0?'无影响':n>=-10?'略有下降':n>=-25?'有所下降':'大幅下降'
}
function showRing9(el){
 const key=el.dataset.vital,meta=scales9[key],idx=Number(el.dataset.band);
 if(!meta)return;
 const pane=el.closest('#scFrame'),hold=pane&&!pane.classList.contains('scPaused')?$('scHold'):null;
 if(hold)hold.click();
 const info=document.createElement('dialog');
 info.className='dialog help9 meter-'+key+'9';
 info.setAttribute('aria-label',meta.name+'与日程');
 info.innerHTML=`<div class="dhead row"><h2>${meta.name}${idx>=0?' · '+meta.states[idx]:''}</h2>
  <form method="dialog"><button type="submit" class="square" aria-label="关闭">${icon('x',19)}</button></form></div>
  <div class="dcontent"><p>${meta.guide}</p>
   <table><thead><tr><th>状态</th><th>成功率</th>${meta.strain?'<th>压力积累</th>':''}</tr></thead><tbody>
   ${meta.states.map((name,i)=>`<tr ${idx===i?'aria-current="true"':''}><td><span class="state901">${stageArt901(key,i)}${name}${idx===i?'<span class="here901">当前</span>':''}</span></td><td>${phaseEffect901(meta.mods[i])}</td>${meta.strain?'<td>'+strainNames901[i]+'</td>':''}</tr>`).join('')}
   </tbody></table><small>圆环会随行动变化，跨到下个阶段时，图案也会改变。状态很差时，知晴可能临时改变计划。</small></div>`;
 info.addEventListener('close',()=>{
  info.remove();
  if(hold?.isConnected&&pane.classList.contains('scPaused')&&!document.hidden)hold.click()
 },{once:true});
 info.addEventListener('click',e=>{
  if(e.target!==info)return;
  const b=info.getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)info.close()
 });
 document.body.append(info);info.showModal()
}

function gradeBadge9(r){
 if(!r||!Number.isInteger(r.grade)||r.grade<0||r.grade>4)return '';
 return `<span class="grade9 grade9-${r.grade}">${r.grade===4?'<i aria-hidden="true">✦</i>':''}${esc(r.label||['大失败','失败','普通','成功','大成功'][r.grade])}</span>`
}
function thought9(r){
 if(!r?.reaction)return '';
 return `<span class="thought9">${icon('bubble',16)}<span>${esc(r.reaction)}</span></span>`
}
function ringStory9(changes){
 const before={},after={};
 for(const c of changes||[]){
  if(!vitals9.includes(c.key))continue;
  before[c.key]=c.from;
  after[c.key]=c.to
 }
 return Object.keys(before).length?ringPanel9({...s,...after},'story',before):''
}
function ringNote9(text){
 return String(text||'').replace(/(?:[ ·，]*)(?:心情|饱腹度?|压力|社交)\s*[+−-]\s*\d+(?:\.\d+)?(?:点|%)?/g,'').replace(/[ ·，]+。/g,'。').replace(/。+/g,'。').replace(/^[ 。·，]+/,'').trim()
}
function liveRing9(frame){
 const current={full:frame.full??s.full,mood:frame.mood??s.mood,stress:frame.stress??s.stress};
 return `<div class="sceneReading9">${ringPanel9(current,'playing',frame.vitalBefore9)}<span class="cash9">${icon('wallet',15)}${yuan(frame.cash??s.cash)}</span></div>`
}
function nightRing9(ctx,result,live){
 const rec=result&&(ctx.flow.log.late76||ctx.flow.log.night76);
 const before=rec?.result9?.before||Object.fromEntries(vitals9.map(k=>[k,ctx[k]-(rec?.delta?.[k]||0)]));
 return `<div class="nightReading9">${ringPanel9(ctx,'night',before)}${live?'':`<span class="cash9">${icon('wallet',15)}${yuan(ctx.cash)}</span>`}</div>`
}

function sceneChanges(changes,inFrame=false){
 const entries=(changes||[]).filter(c=>!vitals9.includes(c.key)&&!isSlow(c.key)&&Number.isFinite(c.delta)&&Math.abs(c.delta)>=.005);
 const monthly=workLabels79.get(changes);
 const track=inFrame?'':ringStory9(changes);
 if(!entries.length&&!monthly)return track;
 return track+`<ul class="scChanges" role="list" aria-label="属性变化">${entries.map((c,n)=>{
  const format=v=>c.key==='cash'?yuan(v):v.toLocaleString('zh-CN',{maximumFractionDigits:2});
  const label=esc(Object.hasOwn(skills,c.key)&&c.from===0&&c.to>0?'获得'+skills[c.key]:c.label),both=Number.isFinite(c.from)&&Number.isFinite(c.to);
  const range=both?esc(format(c.from)+' → '+format(c.to)):'';
  const info=label+' '+esc(deltaText(c))+(both?'，从 '+esc(format(c.from))+' 到 '+esc(format(c.to)):'');
  return `<li class="scDelta sc-${pickerTone(c)}" style="--lag:${Math.min(n,8)*50+70}ms" title="${info}" aria-label="${info}"><span>${label}</span>${scCounter(c)}${both?'<small>'+range+'</small>':''}</li>`
 }).join('')}${monthly?'<li class="scDelta sc-trait" style="--lag:70ms;grid-column:1/-1"><span>'+esc(monthly)+'</span><span>月末结算</span></li>':''}</ul>`
}
function scenePlay(frame,next,fast){
 const note=ringNote9(frame.note),outcome=frame.result9;
 const i=frame.i,detail=[frame.meal&&'<div>'+icon('food',16)+'<span>'+esc(frame.meal)+'</span></div>',
 note&&'<div>'+icon('note',16)+'<span>'+esc(note)+'</span></div>'].filter(Boolean).join('');
 const changes=frame.changes||[];
 const ms=clamp(1850+55*(frame.caption.length+note.length+(outcome?.reaction||'').length+(frame.meal||'').length)+changes.length*135,3300,7800);
 const pauseIcon='<svg class="icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10m6-10v10" stroke="currentColor" fill="none" stroke-width="2.4" stroke-linecap="round"/></svg>';
 modal(md(frame.date)+' · '+week(frame.date),`<section class="scPlayer scAt${runBase821(i)}" id="scFrame" style="--scDelay:${ms}ms">
   ${scTimeline(i,frame.extended821)}
   <button id="scCard" class="scCard" aria-label="查看下一时段">
    <span class="scSky">${frame.park75?'<img class="sc75Photo" src="art/together75.webp" alt="306 的摩天轮合影">':diaryArt(runBase821(i))}<span class="scClock"><b>${frame.extended821?time821(i):clock[i]}</b><span>${icon('pin',15)}${esc(frame.place)}</span></span></span>
    <span class="scText" aria-live="polite">${outcome?.replaced?`<small class="planChanged9">${icon('reload',13)} 原定 · ${esc(outcome.replaced)}</small>`:''}<strong>${esc(frame.action)}${gradeBadge9(outcome)}</strong><span class="line9">${esc(frame.caption)}</span>${thought9(outcome)}</span>
   </button>
   ${sceneChanges(changes,true)}
   ${detail?'<div class="scExtras">'+detail+'</div>':''}
   <div class="scFooter">
   ${liveRing9(frame)}
   <div class="scActions"><button class="btn" id="scHold" title="暂停查看变化前后的数值">${pauseIcon}暂停</button><button class="btn main" id="scNext">${i===5?(nightCanStay(s)?'睡前时光':'今日结算'):'下一段'}${icon('right',16)}</button>
   <button id="scFast" class="text">${icon('fast',16)}略过演出</button></div>
   </div>
  </section>`);
 const node=$('scFrame'),hold=$('scHold');
 let run=null,left=ms,start=0,disposed=false,paused=false;
 const current=()=>!disposed&&dlg.open&&$('scFrame')===node;
 function finish(cb){
  if(!current())return;
  release();cb();
 }
 function begin(){
  start=performance.now();
  run=setTimeout(()=>finish(next),left);
 }
 function toggle(stop){
  if(!current()||paused===stop)return;
  paused=stop;
  node.classList.toggle('scPaused',paused);
  hold.innerHTML=paused?icon('play',15)+'继续':pauseIcon+'暂停';
  hold.title=paused?'继续播放':'暂停查看变化前后的数值';
  if(stop){
   node.classList.add('scRead');
   clearTimeout(run);left=Math.max(1,left-performance.now()+start)
  }
  else{dlg.scrollTop=0;begin()}
 }
 $('scNext').onclick=$('scCard').onclick=()=>finish(next);
 $('scFast').onclick=()=>finish(fast);
 hold.onclick=()=>toggle(!paused);
 // On a phone, changing tabs should not eat up a lived moment.
 function visibility(){
  if(!current())return;
  if(document.hidden)toggle(true);
 }
 function reading(){if(dlg.scrollTop>4)toggle(true)}
 function release(){
  clearTimeout(run);disposed=true;
  document.removeEventListener?.('visibilitychange',visibility);
  dlg.removeEventListener?.('close',onClose);
  dlg.removeEventListener?.('scroll',reading);
 }
 document.addEventListener('visibilitychange',visibility);
 function onClose(){if(!current())release()}
 dlg.addEventListener('close',onClose);
 dlg.addEventListener('scroll',reading,{passive:true});
 begin();
 if(document.hidden)toggle(true);
}
function sceneAsk(offer,choose){
 const extended=s.flow?.extended821;
 modal('临时抉择 · '+(extended?label821(offer.slot):slots[offer.slot]),`<div class="scInterrupt">
  ${scTimeline(offer.slot,extended)}
  <div class="scOriginal">${icon('clock',16)}<span>${extended?time821(offer.slot):clock[offer.slot]} · 原定 ${esc(offer.source)}</span></div>
  <h2>${esc(offer.title)}</h2><p>${esc(offer.body)}</p>
  <div class="scAnswers">${offer.choices.map((c,i)=>{
   const ok=sceneChoiceOK(s,c),cost=c.cost>0?' · '+yuan(c.cost):'';
   const why=ok?'':s.cash<c.cost?' · 余额不足':' · 暂不可选';
   return '<button class="tile" id="scPick'+i+'" '+(ok?'':'disabled')+'><strong>'+String.fromCharCode(65+i)+'</strong>'+esc(c.label)+
     (c.change?'<small>'+esc(c.change+cost+why)+'</small>':'')+'</button>'
  }).join('')}</div></div>`);
 offer.choices.forEach((c,j)=>{
  const el=$('scPick'+j);
  el.onclick=()=>{if(dlg.open&&$('scPick'+j)===el&&sceneChoiceOK(s,c))choose(j)};
 });
}

;
// The clock is persisted after every completed slot. Neither rendering nor opening a save consumes a turn.
const schoolModes={attend:'准时参加',late:'迟到',early:'早退',leave:'请假',skip:'缺席'};
const naturalSlots=['sunrise','idle75','pause','idle75','idle75','idle75','idle75','idle75'];
const arrivalNames=['乘车来南川','新生报到','和室友吃午饭'];
function examName(d){
 if(d==='2027-01-13')return '英语口试';
 if(d==='2027-06-21')return '英语听力考试';
 if(d.slice(5)==='01-14')return '新闻实务考试';
 if(d.slice(5)==='06-23')return '春季课程答辩';
 return ''
}
function lockedStory(s,d,i){
 if(i===1&&examName(d))return examName(d);
 return !s.flags.renew?'':d==='2027-06-07'&&i===5?'首次带货直播':d==='2027-06-04'&&i===3?'联排与补交截止':''
}
function slotDone(s,i){
 if(i===6||i===7)return !hasExtendedDay(s)||!!(s.flow&&(s.flow.i>(i===6?2:4)||s.flow.extraDone821?.[i]));
 return !!(s.noon&&i<3||s.flow&&i<s.flow.i)}
function canEditSlot(s,i){if(vnIsTrial(s,i))return false;
 return !s.flow?.offer&&!slotDone(s,i)&&!lockedStory(s,s.date,i)&&!!s.plan[i]
}
function allowed(s,k,i){
 if(i>=6){
  if(!hasExtendedDay(s))return false;
  if(i!==6&&i!==7)return false;
  else i=runBase821(i);
 }
 if(workLock813(s,k))return false;
 if(k==='martShift')return [1,3,4].includes(i);
 if(dailyIDs9.includes(k)&&[1,3,4].includes(i))return true;
 if(k==='idle75')return [1,3,4,5].includes(i);
 return nightAllowed(s,k,i)||potentialAction(s,k,i)&&pathAllows(s,k,i)||out75(s.date,i)&&outingAllowed(s,k,i)
}
function restPlan(s,i){
 if(periods821.includes(i)&&!off75(s.date))return 'rest';
 return ['home','rest','friends','pause','walk','dusk','talk','family'].find(k=>(k!=='home'||watchReady(s))&&allowed(s,k,i))||naturalSlots[i]
}
function fallbackPlan(s,i){
 if(s.stress>=60)return restPlan(s,i);
 return naturalSlots[i]
}
function potentialAction(s,k,i){
 if(!Object.hasOwn(acts,k)||!Number.isInteger(i)||i<0||i>5)return false;
 if(dailyIDs9.includes(k)&&[1,3,4].includes(i))return true;
 if(firstSteps[i].includes(k))return true;
 if(['sunrise','pause','dusk'].includes(k))return false;
 if(extraHours[k])return (k!=='letter'||s.flags.met)&&extraHours[k].includes(i);
 if(k==='live'&&s.flags.renew&&s.date<'2027-06-07')return false;
 if(k==='consult')return !!(s.flags.warned&&s.date>='2027-06-01'&&s.date<'2027-06-04'&&!s.flags.counseled&&(i===1||i===3||i===2));
 if(['date','cook'].includes(k)&&!s.flags.met)return false;
 if(k==='partner'&&!s.flags.dating||k==='live'&&!s.flags.channel||k==='brand'&&!s.flags.brand||k==='meeting'&&!s.flags.channel)return false;
 if(i===0)return ['family','workout','review','rest','walk','train','solo','photo'].includes(k);
 if(i===2)return ['review','rest','talk','walk','friends','family','cafe','date','solo','train','shop','class','photo','home'].includes(k);
 if(k==='live')return i===4||i===5;
 if(k==='spa')return i===5;
 if(['cook','dinner','partner'].includes(k))return i>=4;
 if(['model','travel','business','brand'].includes(k))return i===1||i===3;
 if(['meeting','club'].includes(k))return i!==5;
 return k!=='rest'||i!==5
}
function sixSlots(old){
 if(!Array.isArray(old))return [];
 if(old.length===3)return [{id:'sunrise',infill:true},old[0],{id:'pause',infill:true},old[1],{id:'dusk',infill:true},old[2]];
 if(old.length===6||old.length===8)return old;
 return old.slice();
}
function ensureSchedule(s){
 campusEnsure(s);
 if(s.plan?.length===3){
  s.plan=sixSlots(s.plan);
  if(s.noon){s.plan[0]={id:'family'};s.plan[2]={id:'talk'}}
 }
 if(s.routine)s.routine=sixSlots(s.routine);
 for(const d in s.planned){
  const day=sixSlots(s.planned[d]);
  if(day.length)s.planned[d]=day;else delete s.planned[d]
 }
 s.scheduleVersion=5;
}
function routine(s){return base75(s,s.date)}
function cleanPlan(p,i){
 const v=p?.fixed?p.spare:p;
 if(!v||v.id==='checkin'||!Object.hasOwn(acts,v.id))return {id:naturalSlots[i],fallback:true};
 const {fixed,spare,mode,...action}=v;return action
}
// Preserve the personal choice underneath a fixed slot, including migrated custom text.
// This is also used by future plans and templates, so a class never becomes a daily habit.
function applyCampus(s,raw,date=s.date){
 const ctx=date===s.date?s:{...s,date,noon:false,flow:null};
 return spanPlan821(s,sixSlots(raw),date).map((x,i)=>{
  let p=typeof x==='string'?{id:x}:x;
  if(ctx.noon&&i<3)return {id:['family','checkin','talk'][i]};
  const forced=lockedStory(ctx,date,i);
  if(forced)return {id:i===1?'class':i===3?'meeting':'live'};
  const ev=campusAt(ctx,date,i);
  if(ev&&p?.fixed?.id===ev.id&&Object.hasOwn(schoolModes,p.mode||'attend')){
   if(['skip','leave'].includes(p.mode)&&!allowed(ctx,p.id,i)){
    return {id:fallbackPlan(ctx,i),fixed:ev,mode:p.mode,spare:p.spare,fallback:true}
   }
   return {...p,fixed:ev}
  }
  // A cancelled class or club removes attendance, not the replacement the player chose.
  const replacement=p?.fixed&&['leave','skip'].includes(p.mode);
  const rawAction=cleanPlan(replacement?{...p,fixed:null}:p,i);
  const spare=allowed(ctx,rawAction.id,i)?rawAction:{...empty75(i),fallback:true};
  if(!ev)return spare;
  return {id:ev.kind==='club'?'club':'class',mode:'attend',fixed:ev,spare}
 })
}
function suggest(s){return dated75(s,s.date)}
function syncCampusPlan(s){
 const overlay=applyCampus(s,s.plan);
 s.plan=overlay.map((p,i)=>s.flow&&slotDone(s,i)?s.plan[i]:p)
}
function changeAttendance(p,mode,alt){
 const ev=p.fixed,skip=mode==='skip'||mode==='leave';
 return {...(skip?alt:{id:ev.kind==='club'?'club':'class'}),manual:true,fixed:ev,mode,spare:p.spare||{id:'review'}}
}
function openScheduleDay(s){
 if(s.flow)return s.flow;
 if(s.plan.length===3)ensureSchedule(s);
 syncCampusPlan(s);
 const log={date:s.date,actions:[],keys:[],intent:'',notes:[],snacks:[],meals:[],before:sample(s)};
 const already=s.month.ledger.filter(r=>r[0]===s.date).reduce((a,r)=>a+r[1],0);
 const f=s.flow={i:0,log,already,extended821:!s.noon&&hasExtendedDay(s),offeredAt:-1,offer:null,reserved:!!s.planned?.[s.date]};
 if(s.noon){
  log.actions.push(...arrivalNames);log.keys.push('checkin','checkin','checkin');log.intent='XXX';
  eat(s,'checkin',0,log);eat(s,'checkin',1,log);s.full=Math.max(65,s.full);f.i=3;
 }
 return f
}
function resolveMoment(s,choiceIndex,auto=false){
 const day=s.flow;if(!day?.offer||!Number.isInteger(choiceIndex)||!day.offer.choices?.[choiceIndex])return '';
 const text=sceneResolve(s,day,choiceIndex,auto);
 if(!text)return '';
 day.offer=null;day.chosen=true;
 return text
}
function scheduleFrame(s,f,i=f.i,interactive=false,away=false){
 const {log}=f,extra=i===6||i===7;let p=s.plan[i]||{id:'idle75',infill:true};
 const fixed=p.fixed,forced=extra?'':lockedStory(s,s.date,i);
 let mode=p.mode||'attend';
 const original=p,attempt=startProject9(s,log,i,p,away||forced||(!extra&&vnIsTrial(s,i)));
 if(attempt?.alt){
  if(fixed&&mode!=='leave')mode='skip';
  p={id:attempt.alt,manual:true};
  log.notes.push('没能按原计划完成「'+attempt.replaced+'」，改为'+acts[p.id][0]+'。')
 }
 const n=log.notes.length,before=beforeAction79(s);
 let source=p.repeat?'R':p.infill?'A':f.reserved||p.manual?'M':'A',k,place,plan=p;
 let trial=null,outing=null;
 if(forced)fx(s,applyGrade(s,forcedEffects(s,i),'class'));
 if(away&&!forced){
  if(fixed)campusAttend(s,fixed,mode==='leave'?'leave':'skip',log);
  k='idle75';source='X';place=away==='campus'?'南川大学':'南川市区';
  log.actions[i]=log.missedCity?.[i]?'错过 · '+log.missedCity[i]:away==='campus'?'校园活动':'外出';
  outing={place,caption:away==='campus'?'我在校园里待了一阵。':'这一段时间在校外。'}
 }else if(!extra&&vnIsTrial(s,i)){
  trial=vnTrialAct(s,log);log.actions[i]=log.actions.pop();k=trial.action;place=trial.where;source='X'
 }else if(forced&&i===1){
  k='class';source='X';log.actions[i]=forced;place='考场';
  s.month.count.study=(s.month.count.study||0)+1;
 }else if(forced){
  k=i===3?'meeting':'live';source='X';
  log.actions[i]=i===3?(s.flags.rehearsed?'参加直播联排':'处理返校安排'):forced;
  place=i===3?'演播厅与教务楼':'直播间';

 }else{
  if(fixed)campusAttend(s,fixed,mode,log);
  if(fixed&&!['skip','leave'].includes(mode)){
   const group=fixed.kind==='club'?'friends':'study';
   s.month.count[group]=(s.month.count[group]||0)+1;
   k=fixed.kind==='club'?({food:'club',dance:'workout',lens:'photo',council:'friends'})[fixed.id]||'friends':'class';
   log.actions[i]=fixed.name+(mode==='attend'?'':' · '+schoolModes[mode])+(p.project813?' · '+p.project813:'');place=fixed.place;source='X'
  }else{
   k=action(s,i===5?nightAction76(s,p):p,runBase821(i),log);
   // action appends a single line. Restore its stable slot before the night story may rename it.
   log.actions[i]=log.actions.pop();
   if(p.trip&&out75(s.date,i)&&!p.fallback&&k===p.id)outing=outingSettle(s,p,i,log);
   if(i===5){
    const consumed=log.snacks.length;
    nightSettle(s,{...p,id:k},log);
    if(kind76(k)>=0&&kind76(p.id)>=0&&!p.meet&&!p.fixed){
     log.preFood76=consumed;
     story76(s,k,log,before,false,p.who78,interactive);
     delete log.preFood76;
     place=homeLabel(s)
    }
   }
   if(fixed){
    const reason=mode==='leave'?'请假':fixed.kind==='club'?'缺席':'逃课';
    log.actions[i]+='（'+fixed.name+' · '+reason+'）';
    plan=cleanPlan({...p,fixed:null},i)
   }
   if((k!==p.id&&!(i===5&&kind76(k)>=0&&kind76(k)===kind76(p.id)))||p.fallback||k==='idle75'||p.infill&&(i===0||i===2))source='X'
  }
 }
 const intent=log.intent.padEnd(i+1,'X');
 log.intent=intent.slice(0,i)+source+intent.slice(i+1);
 log.keys[i]=k;
 const result9=endProject9(s,log,i,original,k,i===5&&pendingDuet906(log)?null:attempt);
 const afterActivity827={full:s.full};
 digestPeriod(s,f.extended821,i,k);
 if(movement80[k])s.full=clamp(s.full-Math.round(movement80[k]*11));
 let meal='';
 // On a late dinner date, the dinner bill and menu belong to that date, once.
 const lunch=log.meals.length===1&&((i===1||i===6)&&k==='cafe'||i===2&&(s.plan[3].id!=='cafe'||['solo','cafe'].includes(k))||i===3);
 const dinner=log.meals.length===2&&(i===4&&(['dinner','cook','solo'].includes(k)||!['dinner','cook','solo'].includes(s.plan[5].id))||i===5);
 if(i===0||lunch||dinner){
  eat(s,k,log.meals.length,log);meal=log.meals.at(-1)+' · '+mealCalories(log,log.meals.length-1)+' 千卡';
  (log.mealAt??=[0,2,4])[log.meals.length-1]=i
 }
 discomfort827(s,log,before,afterActivity827,meal?s:before);
 if(s.flags.met&&!s.chat.threads.zhou.length)ensureChat(s);
 const caption=heroLine(s,result9?.replaced?'手帐上的安排临时划掉了一行。':result9&&result9.grade<2&&k==='class'?(fixed&&!['skip','leave'].includes(mode)?'下课铃响了，我在还没弄懂的地方画了个问号。':'自习区只听得到翻书声。我把书页又往回翻了翻。'):result9&&result9.grade<2&&k==='workout'?'我沿着跑道的白线慢慢调整呼吸。':i===5&&log.night76?log.night76.line:outing?.caption?outing.caption:k==='idle75'?(p.text?'我照着手帐上的安排，给「'+p.text+'」留了一段时间。':idleLine75(s,i)):trial?trial.text:forced&&i===1?'收卷铃响过，知晴甩了甩写酸的手腕，跟着同学一起走出考场。':sceneLine(s,f,i,k,plan));
 if(!log.highlight||fixed||p.manual)log.highlight=caption;
 place=outing?.place||place||acts[k]?.[1]||'南川大学';
 const changes=changesSince(before,s);
 recordSlot(log,i,changes);
 if(i===5&&log.night76)log.night76.delta={...log.changes[i]};
 if(before.major<30&&s.major>=30)log.notes.push('「新闻」达到 30，采写更熟练了。');
 if(before.major<60&&s.major>=60)log.notes.push('「新闻」达到 60。开始找工作后，完成三次校报采写且「剪辑」达到 3，就能接专栏约稿。');
 if(before.major<85&&s.major>=85)log.notes.push('成为主笔，已经能独立主持专栏了。');
 if(before.stress<85&&s.stress>=85&&(jobHunt813(s)||s.flags.martHired===true))log.notes.push('压力过载 · 兼职报酬下调，休息后再接下一单吧。');
 else if(before.stress<60&&s.stress>=60)log.notes.push('有点累了，下个空档可以休息一会儿。');
 const frame={i,result9,full:s.full,vitalBefore9:statusBefore(before),extended821:!!f.extended821,park75:!!(outing&&p.trip?.spot==='park'&&p.trip.with==='dorm'),changes,stress:s.stress,date:s.date,action:log.actions[i],place:place==='住处'?homeLabel(s):place,caption,meal,note:log.notes.slice(n).join(' '),mood:s.mood,cash:s.cash};
 if(extra)(f.extraDone821??={})[i]=true;
 else f.i++;
 return frame
}
function stepSchedule(s,auto,animate,interactive=false){
 const day=openScheduleDay(s);
 // Pin an imported week's first playable day before consuming any time slots.
 if(s.campus?.current&&!s.campus.current.work9)homeworkLedger9(s);
 while(day.i<6){
  if(!auto&&dadDue825(s))return {dad825:true};
  const extra=runExtra821(day);
  if(extra!=null){
   const frame=scheduleFrame(s,day,extra);
   if(animate)return {frame};
   continue
  }
  // Resolve one-shot calendar events at their actual hour, before the action in that slot.
  if(s.vn&&s.date==='2026-09-01'&&[3,5].includes(day.i)){
   const id=day.i===3?'firstTable':'common03';
   if(!s.seen[id]){
    s.pending=id;
    if(!auto)return {event:id};
    resolve(s,chooseAuto(s,byId(id,s)),true)
   }
  }
  if(day.storyId&&day.i>=storyHour(byId(day.storyId,s))){
   s.pending=day.storyId;delete day.storyId;
   if(!auto)return {event:s.pending};
   resolve(s,chooseAuto(s,byId(s.pending,s)),true)
  }
  if(day.i===springJobs813.slot&&s.date===springJobs813.date&&springJobs813.when(s)&&!s.seen.springJobs813){
   s.pending=springJobs813.id;
   if(!auto)return {event:s.pending};
   resolve(s,chooseAuto(s,springJobs813),true)
  }
  if(day.i===2&&s.date===nextVisit80(s)&&!s.seen['check80-'+s.date]){
   s.pending='check80-'+s.date;
   if(!auto)return {event:s.pending};
   resolve(s,chooseAuto(s,byId(s.pending,s)),true)
  }
  if(!day.storyId&&!day.chosen&&!day.offer&&day.offeredAt!==day.i){
   day.offeredAt=day.i;
   day.offer=sceneOffer(s,day)||null
  }
  if(day.offer){
   if(!auto)return {offer:true};
   if(!resolveMoment(s,sceneAuto(s,day),true))throw Error('临时决定无法处理')
  }
  // An evening birthday stacks after any main story, exam, encounter or
  // suspended choice. s.seen also covers reloads between the two decisions.
  if(day.i===5){
   const birthday=calendarBirthday(s,s.date);
   if(birthday&&!s.seen[birthday.id]){
    s.pending=birthday.id;
    if(!auto)return {event:s.pending};
    resolve(s,chooseAuto(s,birthday),true)
   }
  }
  if(interactive&&!auto&&gate75(s,day)){day.wait75=day.i;return {choose75:day.i}}
  delete day.wait75;
  const frame=scheduleFrame(s,day,day.i,interactive&&!auto);
  if(animate)return {frame}
 }
 if(!auto&&dadDue825(s))return {dad825:true};
 if(day.storyId){
  s.pending=day.storyId;delete day.storyId;
  if(!auto)return {event:s.pending};
  resolve(s,chooseAuto(s,byId(s.pending,s)),true)
 }
 if(interactive&&!auto&&gate75(s,day)){day.wait75=6;return {choose75:6}}
 // Route projections run on copies. Finish a suspended duet there without changing live choices.
 const pending=pendingDuet906(day.log);
 if(pending){
  while(pending.talk906.picks.length<2){
   const options=nightPath906(pending).choices;
   pending.talk906.picks.push(options.reduce((best,opt,i)=>Math.abs(opt[1])<Math.abs(options[best][1])?i:best,0))
  }
  conclude906(s,day.log,pending)
 }
 return {log:finishDay(s)}
}
function advance(s){
 if(guidePhase(s))delete s.vn.guide;
 if(wxWaiting(s))wxShortcut(s,true);
 if(s.pending)throw Error('请先处理剧情');
 if(campusNeeds(s)&&!campusEnrollDefault(s))throw Error('请先确认当期课表');
 return stepSchedule(s,true,false).log
}
// Direct callers and projections consume the same iterator as the progress UI.
function simulate(...args){
 const steps=simulationDays(...args);
 let step;
 do{step=steps.next()}while(!step.done);
 return step.value
}
function* simulationDays(s,until,auto,animate=false,interactive=false){
 adoptJobs813(s);
 if(auto&&guidePhase(s))delete s.vn.guide;
 if(wxWaiting(s)){if(auto)wxShortcut(s,true);else return {tutorial:true,done:0}}
 let done=0;
 while(s.date<=until&&done<370){
  if(!auto&&dadDue825(s))return {dad825:true,done};
  const guide=guidePhase(s);
  if(guide&&guide!=='meeting')return {guide,done};
  if(!guide&&campusNeeds(s)){
   if(!auto)return {enroll:true,done};
   if(!campusEnrollDefault(s))return {enroll:true,done};
   syncCampusPlan(s)
  }
  if(!s.flow&&!s.pending){
   const e=selectStory(s);
   if(e&&storyHour(e)>(s.noon?3:0)){
    s.pending=null;openScheduleDay(s).storyId=e.id
   }
  }
  if(s.pending){
   if(!auto)return {event:s.pending,done};
   resolve(s,chooseAuto(s,byId(s.pending,s)),true)
  }
  const result=stepSchedule(s,auto,animate,interactive);
  if(!result.log)return {...result,done};
  done++;
  if(s.date==='2027-09-01')break;
  if(s.date<=until)yield done
 }
 return {done}
}

;
// Six independent, slowly changing preferences. Only completed dates count.
// The old goal field is a derived label for the planner and historical reports.
const axes=Object.keys(goals);
const goalLabel=k=>goals[k]||'尚在探索';
const inclinationThought={
 neutral:'有些事，得多试几次才知道自己喜不喜欢。',
 enjoy:'最近总想把傍晚空出来，慢慢吃饭，看完一整集剧。',
 love:'碰见好玩的事，我总想留到和予安见面时再讲。',
 study:'翻回开学时的笔记，才发现有些问题我已经会答了。',
 career:'刚交完一份作品，回来的路上，我又想好了下一支片子的开头。',
 friends:'听见楼道里有人笑，我就想去敲敲 306 的门。',
 fit:'早起的好处，是能在操场上看见长长的影子。'
};
function inclinationOrder(p){
 return axes.slice().sort((a,b)=>p.levels[b]-p.levels[a]);
}
function inclinationDay(p,log){
 if(!log?.date||p.through>=log.date)return;
 const evidence=Object.fromEntries(axes.map(k=>[k,0]));
 let deliberate=false;
 function add(k,n){
  if(!Object.hasOwn(evidence,k)||!n)return;
  // Repetition within one day has diminishing returns.
  evidence[k]+=(1-evidence[k])*n;
  if(n>.10)deliberate=true;
 }
 const keys=Array.isArray(log.keys)?log.keys:[];
 // Legacy journals have the completed activity but no per-slot provenance.
 for(let i=0;i<keys.length;i++){
  const source=log.intent?.[i];
  // M = personal / calendar, R = repeating template, A = smart plan, X = forced.
  const weight=({M:.80,R:.54,A:.08,X:0})[source]??.44;
  add(log.practice813?.[keys[i]]?'study':acts[keys[i]]?.[4],weight);
 }
 if(log.late75)add(log.practice813?.[log.late75]?'study':acts[log.late75]?.[4],.54);
 for(const choice of Array.isArray(log.events)?log.events:[]){
  if(!choice)continue;
  const axis=choice.axis||byId(choice.id)?.choices.find(c=>c[0]===choice.pick)?.[4];
  add(axis,choice.auto ? .04 : .55);
 }
 if(log.treat)add('enjoy',.34);
 // A day entirely delegated to the game should neither establish a preference
 // on its own nor erase weeks of personal choices in a short fast-forward.
 const rate=deliberate ? .052 : .014;
 for(const k of axes){
  const target=100*Math.min(deliberate?1:.16,evidence[k]);
  p.levels[k]=Math.round((p.levels[k]+(target-p.levels[k])*rate)*1000)/1000;
 }
 p.days++;p.through=log.date;
 const ranked=inclinationOrder(p);
 p.active=ranked.filter(k=>p.days>=7&&Math.round(p.levels[k])>=(p.active.includes(k)?18:30));
 const leader=p.active[0];
 if(!p.active.includes(p.primary)||Math.round(p.levels[leader])>=Math.round(p.levels[p.primary])+8)p.primary=leader||'neutral';
 p.week.push(axes.map(k=>Math.round(p.levels[k])));
 if(p.week.length>8)p.week.shift();
}
function ensureInclination(s){
 let p=s.inclination;
 if(!p||p.v!==1||!Array.isArray(p.active)||!Array.isArray(p.week)||p.week.length>8||
    !p.week.every(row=>Array.isArray(row)&&row.length===axes.length&&row.every(Number.isFinite))||
    !Number.isInteger(p.days)||!axes.every(k=>Number.isFinite(p.levels?.[k])&&p.levels[k]>=0&&p.levels[k]<=100)||
    !p.active.every(k=>axes.includes(k))||!(p.primary==='neutral'||p.active.includes(p.primary))){
  p=s.inclination={v:1,days:0,through:'',levels:Object.fromEntries(axes.map(k=>[k,0])),active:[],primary:'neutral',week:[]};
  // Replay evidence only. No action, RNG, story, award or plan is replayed.
  for(const log of (s.logs||[]).slice(-400))if(log?.date<s.date)inclinationDay(p,log);
 }
 s.goal=p.primary;
 return p;
}
function recordInclination(s,log){
 const p=s.inclination,old=p.primary;
 inclinationDay(p,log);
 s.goal=p.primary;
 if(old!==s.goal){
  const text=s.goal==='neutral'?'最近的生活换了节奏，我想给自己留一点余地。':
    '生活倾向 · '+goals[s.goal]+'。'+inclinationThought[s.goal];
  growthRemember(s,text,log);
 }
}
function inclinationBonus(s,k){
 return k===s.goal?2:s.inclination.active.includes(k)?1:0;
}
function plannerAxis(s){
 if(s.growth?.auto===false)return 'neutral';
 const others=s.inclination.active.filter(k=>k!==s.goal);
 const day=utc(s.date)/DAY;
 return others.length&&day%4===0?others[Math.floor(day/4)%others.length]:s.goal;
}
// A quiet day offers one optional suggestion. Preview and dismissal cost nothing.
const inclinationIdeas={
 enjoy:[['coffee9','听说咖啡店出了新饮品，想去尝一尝。'],['rest','阳光正好照到枕边，想回去小睡一会儿。']],
 love:[['coffee9','想找个靠窗的位子，给予安写张小卡片。'],['workout','想去操场慢慢跑几圈，想想下次见面聊什么。']],
 study:[['homework9','那份采访稿还有两处没改完，想趁现在补上。'],['class','图书馆靠窗的位子，说不定今天还能抢到。']],
 career:[['class','想去图书馆看看前几届的实习报道。'],['homework9','想把这次的专业作业改成一份拿得出手的作品。']],
 friends:[['coffee9','可可说那家咖啡店换了菜单，想去看看。'],['workout','若曦推荐了新跑法，今天去试试吧。']],
 fit:[['workout','想去操场跑两圈，看看自己进步了没有。'],['rest','昨天跑得有点累，想留出一限好好休息。']]
};
function inclinationIdea(s){
 const day=utc(s.date)/DAY;
 if(s.growth.auto===false||!s.inclination.active.length||day%5||s.routine||s.planned?.[s.date]||
    s.noon||s.pending||s.flow||campusNeeds(s)||s.ideaSkipped===s.date||s.cash<260||s.stress>=65)return null;
 const list=s.inclination.active,n=Math.floor(day/5),k=list[n%list.length];
 const options=inclinationIdeas[k];
 for(let j=0;j<options.length;j++){
  const [id,line,who]=options[(Math.floor(n/list.length)+j)%options.length];
  if(s.plan.some(p=>p.id===id)||acts[id][2]>s.cash)continue;
  const slot=(off75(s.date)?[]:s.plan.length===8?[3,7,1,6,4]:[3,1,4]).find(i=>{
   const p=s.plan[i];
   return !p.fixed&&!p.manual&&!p.meet&&!['job','martShift','live','shoot','model','consult','meeting'].includes(p.id)
    &&allowed(s,id,i)&&!lockedStory(s,s.date,i);
  });
  if(slot!=null)return {id,line,who,slot};
 }
 return null;
}

;
// Progress is derived from actions that actually happened. No UI clocks or RNG.
const traitDefs={
 home:{name:'宅家派',goal:'enjoy',keys:['home','rest','partner','quiet'],desc:'独处或在家看电影时，能额外减轻压力。',voice:'今晚的座位我订好了，沙发靠窗那一头。',bonus:{stress:-1}},
 sweet:{name:'甜食爱好者',goal:'enjoy',keys:['cafe','bake','coffee9'],desc:'自己选零食时偏爱甜点。吃甜点或探店时，更容易分辨味道的细微差别。',voice:'想找回小时候那块奶油蛋糕的味道。',bonus:{taste:.04,mood:1}},
 food:{name:'寻味客',goal:'enjoy',keys:['club','cafe','dinner','cook','solo','shoot','bake'],desc:'尝新菜或亲自下厨时，厨艺增长更快。',voice:'我把去过的店标在地图上，连起来像一条河。',bonus:{cook:.04,taste:.03}},
 photo:{name:'光影收藏家',goal:'study',keys:['photo','shoot','travel','business','retouch','assist'],desc:'外拍时更擅长捕捉细节，照片和短片都能受益。',voice:'早晨七点半的白墙上，会长出另一棵树。',bonus:{photo:.04,edit:.025}},
 study:{name:'笔记控',goal:'study',keys:['homework9','class','review','consult','press','seminar','tutor','column'],desc:'自习或整理笔记时，更容易记住课堂重点。',voice:'这个问号我想自己擦掉。',bonus:{study:.32}},
 love:{name:'两人时光',goal:'love',keys:['date','cook','partner','letter'],desc:'散步、下厨或一起看电影时，两人更有默契。',voice:'有件小事想当面讲给予安听。',bonus:{bond:.32,trust:.15}},
 social:{name:'朋友的集合点',goal:'friends',keys:['friends','cafe','talk','walk','dinner','meeting','volunteer','garden'],desc:'与朋友相聚时，心情会额外变好一点。',voice:'有四把椅子就够了，地点随你们挑。',bonus:{mood:1}},
 sport:{name:'追风的人',goal:'fit',keys:['walk','workout','travel','swim','danceFit'],desc:'散步、跑步或出游时，运动能力积累更快。',voice:'今天跑到树荫那头，再想要不要继续。',bonus:{sport:.22,stress:-1}},
 work:{name:'镜头搭档',goal:'career',keys:['model','edit','shoot','train','live','business','brand','improv','assist','column'],desc:'参与拍摄和制作时，上镜和剪辑能力提升更快。',voice:'我想把刚才那段笑场也剪进去。',bonus:{camera:.035,edit:.035}},
 care:{name:'睡前仪式',goal:'fit',keys:['spa','family','solo','practice','thrift'],desc:'做饭、打给家人或敷面膜时，能多放松一会儿。',voice:'洗好杯子，关掉通知，今晚就到这里。',bonus:{stress:-1,mood:1}}
};
for(const [name,keys] of Object.entries({sport:['go75Rivers','go75Gym','go75Arcade','stretch'],home:['night75Early'],study:['night75Prep','go75Read','go75Desk'],care:['night75Care'],work:['night75Cut','go75Collab'],social:['night75Call'],food:['go75Soup','go75Taste'],sweet:['go75Cake','go75Taster']}))traitDefs[name].keys.push(...keys);
const growthIds=Object.keys(traitDefs);
const isGrowthSweet=log=>(log.snacks||[]).some(k=>['巧克力','曲奇','奶茶','小蛋糕','冰淇淋','焦糖布丁','桂花奶茶','草莓小蛋糕'].includes(k));
function growthRemember(s,text,log){
 const g=s.growth;
 g.history.unshift({date:s.date,text});
 g.history.length=Math.min(48,g.history.length);
 if(log)log.notes.push(text);
}
function growthMeasure(s,log,replay=false){
 const g=s.growth,keys=log.late75?[...log.keys,log.late75]:log.keys||[];
 for(const id of growthIds){
  const t=traitDefs[id],hits=keys.filter(k=>t.keys.includes(k)).length+(id==='sweet'&&isGrowthSweet(log)?1:0);
  const gain=hits?8+Math.min(2,hits-1)*2:-3;
  g.levels[id]=clamp(g.levels[id]+gain);
  if(g.active[id]&&g.levels[id]<30){
   delete g.active[id];
   if(!replay)growthRemember(s,'「'+t.name+'」慢慢淡了，最近的日子有了新的节奏。',log);
  }else if(!g.active[id]&&g.levels[id]>=60){
   g.active[id]=true;
   if(!replay)growthRemember(s,'养成「'+t.name+'」 '+t.voice,log);
  }
  if(!replay&&g.active[id]&&hits)fx(s,Object.fromEntries(Object.entries(t.bonus).map(([k,v])=>[k,skillGain(s,k,v*.65)])));
 }
}

function completedNight77(log,k,rec){
   if(kind76(k)<0||rec?.id==='empty')return false;
   if(k!=='night75Snack'||rec)return true;
   // In 7.5 an empty drawer left the action key intact. Daytime snacks don't prove a supper.
   return Array.isArray(log.notes)&&log.notes.some(n=>typeof n==='string'&&n.startsWith('夜宵 · 从背包取出一份'));
}
// 7.5/7.6 stored the generated outing label, but no separate party field.
// Only trust an exact outing in a completed slot. Encounter notes and plans
// do not show that an invitation actually took place.
function withZhou77(log,i){
 if(typeof log.date!=='string'||!out75(log.date,i))return false;
 if(Object.hasOwn(log.with77||{},i))return log.with77[i]==='zhou';
 if(log.intent?.[i]&&log.intent[i]!=='M')return false;
 const key=log.keys[i],label=log.actions?.[i];
 if(!Object.hasOwn(acts,key)||typeof label!=='string'||!label.endsWith(' · 予安'))return false;
 return Object.values(outing75.spots).some(a=>a.actions.includes(key)&&
  label===a.name+' · '+acts[key][0].replace(a.name,'')+' · 予安');
}
function spentTimeWithZhou78(log){
 return (log.keys||[]).some((k,i)=>['date','partner','cook'].includes(k)||withZhou77(log,i))
}
function ensureGrowth(s){
 ensureInclination(s);
 let g=s.growth;
 if(!g||!g.levels||!g.active||!Array.isArray(g.history)||!g.stories){
  g=s.growth={levels:{},active:{},history:[],stories:{},counts:{},auto:true,day:''};
  const start=s.id==='june'?{home:83,sweet:70,food:73,photo:45,work:42,love:49,social:33}:{social:15,study:16,photo:14};
  for(const id of growthIds){
   g.levels[id]=start[id]||0;
   if(g.levels[id]>=60)g.active[id]=true;
  }
  for(const log of (s.logs||[]).slice(-35))growthMeasure(s,log,true);
 }
 // 7.7 and older check this field to identify an initialized habit record.
 g.counts??={};
 return g;
}
function growthLeading(s){
 const g=s.growth;
 if(!g||g.auto===false)return [];
 return growthIds.filter(id=>g.active[id]&&(id!=='love'||s.flags.met)).sort((a,b)=>g.levels[b]-g.levels[a]);
}
function growthGoal(s){
 const id=growthLeading(s)[0];
 return id?traitDefs[id].goal:null;
}
// Pure, date-based suggestions. Contracts, low funds and manual plans take priority in routine().
function growthPlan(s,a){
 const g=s.growth;
 if(!g||g.auto===false)return;
 const d=utc(s.date)/DAY,leading=growthLeading(s);
 if(d%3!==0||!leading.length)return;
 const keys=traitDefs[leading[(d/3)%Math.min(3,leading.length)]].keys;
 if(a.some(k=>keys.includes(k)))return;
 for(let j=0;j<keys.length;j++){
  const k=keys[(Math.floor(d/5)+j)%keys.length];
  if((acts[k][2]>0&&s.cash<acts[k][2]+100)||(acts[k][5]>0&&s.stress>=60))continue;
  for(let i=0;i<3;i++){
   const slot=(Math.floor(d/4)+i)%3;
   if(allowed(s,k,slot*2+1)){a[slot]=k;return}
  }
 }
}
const growthScenes=[
 ['photo','food','镜头里的热气','拍菜前，知晴把镜头压低了一点。原来汤锅上方还藏着一座倒过来的城。',{camera:.35,taste:.25}],
 ['home','work','沙发边的剪辑台','片尾字幕刚滚完，知晴忽然明白那段转场该怎么剪了。她抱着靠枕把片子剪到了最后。',{edit:.4}],
 ['social','sweet','四分之一','可可拿着尺子分蛋糕。最后剩下的那颗草莓，四个人互相推了五分钟。',{ke:3,mian:2,ruo:2}],
 ['love','food','交换围裙','知晴把勺子递给予安。「今天你当试吃员，得写评语的那种。」他连同空碗一起递回一张满分卷。',{zhou:3,cook:.35}],
 ['study','sport','跑道上的笔记','一圈背一个知识点，跑完都还记得。知晴在笔记旁边画了一双小跑鞋。',{study:2,sport:2}],
 ['care','home','一晚好梦','最后一集还剩五分钟，知晴已经睡着了。多出的那点时间，她打算留给明早的自己。',{stress:-3}],
 ['study','photo','空白页','订在课堂笔记里的几张随拍，串起了老师刚刚讲完的报道。知晴写下了自己的第一行标题。',{study:2,photo:.25}],
 ['work','social','片尾名单','剪到片尾，知晴给帮她举过灯、守过包的朋友都加上了名字。连猫也有个职务，现场监制。',{biz:.3,mian:2}]
];
function growthDay(s,log){
 const g=ensureGrowth(s);
 if(g.day===s.date)return;
 g.day=s.date;
 growthMeasure(s,log);

 for(const [a,b,name,text,effect] of growthScenes){
  if(g.stories[a+b]||!g.active[a]||!g.active[b])continue;
  if(!log.keys.some(k=>traitDefs[a].keys.includes(k)||traitDefs[b].keys.includes(k)))continue;
  fx(s,effect);g.stories[a+b]=s.date;
  growthRemember(s,'《'+name+'》'+heroLine(s,text),log);break;
 }
 // Honor only a reward already earned but not yet paid in a 7.7 save.
 const legacy=g.wish;
 if(legacy?.payout77===true&&legacy.done===true&&legacy.n>=legacy.target){
  delete legacy.payout77;
  fx(s,{mood:5,stress:-2})
 }
}

// Fixed dialogue branches. Idle chats use a local rotation, never the simulation RNG.
// Each answer has the player's line, immediate text, a change, and an optional next-day echo.
const chatTopics = {
  ke:[
    ['我在校门口发现一家没有招牌的小店。老板说只卖一种馄饨，我数了数，碗也只有六只。',
      ['你先替我尝一个，我要听现场解说。','选手入水！等等，刚下一锅，解说员眼镜全白了。',{taste:.1},'补个赛果，六只碗都是老板女儿自己烧的。最小的那只给她爸吃。'],
      ['问问老板，介不介意被拍？','她说可以拍手，等一下，她要先摘掉小熊袖套。',{stress:-1},'她又改主意了。她说小熊也是家里一员，得让它上镜。']],
    ['我听了一遍自己录的开场白，二十秒说了八个「然后」。',
      ['试试把我当成唯一的听众。','夏知晴，听好了！我今天想跟你讲一颗荷包蛋的故事。',{live:.1},'录好了。可我剪了好久，还是舍不得剪掉最开始喊你名字那一下。'],
      ['数一下我平时说了多少次「就是」。','你等会儿，我要把计数器换成三位数的。',{mood:2},'昨晚笑着笑着就录完了，这一版只剩一个「然后」。']],
    ['我爸拍了个六分钟的视频教我包馄饨。镜头全程对着他的眉毛。',
      ['他是不是以为自己在打视频电话？','还真是。最后一句是「可可，你怎么一直不吭声？」',{mood:2},'今天重新打了。跟着包了四个，两个像元宝，两个像破船。'],
      ['要不要给叔叔寄个手机支架？','等一下，我先教他怎么用两筒挂面搭一个。',{edit:.1},'两筒挂面挺稳的。这次甚至拍到了我妈在旁边偷偷指挥。']],
    ['有个球赛缺临时解说，一想到拿麦克风，手心都湿了。',
      ['第一句我来当观众，发过来吧。','「今天场上最紧张的人，正在跟您说话。」你笑了没？',{stress:-1},'试音老师也笑了。他说这句可以不用改。'],
      ['我帮你做个手写提词板。','写四个字就行，记得呼吸。',{mood:2},'照着写了，夹在了手机壳里。']]
  ],
  zhou:[
    ['小馆刚收摊，今天最后一份布丁被人放回了冰箱。猜猜谁留的？',
      ['学长，我猜它在等一个手抖的摄影师。','那得再做一份，万一第一张又拍糊了呢？',{taste:.1},'给你看标签上那行小字，摄影师专用，允许重拍。'],
      ['你也尝一口呀，别光顾着做。','刚尝了。好像有点苦，不过我妈说正好。',{mood:2},'把焦糖提前十秒关火了。这回我们俩都说好。']],
    ['我把店里的旧菜单从抽屉里翻出来了。最早一页是我妈的字，字比菜名还小。',
      ['拍下来吧，连油渍也别修掉。','那你会看到右下角有一只手印。六岁，我按的。',{photo:.1},'照片洗出来了。我妈拿放大镜看了半天，说我小时候手可真小。'],
      ['那时候卖得最好的是哪道菜？','蛋炒饭。那年我吃了一个暑假，开学第一天还跟老师点。',{cook:.1},'找到了当年的搪瓷碗，今天照着旧方子试了一份。']],
    ['今天学了个新菜。第一锅卖相很漂亮，第二锅好吃。要你选呢？',
      ['好吃的那锅。不好看就让我拍近一点。','你这摄影师还管救场啊。',{taste:.1},'把第二锅切成小块重新摆了盘。这下不用二选一了。'],
      ['先给我讲讲你最满意哪一步。','翻锅那下。没撒，店里没人鼓掌，我自己偷偷比了个耶。',{mood:2},'我妈看监控发现了。她重复播放了三遍。']],
  ],
  couple:[
    ['明天第一声闹钟，你想听什么？',
      ['听你叫我起床嘛，再赖五分钟。','好。第一声叫知晴，第二声叫小懒虫。',{spark:.8},'醒了没？我刚刚小声叫了两遍。第三声要改成「早餐好了」了。'],
      ['明天你多睡会儿，我来叫你。','难得有人接我的早班，那我敢把闹钟关了。',{trust:.8},'一睁眼先看手机。这还是我头一回盼着有人催我起床。']],
    ['忙完了。突然很想听听你今天最快乐的五分钟。',
      ['现在呀。你收工了，我就能独占你了。','那我再加五分钟。围裙都解了，谁叫也不回去。',{spark:.8},'昨天那五分钟后来有多长，你猜？我看通话记录都吓了一跳。'],
      ['先说你的，我今天想听你讲。','有个小姑娘把盘子擦得干干净净，跟我说想拜师。她四岁。',{trust:.8},'小徒弟又来了，今天带了她自己的小勺子。']],
    ['见习申请表我填到最后一栏，写着「最想学会的东西」。我居然卡住了。',
      ['就写你上次念叨的那碗清汤。','你记得？我以为那天你听到一半就睡着了。',{bond:.75},'交上去了。我写，想学会做一碗让人愿意坐下来慢慢喝的汤。'],
      ['要不要想想，哪道菜你最想做给自己吃？','这么一问还真有。我想学做一人份的小火锅。',{trust:.8},'师傅回了四个字，「记得留座」。他也想试试。']]
  ],
  mian:[
    ['刚剪完一段片子，主人公有七秒没说话。我已经把那七秒删掉又放回去四次了。',
      ['先闭眼听一遍，她在干什么？','手指一直在折糖纸。我刚才竟然没注意到。',{edit:.1},'把糖纸的声音留了下来。试映时，最后一排有人跟着捏了一下手心。'],
      ['放一晚吧，明天再看。','嗯，我把文件名改成了「睡醒再说」。',{mood:2},'睡醒再说，终版。只改了一个切点。']],
    ['我在收集一座城早上醒来的声音。卷帘门、电车，还有楼下卖早点的人。',
      ['我最喜欢第一把钥匙转进门锁的声音。','咔哒。然后世界忽然有了室内和室外。',{edit:.1},'今天录到了一串钥匙，店主试到第五把才找对。我想用它开场。'],
      ['把你自己按下录音键的那声也留下。','你怎么知道我每次都剪掉它？',{stress:-1},'我留了。还有开机前那一下吸气。']],
    ['有人问能不能把采访里说错的话剪掉。他当时笑得其实很好看。',
      ['让他自己选吧，发两版给他。','好。我给两个文件都取了很普通的名字。',{biz:.1},'他选了没说错的版本。另一段，他想单独留给家里看。'],
      ['问问他愿不愿意再录一遍？','他松了口气。约好了，换个没那么亮的地方。',{stress:-1},'重录时他自己笑出来了，这次他说可以留。']]
  ],
  ruo:[
    ['操场上有个人每次都反着跑。今天第三圈，我俩已经互相点了六次头。',
      ['第七次试试打个招呼？','报。对方抢先了，问我是不是也刚下课。',{stress:-1},'这回她带了两瓶水。总算知道人家叫什么了。'],
      ['那你也试试反着走一圈。','换个方向才发现，看台背面全是爬山虎。',{sport:.35},'找到了条新路线。最好的地方是最后两百米在树荫里。']],
    ['今天没带秒表。跑到一半我抬手看了四次空手腕。',
      ['那你记得沿路看见什么了吗？','一只很凶的鹅。谢谢它，我最后一段很快。',{mood:2},'鹅还在。教练说它比我们出勤都勤。'],
      ['下次试试跟着呼吸走。','刚试了一圈。原来我平常开头就跑得太急。',{sport:.35},'前两圈慢了一点，反而能一口气跑到终点。']],
    ['新队员问我比赛前怎么才能不紧张。我说先把鞋带系成双结。',
      ['因为系鞋带的时候不用看别人？','嗯。蹲下来，眼前就只剩自己的跑道。',{discipline:.4},'她今天跑完，蹲下来帮我把松掉的鞋带也系了。'],
      ['可你平常只系一个结呀。','小声点。我紧张的时候才系两个。',{mood:2},'今天说漏嘴了。全队都低头看我鞋带。']]
  ],
  su:[
    ['两块布同一个色号，窗边看竟然差了三度。你猜我最后信哪个？',
      ['信自然光，再拍张背光的给我看看。','背光一看，连里衬的花都能数清。',{photo:.1},'换了里衬。今天再拍，终于不用跟太阳斗智斗勇了。'],
      ['让它们各自有个名字吧。','一块叫早八，一块叫睡到自然醒。',{style:.1},'居然有人追着问，睡到自然醒还有没有货。']],
    ['今天收到一封好长的买家留言。她想要能装进一本口袋书的裙子。',
      ['先放一本进去，走两步试试。','走两步没事，第三步裙子开始往一边歪了。',{style:.1},'两边分开做了内袋。今天穿着去取件，终于能腾出手拆快递。'],
      ['问问她，最喜欢随身带哪本书？','一本诗集。明天我拿着书去打样。',{stress:-1},'找到同一版了。书里还夹着上一位读者的车票。']],
    ['翻到高中班服的设计稿了。你画了一朵花，我画了十二个口袋。',
      ['花要是绣在袖口会不会更好看？','等一下，我抽屉里还有一截蓝线。',{style:.1},'绣完了。花瓣有点歪，跟你当年画的一模一样。'],
      ['十二个口袋得装多少东西呀？','准考证、铅笔、给你的纸条，剩下九个装零食。',{mood:2},'找到当年的纸条了。上面写着「放学记得等我」。']]
  ],
  wang:[
    ['看到你们交的照片，我想问个老问题。按下快门前，你最先看哪儿？',
      ['我先看画面里的人在看哪儿。','很好。下次把目光尽头的东西也拍一张。',{photo:.1},'我把上届学生拍的两张对照照发到班群了。你看看第二张里那把空椅子。'],
      ['我先看光，尤其是落在边角的光。','试着沿同一条街走两次，上午一次，傍晚一次。',{study:.5},'翻到我以前的笔记。那时我写的是「太阳会替你换一座城」。']],
    ['下次采访，如果对方只肯答一个问题，你会问什么？',
      ['您今天出门前，最后做了什么？','好。小问题里能藏进很多生活。',{study:.5},'我今天留意了一下，出门前最后一件事，是把猫从相机包里抱出来。'],
      ['您最想我替您记下哪件事？','把选择权交给对方，这一点很好。',{stress:-1},'我把这道题带到讨论课上了。有人说，自己会先把录音笔收起来。']],
    ['学校在整理旧底片，有一卷没写时间，只拍了食堂的窗户。',
      ['能从玻璃上的倒影找线索吗？','放大后看见旧校车了，还能认出车牌。',{photo:.1},'查到了。那辆车只在校庆借用过一天，时间一下就准了。'],
      ['问问当年负责开窗的人呢？','后勤处找到了退休的师傅。我去打个电话。',{study:.5},'师傅记得这卷照片。那天刚换完玻璃，他请同事拍照留念。']]
  ],
  dorm:[
    ['各位，假如 306 有门牌以外的名字，叫什么？',
      ['四人深夜食堂。','申请担任试吃部主任。',{ke:.5},'主任已上岗。第一份报告，饼干碎不能放在床上吃。','ke'],
      ['一部还没拍完的电影。','片名我想好了，《等最后一个人回来》。',{mian:.5},'我剪了十秒片头，全是开门声。','mian'],'ke'],
    ['我捡到一根数据线，四个接头，五种胶带。谁的？',
      ['先别扔，它见证了我们多少个夜晚。','我提名它当第五位室友。',{mian:.5},'第五位室友已经有专属抽屉了。','mian'],
      ['可可，奶茶色那截是不是你缠的？','是我，草莓色那截也是。',{ke:.5},'我又买了卷柠檬黄的。为了延续传统。','ke'],'ruo'],
    ['群公告征集，睡前只许说一句话，你们选哪句？',
      ['明天第一节在哪间教室？','你成功让三个人同时打开了课表。',{ruo:.5},'课表已置顶。睡前请自行查阅。','ruo'],
      ['你们睡了吗？','完了，这句说完至少再聊一个小时。',{ke:.5},'昨天的群聊记录有一百多条。第一条就是「睡了」。','ke'],'mian']
  ]
};
// Active invitations to talk when the latest message doesn't ask a question.
const chatStarts={
  ke:[['可可，你的探店清单更新了吗？','新添了一家面店，店主会把葱花撒成爱心。',{taste:.1},'发现了，爱心是个漏勺。老板娘说一打开店就用到现在了。'],['今天有什么值得开心的小事？','我爸学会了发语音。七条，每条都在问我听没听见。',{mood:2},'老唐已经进阶到会发自拍了。第一张拍的是天花板。']],
  zhou:[['学长，给我讲个后厨的秘密吧。','我妈给番茄牛腩加一点点橙皮。别告诉她是我说的。',{cook:.1},'我妈看见了。她让我补一句，橙皮一定要把白瓤刮干净。'],['布丁表面怎么才不会起泡呀？','蛋液过筛，别急着搅，放一会儿再烤。',{taste:.1},'今天特地做了一杯没过筛的，差别还真大。']],
  couple:[['想你啦，分我两分钟好不好？','分你十分钟。先问一句，今天过得好吗？',{spark:.65},'昨天剩下的话，今天继续说给我听吧。'],['下次换我给你做早餐，你点菜。','一份煎蛋，边缘焦一点。最好你也坐下来一起吃。',{trust:.65},'小纸条上又偷偷加了一项，两个人都不用赶时间。']],
  mian:[['你最近在剪什么？','一段没有对白的散步。影子走得比人快。',{edit:.1},'我把镜头倒着放了一遍，影子像在等人。'],['今天想听你说件小事。','校门口那棵树，我每次拍它都有同一只猫。',{mood:2},'今天猫没来。镜头开了三分钟，还是在等它。']],
  ruo:[['你跑步的时候都想什么？','先想终点，跑着跑着，就开始想晚上吃什么。',{sport:.35},'补充一下，最后一圈通常在想还能不能赶上食堂。'],['今天有好好休息吗？','休了半天。坐在看台上听了一整场球。',{mood:2},'昨天才发现，从看台最后一排能看到湖。']],
  su:[['雨桐，换季最适合先买什么？','先把衣柜翻一遍。你忘在最底下那件往往最合适。',{style:.1},'我也翻了一遍。找到了一袋去年找了半天的纽扣。'],['今天接到过什么特别的订单吗？','有人要同色的两条围巾，给自己和家里的狗。',{mood:2},'她发来试戴图了。狗看起来比她还满意。']],
  wang:[['老师，成片总觉得少了点什么。','试试把第一张抽掉。你会发现故事从哪里开始。',{photo:.1},'还有，原片别删。过段时间再看，答案也许不同。'],['老师，写采访提纲时该先想什么？','先想你真正好奇什么。别急着替对方写答案。',{study:.5},'我把两份提纲放在资料夹里了。有空可以看看。']],
  dorm:[['306，有人在吗？','在！谁又忘记带钥匙啦？',{ke:.5},'我发起了一场投票。忘带钥匙次数最多的，居然是我自己。','ke'],['大家手机里最后一张照片拍了什么？','一双跑鞋。拍的时候正好飞进来一只蝴蝶。',{ruo:.5},'我拍的是月亮。刚刚把你们的照片拼在了一起。','mian']]
};
// A familiar voice can suggest a new topic when a habit has taken hold.
// Sharing these thoughts is optional and never schedules or spends money.
const chatHabitLines=[
  ['home','zhou','今天想窝着看剧。你有没有看一半睡着的片子？','有一部，三次都没熬过片头。第四次才发现我开的助眠频道。',{mood:2},'这次我记得把片名拍下来了。真有这部电影。'],
  ['love','zhou','想跟你交换一件今天看到的小事。','有人把萝卜刻成了月亮。我试了一下，刻出一颗陨石。',{bond:.8},'那颗陨石被我妈拿去炖汤了。'],
  ['sweet','ke','你能不能吃出奶油里的一点点盐？','等一下，要严谨。我去找两块散装小蛋糕做对照。',{taste:.1},'认真做了笔记。最后一行是，跟你分着吃的时候最好吃。'],
  ['food','ke','今天的探店暗号定成「再加点葱」吧。','收到！连说三遍就代表，快把菜单拍下来。',{taste:.1},'试了一遍。老板多给了我一整捆葱。'],
  ['photo','mian','最近我连喝汤都在找光线，你有过吗？','有。我一进房间就听这里适不适合录音。',{photo:.1},'发现一间很适合的屋子。窗帘厚，门缝里就是湖光。'],
  ['work','mian','我有段笑场，剪掉还是留着？','如果你看见自己笑也会跟着笑，那就留着。',{edit:.1},'我也留了一次。短片最后两秒，算是我第一次客串。'],
  ['sport','ruo','今天不计时，我们比谁沿路捡到的颜色多。','我先报一个，跑道尽头那把伞，蓝得像在漏水。',{sport:.4},'昨天捡了七种颜色。今天下过雨，一地都是彩虹。'],
  ['care','ruo','我准备早点关灯了。明天的事明天再想。','收到。先让闹钟也睡一觉。',{stress:-1},'早。昨天我跟着提前关机，今早居然比闹钟早醒了两分钟。'],
  ['study','wang','老师，我把笔记里的问号全圈了起来。','挑一个没解决的，专门为它拍一组照片试试。',{study:.5},'拍完了别忙着写结论。换个位置再看一次。'],
  ['social','su','最近和室友常聚，忽然想念高中那张小方桌了。','桌角有个洞，咱俩往里塞过多少张传话纸条啊。',{stress:-1},'我翻到那张毕业合照了。你把手搭在桌角上，刚好盖住那个洞。']
];
function chatHabit(s,key){
  const pool=chatHabitLines.filter(([id,to])=>to===key&&s.growth?.active?.[id]&&(id!=='love'||s.flags.dating)&&s.chat.sharedTraits?.[id]!==s.date.slice(0,7));
  if(!pool.length)return null;
  const [id,,...line]=pool[0];line.trait=id;return line
}
const chatKeys=['dorm',...Object.keys(people)];
function chatAllowed(s,key){
  return wxReady(s,key)&&chatKeys.includes(key)&&(key!=='zhou'||!!s.flags.met)
}
function chatPush(s,key,text,from,date,topic=null){
  if(!chatAllowed(s,key)||typeof text!=='string'||!text.trim())return;
  const t=s.chat,thread=t.threads[key];
  if(key==='dorm'&&!['ke','mian','ruo','me'].includes(from))from='ke';
  thread.push({text:heroLine(s,text).slice(0,240),from,date,read:from==='me',seq:++t.serial,...(topic?{topic}: {})});
  if(thread.length>32)thread.shift()
}
function ensureChat(s){
  const fresh=!s.chat||typeof s.chat!=='object'||Array.isArray(s.chat);
  if(fresh)s.chat={};
  const t=s.chat;
  for(const k of ['threads','sent','later','turn','times'])if(!t[k]||typeof t[k]!=='object'||Array.isArray(t[k]))t[k]={};
  if(!Number.isSafeInteger(t.serial))t.serial=0;
  for(const k of chatKeys){
    if(!Array.isArray(t.threads[k]))t.threads[k]=[];
    if(!wxReady(s,k))continue;
    if(!chatAllowed(s,k)){t.threads[k]=[];delete t.later[k];continue}
    if(!Number.isSafeInteger(t.turn[k]))t.turn[k]=0;
    if(!Number.isSafeInteger(t.times[k]))t.times[k]=0;
  }
  if(fresh){
    const first=s.date==='2026-09-01';
    chatPush(s,'dorm',first?'306 的新室友们，群建好了！谁有剪刀？我被自己的行李打败了。':'拍到了四个挨在一起的空位。下回见面按老位置坐吧。','ke',s.date);
    chatPush(s,'dorm',first?'剪刀在窗边，我来帮你拆。':'我的位置还是靠窗的那个。','ruo',s.date);
    if(s.date==='2027-06-01'){
      chatPush(s,'mian','六月的课表我抄了一份，红圈是要交材料的日子。别让它压在工作表下面。','mian',s.date);
    }
    chatPrompt(s,'ke',s.date);
  }
  if(s.flags.met&&!t.threads.zhou.length){
    chatPush(s,'zhou',s.flags.dating?(s.flags.together?'出门前给你写了张便签。找不着的话，看看冰箱上那只小磁铁。':'我收工啦。今天想听你说说学校的事。'):'你好，夏知晴。我是美食社的周予安。菜单有新菜，先告诉你。','zhou',s.date)
  }
  return t
}
function chatAdd(s,key,text,from=key){
  ensureChat(s);
  chatPush(s,key,text,from,s.date)
}
function chatPrompt(s,key,date){
  if(!chatAllowed(s,key))return;
  const t=s.chat,idx=t.turn[key]++,deck=key==='zhou'&&s.flags.dating&&idx%2===0?'couple':key;
  const n=idx%chatTopics[deck].length,line=chatTopics[deck][n];
  // During long fast-forward stretches, avoid sending the same question twice.
  if(t.threads[key].some(m=>m.text===line[0]&&date<shift(m.date,150)))return;
  chatPush(s,key,line[0],line[3]||key,date,[deck,n])
}
function chatMenu(s,key){
  if(!chatAllowed(s,key)||s.chat.sent[key]===s.date)return [];
  const t=s.chat,h=t.threads[key].at(-1),topic=h?.topic;
  let replies=[];
  if(Array.isArray(topic)&&(topic[0]===key||key==='zhou'&&s.flags.dating&&topic[0]==='couple')&&Number.isInteger(topic[1])){
    const prompt=chatTopics[topic[0]]?.[topic[1]];
    if(prompt&&prompt[0]===h.text)replies=prompt.slice(1,3);
  }
  if(!replies.length){
    let base=chatStarts[key==='zhou'&&s.flags.dating?'couple':key];
    replies=base.slice();
    if(t.times[key]%2)replies.reverse();
  }

  const extra=chatHabit(s,key);
  if(extra)replies.push(extra);
  return replies
}
function chatChoices(s,key){
  ensureChat(s);
  return chatMenu(s,key).map(x=>x[0])
}
function chatSend(s,key,index){
  const t=ensureChat(s);
  if(!chatAllowed(s,key))return '还没加上好友';
  if(t.sent[key]===s.date)return '今天已经聊过了，明天再聊吧';
  const a=chatMenu(s,key);
  if(!Number.isInteger(index)||index<0||index>=a.length)return '这句话暂时不能发';
  const [text,answer,delta,echo,speaker]=a[index],from=speaker||key;
  t.sent[key]=s.date;t.times[key]++;
  if(a[index].trait)(t.sharedTraits??={})[a[index].trait]=s.date.slice(0,7);

  chatPush(s,key,text,'me',s.date);
  chatPush(s,key,answer,from,s.date);
  for(const m of t.threads[key])m.read=true;
  if(echo)t.later[key]={date:shift(s.date),text:echo,from};
  fx(s,{communication:.04,...(key==='dorm'?{}:{[key]:.65}),...delta});
  return '已收到'+people[from]+'的回复'
}
// Follow through on concrete choices; don't replay a line from an alternative branch.
function chatStory(s,e,c){
  const f=s.flags;
  const post=(key,t,from=key)=>chatAdd(s,key,t,from);
  ensureChat(s);
  switch(e.id){
    case 'firstTable':
      post('dorm',f.privatePic?'已设成聊天背景。谢谢你把这张留给我们四个。':f.groupPic?'第二张发来啦。等大家都点头，咱们再决定发到哪里。':f.handsPic?'照片过审了！编辑问左边那只手为什么还攥着半块饼干。':'把拍立得夹进笔记本了，不许偷看我写了什么。','mian');break;
    case 'namePhoto':
      if(f.startLine)post('ruo','那张起跑照我存了。我妈一眼就认出了我的鞋。');
      else if(f.photoPair)post('zhou','《慢了半步》洗两张吧。那一秒我其实连凳子在哪儿都没找着。');
      else if(f.puddingPic)post('zhou','署名想好了，周予安，职业举盘。');break;
    case 'breakfastNote':post('zhou',f.bellStory?'门铃有点卡，你一推门它就响。我妈说它也认人。':f.pudding09?'09 号在冰箱第二层。姓名那栏写了个「晴」。':'值班同学送回来的盘子摞得整整齐齐。谢了，摄影师。');break;
    case 'ferryDate': case 'secondChance':post('zhou',f.dating?'我把你的备注改了三遍。最后还是改回知晴，多加了一颗小小的心。':f.justFriends?'很高兴咱们说清楚了。下次社团见，记得带相机。':'今天谢谢你肯听我慢慢说完。');break;
    case 'oldFinish':if(f.ruoPromise)post('ruo','今天那些话，我想自己跟教练说。你陪我走到这儿就够了。');break;
    case 'channelStart':post('dorm',f.channel?'馄饨摊老板又来了。他问当我们的首位粉丝有没有奖状。':f.dormMenu?'寝室菜单第一条，鲜虾馄饨。小心，收款章还没干！':'校刊寄来样张了！老板问能不能替他多留两份。','ke');break;
    case 'firstKey':post('zhou',f.together?'你的杯子在左边。那七个勾我擦了半天，还看得到。':f.spareKey?'备用钥匙收好了吧？你来之前给我打个电话。':f.sundayDinner?'周日的晚饭我记下了。钥匙上那个小布丁是我妈挑的。':'周五我来替班。和室友玩得开心点。');break;
    case 'xLastMinute':post('dorm','新年快乐！去年说过的糗话今天起不许拿来当群名。','ke');break;
    case 'fourVoices':post('mian',f.privateFilm?'文件只发到咱们群里了，片尾看完再关。':'听回放的时候，我居然能认出自己的声音了。');break;
    case 'modelContract':post('su',f.modelJob?'小凳子到位，试穿清单第一项，坐下系鞋带。':f.lookbook?'你那张布光图我贴在了窗户边。':'下次咱俩打电话，先聊凉面。');break;
    case 'thirdShare':post('mian',f.fair?'谢谢你肯听我说分成的事。我把最想拍的那一条放在了第一行。':'交接表发过去了。下次约我出来，咱俩可以只聊电影。');break;
    case 'juneNotebook':if(f.studyPair)post('mian','默写规矩再补一条，先笑出声的也算输。');else if(f.summerEvenings)post('ke','给你那几个晚上画了围栏。加班消息想进去，先过我这关。');else post('ke','第六页我折了个角。万一我卡住，就靠你接住我啦。');break;
    case 'juneLive':post('ke',f.keSoloPitch?'对方真的来问档期了。我先去跟我爸确认一下那锅馄饨到底叫什么。':'刚看完回放，最紧张的那一分钟居然过得这么快。');break;
    case 'juneExam':post('wang',f.passed?'成绩确认过了。假期也别忘记带上相机。':'放假前先核对一下补考安排，有问题可以来办公室问。');break;
    case 'julyKeKitchen':post('ke',f.keOwn?'我爸问能不能把账号名字印在他围裙上。':'片头打上自己的名字那一刻，我偷偷按了暂停。');break;
    case 'julyTicket':post('mian',f.lastBus?'开到海边了。我戴着耳机，听见你那边的街道。':'搭档在站台等我，手里也拿着一根比箱子还长的收音杆。');break;
    case 'augThirtyOne':post('dorm',f.emptyFrame?'相册那一格我给你们看着，明年谁也别忘。':'相册收好啦。明天有人喊学姐，你们记得应一声。','ruo');break;
  }
}
function chatDay(s,log){
  const t=ensureChat(s),tomorrow=shift(s.date);
  const keys=log.keys||[],week=Math.floor((utc(s.date)-utc('2026-09-01'))/DAY/7);
  // The occasional check-in after a day spent together, capped at once per week.
  if(t.checkin!==week&&s.date!=='2026-09-01'){
    const reactions=[
      ['partner','zhou','我知道你睡着了。散场后我特意把片尾的彩蛋倒回去，留给你醒来看。'],
      ['cook','zhou','刚才那道菜我记在本子上了。署名写了两个人。'],
      ['date','zhou','刚刚走的那条路，回头看去，路灯已经全部亮了。'],
      ['cafe','ke','今天那家店的餐巾纸上有幅小地图，咱们居然是绕远路过去的。'],
      ['talk','mian','刚才忘了说，跟你聊天的时候，我总能想起想拍的东西。'],
      ['walk','ruo','今天边走边聊，我居然没看过一次表。'],
      ['model','su','试拍那件衣服我再改一改，想让袖子抬起来的时候也舒服。'],
      ['dinner','dorm','聚餐照片整理好了。你们看，最后一张里可可在偷偷打包。','ruo']
    ];
    const hit=reactions.find(([action,key,text])=>keys.includes(action)&&chatAllowed(s,key)&&!t.later[key]&&t.threads[key].at(-1)?.date!==s.date&&!t.threads[key].some(m=>m.text===text&&s.date<shift(m.date,120)));
    if(hit){const [,key,text,who]=hit;chatPush(s,key,text,who||key,s.date);t.checkin=week}
  }
  // Spontaneous conversations on a quiet evening. Familiar contacts take turns.
  const day=(utc(s.date)-utc('2026-09-01'))/DAY;
  if(day%3===1){
    const pool=chatKeys.filter(k=>chatAllowed(s,k)&&!t.later[k]&&t.threads[k].at(-1)?.date!==s.date);
    if(pool.length){
      const key=pool[Math.floor(day/3)%pool.length];
      chatPrompt(s,key,s.date)
    }
  }

  for(const key of chatKeys){
    const next=t.later[key];
    if(next&&next.date<=tomorrow){
      const retired=key==='dorm'&&next.from==='mian'&&next.text==='我在日历上画了一颗小星星。哪天想聊了，随时来找我们。';
      if(!retired)chatPush(s,key,next.text,next.from,tomorrow);
      delete t.later[key]
    }
  }
}

;
// The in-game social feed is local to a save. Read-only rendering never advances the day or the simulator's random stream.
const snsCircle=['全部好友','306 寝室','仅自己'];
const snsStories=[
 ['ke','食堂阿姨问我「还是老样子？」我才来吃第三次啊！','她已经能分清我和午饭搭子谁不吃葱了。'],
 ['mian','今天开始收集关门声。剪在一起听，每栋楼的门脾气都不一样。','要不要听听最像大提琴的那扇？'],
 ['ruo','从操场跑回宿舍刚好一首歌。今天换了一首七分钟的。','最后三分钟都留给路边那只橘猫了。'],
 ['su','打版桌上凭空多出十七粒扣子，终于知道瓶子为什么拧不紧了。','最小那颗准备钉在牛仔裤口袋边。'],
 ['wang','选了半天摄影展的海报，最终版是同学们搬梯子时的抓拍。','下回试试拍一张散场以后的。'],
 ['zhou','小馆试做番茄浓汤。我妈评价，能再盛一碗吗？','用两种番茄，一种熬底，一种最后再放。'],
 ['ruo','教练拍了我冲线的慢镜头。原来自己努力的时候，眉毛会上下跑。','这段，严禁定格。'],
 ['ke','爸发来一条长达五十九秒的语音。前五十八秒是锅铲声，最后一句「回家吃饭不？」','我也回了一条，录的食堂打饭声。'],
 ['mian','剪掉了整整六秒旁白，换成窗外一阵风。终于能睡了。','明天睡醒我再听一遍。'],
 ['su','做了一件可以装下平装书的外套。还差一个能坐下的口袋。','刚刚又试了，坐着看书还是得把书拿出来。'],
 ['zhou','今天的员工餐交给我爸了。我妈拎着伞站在后门，随时准备去买盒饭。','报平安，最后吃的蛋炒饭。'],
 ['wang','在图书馆旧年鉴里看见现在的香樟树，那年它还没有人高。','老照片借阅登记在一楼。'],
 ['mian','给拍完的素材做了三份备份。我的耳机还是丢了。','在外套帽子里找到了。'],
 ['ke','挑到一只比脸大的瓷碗。第一次用它，打算郑重地泡一包面。','配了溏心蛋，我的开碗仪式很成功。'],
 ['ruo','今天没有计时。走了两圈才知道跑道外面还有个旧书摊。','给自己买了本侦探小说，训练结束就去看。'],
 ['su','一位客人专程来还我的别针，给它做了个小布套。','我把布套挂在缝纫机边了。'],
 ['wang','课堂上最安静的五分钟，大家在等一只鸽子走进取景框。','最后拍到一只麻雀，也算有收获。'],
 ['zhou','后厨计时器没电，今天煮面全靠我妈在门外喊。','明天就换电池，我妈说嗓子贵。']
];
const snsPolls=[
 ['食堂观察','南门馄饨铺想添一种小料，你选哪种？','炸蒜酥','葱油','老板说两只碟子都找出来了，就等大家定。'],
 ['湖边散步','图书馆到南门，哪条路值得多走五分钟？','香樟道','湖边栈桥','送你一个顺路提示，走到校钟背后能看到湖心。'],
 ['失物招领','今天捡到第三把黑伞，大家怎么认出自己的？','系根丝带','画个记号','我给伞画了颗星。第二天伞架上有三颗星。'],
 ['影像社','本周街拍，整卷胶片只拍一个颜色。','日落橘','湖水绿','有趣，底片洗出来应该能拼成一张地图。'],
 ['宿舍夜谈','熄灯前只来得及看一个结尾，你怎么选？','短剧大结局','球赛补时','隔壁宿舍开了两个屏，居然两边都在加时。'],
 ['田径场','早上六点的操场，谁才是真正的主人？','校队','草坪上的猫','我刚看见校队为猫绕开了第一道。'],
 ['广播站','想收一整天的校园环境音，从哪里录起？','清早开饭','末班校车','下一期会把票数写在节目单里。'],
 ['南川书架','旧书交换会上，最喜欢发现哪种夹页？','旧车票','手写批注','上次碰到一张十年前的借书卡，名字和我一样。'],
 ['湖畔放映','露天电影的开场，先放什么？','花絮','校园短片','场地已经借好，记得自带坐垫。'],
 ['一日菜单','预算只剩十二块，校门口怎么吃？','两荤一素','加蛋炒粉','北门那家还送一碗汤。'],
 ['穿搭社','校服外套要是能改一个地方？','更深的口袋','可拆帽子','意见已经记上了，我正在做小样。'],
 ['自习室','最后一排的两个空位，一边有插座，一边能看湖。','抢插座','坐窗边','窗边座位还有一只常驻的麻雀。']
];
function snsRank(x){
 const score=clamp(.70*x.fame+Math.min(20,Math.log10(1+Math.max(0,x.fans))*3.2)+Math.min(10,x.month.posts*.6+x.month.lives*.8+x.month.models*.5));
 return 300-Math.round(score*2.99)
}
function snsStory(x,i){
 const [author,text,answer]=snsStories[i];
 return {author,text,answer,date:x.date,likes:2+(i*11+Number(x.date.slice(8)))%27}
}
function snsPoll(x,i){
 const [tag,text,left,right,answer]=Array.isArray(i)?i:snsPolls[i],n=(utc(x.date)/DAY+text.length*13);
 return {tag,text,opts:[left,right],answer,votes:[12+n%96,9+(n*17)%93],likes:7+n%37,date:x.date}
}
function ensureSocial(x){
 if(x.sns&&Array.isArray(x.sns.feed)&&Array.isArray(x.sns.board))return;
 const sep=x.date==='2026-09-01';
 x.sns={feed:[sep?
   {author:'ke',text:'从校门到寝室走了二十分钟。导航说五分钟，它大概没拖箱子。',answer:'下回我知道啦，东门可以坐接驳车！',date:x.date,likes:3}
   :snsStory(x,x.flags.met?5:0),snsStory(x,1)],
 board:[snsPoll(x,sep?['迎新','报到第一天，你先记住了哪个地方？','寝室楼','食堂窗口','我记住的是北门复印店，来回跑了三趟。']:2),snsPoll(x,1),snsPoll(x,0)],
 reference:snsRank(x),seen:{},cursor:2,poll:3};
}
function snsRecent(x,log){
 const f=x.flags,day=x.date,story=(log.events||[]).find(e=>!e.id.startsWith("special-"))||x.decisions.at(-1),keys=log.keys||[];
 if(story?.date===day){
  if(story.id==='firstTable'&&f.privatePic)return ['mian','有些好玩的事，只留给一起在场的人。很开心。','今天我想说的话，都在群里啦。'];
  if(story.id==='firstTable'&&f.handsPic)return ['mian','新生相册里那四只手，我居然一眼就能分清谁是谁。','指尖离手机最近的是可可。'];
  if(story.id==='namePhoto'&&f.startLine)return ['ruo','看见一张自己起跑前的照片。我喜欢发令枪响之前的自己。','我打算把它放进训练日记。'];
  if(story.id==='firstKey'&&f.together)return ['zhou','家务表重写了两遍，最后只用了两行。','第三行空着，留给补充条款。'];
  if(x.vn&&story.id==='channelStart'&&f.channel)return ['ke','今晚十一点四十七分，第一条片子。刚发现自己紧张得把筷子拿反了。','谢谢你等着首播。'];
  if(story.id==='channelStart'&&f.channel)return ['ke','《可可与晴天》开张！第一位观众已经在给我推荐第二家店了。','是馄饨摊老板，真的很会挑。'];
  if(story.id==='augBus'&&f.mianSpeaks)return ['mian','今天站在台上说完第一句，才发现自己一直捏着话筒线。','那个瞬间，谢谢你在。'];
 }
 const actions={
  cafe:['ke','今日探店结论，一张桌子刚好放得下两杯奶茶和一张菜单。','下次我要先把包放到椅子上。'],
  walk:['ruo','结伴散步有一个好处，走着走着就忘了看表。','明天还从看台那边出发吧。'],
  talk:['mian','原来有些卡住的镜头，只要和朋友聊上十分钟就能放下。','今天谢谢你听我说完。'],
  model:['su','今天试衣间笑场的那一刻，摄影师终于按了快门。','最喜欢那一张。'],
  dinner:['ke','聚餐时说好一人点一道最爱吃的，结果谁也不肯第一个报菜名。','下回抓阄决定。'],
  cook:['zhou','两个人忙活一桌菜，最后光盘最快的是那碟小菜。','秘诀是起锅前再淋一点醋。']
 };
 for(let k of keys)if(Object.hasOwn(actions,k)&&(k!=='model'||log.notes?.some(t=>t.includes('交付一组试穿照')))&&(k!=='cook'||f.met)&&!x.sns.feed.some(p=>p.text===actions[k][1]))return actions[k];
}
function socialDay(x,log){
 ensureSocial(x);
 const z=x.sns,n=utc(x.date)/DAY;
 for(let p of z.feed)if(p.reply&&p.date<=x.date&&p.scope!==2){
  p.reaction=p.reply;delete p.reply;p.likes++;
 }
 const special=snsRecent(x,log);
 if(special){
  const [author,text,answer]=special;
  z.feed.unshift({author,text,answer,date:x.date,likes:4+n%19});
 }else if(n%2===1||dow(x.date)===0){
  let i=z.cursor++%snsStories.length;
  if(snsStories[i][0]==='zhou'&&!x.flags.met)i=z.cursor++%snsStories.length;
  z.feed.unshift(snsStory(x,i));
 }
 const picks=[
 ['tangShow',['创作社','看了《老唐不服》，接下来想听谁家的故事？','厨房里的爸爸','校门口摊主','可可讲到一半自己忍不住先笑了，我也跟着笑。']],
 ['brokenWonton',['直播间','那只煮破的馄饨让你记住了什么？','露出的虾仁','救场的笑声','我妈说，下回包馄饨也试试开个小窗。']],
 ['campusPress',['校刊','街巷专栏的下一期，想走哪一条街？','菜市场','老码头','好，我把这两条路都画进选题本。']],
 ['handsPic',['新生相册','相册里那四只手，到底在抢什么？','滚走的手机','最后一块布丁','我猜摄影师当时也在笑。']],
 ['channel',['可可与晴天','校友探店账号的下期选题，你会点哪条？','一个人的晚饭','打烊后吃什么','我在店门口看见了观众留言簿。']]
 ];
 const next=picks.find(([k])=>x.flags[k]&&!z.seen[k]);
 if(next){z.seen[next[0]]=true;z.board.unshift(snsPoll(x,next[1]))}
 else if(n%3===0)z.board.unshift(snsPoll(x,z.poll++%snsPolls.length));
 z.feed=z.feed.slice(0,30);z.board=z.board.slice(0,12);
 if(dow(x.date)===0)z.reference=snsRank(x);
}
function snsReply(x,text,scope){
 const dorm=scope===1;
 if(!dorm&&x.flags.met&&/牛腩|晚饭|厨|布丁|三明治|早餐|予安/.test(text))return ['zhou',x.flags.dating?'收到。下回一起吃的时候，我带上你的那只碗。':'我这儿还有一张手写菜单，你来挑吧。'];
 if(!dorm&&/裙|穿搭|试衣|衣服/.test(text))return ['su','看到这条就想把新到的布寄给你看。'];
 if(/累|低落|烦|难过|失眠|压力/.test(text))return ['mian','不用马上回消息。我在，想聊的时候来找我。'];
 if(/吃|甜|饭|喝|馄饨|奶茶|蛋糕|面|包子/.test(text))return ['ke','这条我存下了，下次见面我们照着点！'];
 if(/跑|散步|走|减压|操场/.test(text))return ['ruo','有空一起去操场，看台下的风特别舒服。'];
 if(/拍|照片|片子|剪辑|作业|复习/.test(text))return ['mian','想起我们头回一起赶进度，手边的茶都放凉了。'];
 return [['ke','让我也在你今天的日记里占一行。'],['mian','刷到了。过阵子回头看这一条，感觉会很不一样。'],['ruo','今天的你，收到！等我训练完来找你。']][utc(x.date)/DAY%3];
}
function snsClean(t){return String(t||'').replace(/[<>]/g,'').trim().slice(0,120)}
function snsPost(x,t,scope){
 const z=x.sns,text=snsClean(t);
 if(!text||![0,1,2].includes(scope)||z.posted===x.date)return false;
 const p={author:'me',text,scope,date:x.date,likes:0};
 if(scope!==2){p.reply=snsReply(x,text,scope);fx(x,{mood:1})}
 z.feed.unshift(p);z.feed=z.feed.slice(0,30);z.posted=x.date;return true
}
function snsComment(x,p,t,isForum){
 const text=snsClean(t);if(!p||p.comment||!text||p.scope===2)return false;
 p.comment=text;
 if(!isForum&&p.author!=='me'&&Object.hasOwn(people,p.author)&&x.sns.bonded!==x.date){
  fx(x,{[p.author]:.6});x.sns.bonded=x.date;
 }
 return true
}
function snsCompose(){
 const last=s.logs.at(-1);
 const ideas=['今天穿了'+wearText(s)+'。'];
 if(s.mobile?.ordered===s.date&&s.mobile.orders[0])ideas.push('刚收到的'+s.mobile.orders[0].name+'，舍不得一口吃完。');
 if(last?.meals?.length)ideas.push(md(last.date)+'，想再吃一次'+last.meals.at(-1).split(' · ')[0]+'。');
 if(last?.posted)ideas.push('昨天又剪完了一条视频。这次舍不得剪掉片尾的声音。');

 modal('发朋友圈',`<div class="stack"><label><textarea rows="4" class="form" id="snsText" maxlength="120" aria-label="朋友圈正文" placeholder="记录此刻，或从下方选一句…"></textarea></label>
 <div class="snsIdeas">${ideas.map((v,i)=>`<button class="btn" onclick="$('snsText').value=this.textContent">${esc(v.slice(0,120))}</button>`).join('')}</div>
 <label>谁可以看<select class="form" id="snsScope">${snsCircle.map((v,i)=>`<option value="${i}">${v}</option>`).join('')}</select></label>
 <small>仅在游戏里分享文字，每个游戏日一条。选择「仅自己」不会收到好友回应。</small>
 <button class="btn main" onclick="snsPublish()">发表</button></div>`)
}
function snsPublish(){
 const scope=Number($('snsScope').value);
 if(!snsPost(s,$('snsText').value,scope))return toast('写几句话再发表吧');
 closeModal();snsFilterState={owner:s,mine:false};draw();toast(scope===2?'已经收进自己的朋友圈':'已发表，过完今天再来看回应')
}
function snsItem(b,i){return (b?s.sns.board:s.sns.feed)[i]}
function snsRedraw(){
 const scroller=()=>document.querySelector('.phContent');
 const top=scroller()?.scrollTop||0,y=window.scrollY;
 draw();
 const el=scroller();if(el)el.scrollTop=top;
 window.scrollTo(0,y)
}
function snsLike(b,i){
 const p=snsItem(b,i);if(!p||p.scope===2)return;
 p.liked=!p.liked;snsRedraw();
}
function snsWrite(b,i){
 const p=snsItem(b,i);if(!p||p.scope===2||p.comment)return;
 modal(b?'回复帖子':'写评论',`<div class="stack"><div class="msg">${esc(p.text)}</div>
 <textarea autofocus rows="3" class="form" aria-label="评论内容" id="snsInput" maxlength="120" placeholder="说点什么吧…"></textarea>
 <small>${b?'发到校园论坛 · 署名'+heroName(s):'仅这条动态的可见好友能看到'} · 每条可回复一次</small>
 <button class="btn main" onclick="snsReplySend(${b},${i})">发送</button></div>`)
}
function snsReplySend(b,i){
 if(!snsComment(s,snsItem(b,i),$('snsInput').value,b))return toast('写点内容吧');
 closeModal();snsRedraw();toast('已发送')
}
function snsVote(i,j){
 const p=s.sns.board[i];if(!p||p.vote!=null||![0,1].includes(j))return;
 p.vote=j;snsRedraw()
}
function snsFoot(p,b,i){
 if(p.scope===2)return '';
 const reaction=p.reaction,counts=Number(p.likes)+Number(!!p.liked),hasReply=p.answer&&p.comment;
 return `<div class="snsBar">
 <button class="${p.liked?'snsLiked':''}" aria-label="${p.liked?'取消赞':'赞'}，${counts} 人" aria-pressed="${!!p.liked}" onclick="snsLike(${b},${i})">${icon('heart',17)}${counts||'赞'}</button>
 <button onclick="snsWrite(${b},${i})" ${p.comment?'disabled':''}>${icon('msg',17)}${p.comment?'已回复':b?'回复':'评论'}</button></div>
 ${p.comment||reaction?`<div class="snsTalk">
 ${reaction?`<div><b>${esc(people[reaction[0]])}</b>　${esc(reaction[1])}</div>`:''}
 ${p.comment?`<div><b>${esc(heroName(s))}</b>　${esc(p.comment)}</div>`:''}
 ${hasReply?`<div><b>${b?'楼主':esc(people[p.author])}</b>　${esc(p.answer)}</div>`:''}
 </div>`:''}`
}
let snsFilterState={};
function snsFilter(mine){snsFilterState={owner:s,mine};draw({viewOnly:true})}
function momentsPage(){
 const z=s.sns,mine=snsFilterState.owner===s&&snsFilterState.mine;
 const cards=z.feed.map((p,i)=>{
  const me=p.author==='me',name=me?heroName(s):people[p.author],id=Object.keys(people).indexOf(p.author);
  if(!wxReady(s,p.author)||mine&&!me||!me&&id<0||p.author==='zhou'&&!s.flags.met)return '';
  return `<article class="snsStory"><div class="snsAuthor">${me?heroFace():`<button class="snsFace snsA${id}" aria-label="与${esc(name)}聊天" onclick="phOpen('thread','${Object.keys(people)[id]}')">${phFace(p.author)}</button>`}
  <div><strong>${esc(name)}</strong><small>${p.date===s.date?'今天':esc(md(p.date))}${me?' · '+esc(snsCircle[p.scope]):''}</small></div></div>
  <p>${esc(p.text)}</p>${snsFoot(p,0,i)}</article>`
 }).join('');
 return `<section class="snsSpace wxMoments">
 <div class="wxCover"><span>${heroName(s)}</span>${heroFace('','wxSelf')}</div>
 <div class="snsTools">
 <div class="snsTabs"><button aria-pressed="${!mine}" onclick="snsFilter(false)">好友圈</button><button aria-pressed="${!!mine}" onclick="snsFilter(true)">我的</button></div>
 <button class="btn main" onclick="snsCompose()" ${z.posted===s.date?'disabled':''}>${icon('edit',16)}${z.posted===s.date?'今天已发':'发朋友圈'}</button></div>
 ${cards||'<div class="snsStory">还没有发过动态。选一件今天想记住的小事吧。</div>'}
 <small class="snsEnd">最近 30 条动态</small></section>`
}
function forumPage(){
 const z=s.sns,r=snsRank(s),diff=z.reference-r;
 return `<section class="snsSpace"><div class="snsRank">
 <div class="snsAuthor">${heroFace()}<div><strong>${heroName(s)}</strong><small>南川大学 · 校园人气榜</small></div></div>
 <div class="snsNumber">第 <b>${r}</b> 名<small>${diff?'较上次'+(diff>0?'上升 ':'下降 ')+Math.abs(diff)+' 名':'与上次持平'}</small></div>
 <small>游戏内模拟榜单 · 共 300 人。参考人气、账号粉丝和本月公开作品，周日更新对比基准。</small></div>
 <h3>正在热议</h3>${z.board.map((p,i)=>{
 const voted=p.vote!=null,count=p.votes[0]+p.votes[1]+Number(voted);
 return `<article class="snsStory"><div class="snsTag"><strong># ${esc(p.tag)}</strong><small>${esc(md(p.date))} · ${count} 票</small></div>
 <p>${esc(p.text)}</p><div class="snsPoll">
 ${p.opts.map((v,j)=>{
  const marked=p.vote===j,ratio=Math.round((p.votes[j]+Number(marked))*100/count);
  return `<button ${voted?'disabled':''} class="${marked?'snsPick':''}" onclick="snsVote(${i},${j})" style="--pct:${voted?ratio:0}%">
  <span>${marked?icon('check',16):''}${esc(v)}</span>${voted?ratio+'%':'投票'}</button>`
 }).join('')}</div>${snsFoot(p,1,i)}</article>`
 }).join('')}</section>`
}

;
// Local game-only transactions. No wall clock, network or random draws.
// Track learned skills at the point committed gameplay is rendered. Planner copies,
// fast-forward substeps and imported saves are never themselves notifications.
const lastSkills79=new WeakMap();
const skillKeys79=Object.keys(skills);
function readSkills79(x){
 return Object.fromEntries(skillKeys79.map(k=>[k,x[k]]))
}
function skillGains79(a,b){
 if(!a||!b)return [];
 return skillKeys79.filter(k=>Number.isFinite(a[k])&&Number.isFinite(b[k])&&b[k]>a[k]&&b[k]>0)
 .map(k=>({key:k,name:skills[k],first:a[k]<=0,to:precise(b[k]),delta:precise(precise(b[k])-precise(a[k]))}))
 .filter(x=>x.first||x.delta>0).sort((a,b)=>Number(b.first)-Number(a.first))
}
function skillRows79(list){
 return list.map(g=>`<span class="sk79Gain"><span>${g.first?'获得「'+g.name+'」能力':g.name+'熟练度'}</span><b>${g.first?'熟练度 '+(g.to||'＜0.01'):'+'+g.delta}</b></span>`).join('')
}
let skillBadge79=null,skillPlayer79=null;
function showSkills79(x,visible){
 const prev=lastSkills79.get(x),gains=preview75&&skillPlayer79!==x||vnSample?[]:skillGains79(prev,x);
 lastSkills79.set(x,readSkills79(x));
 if(skillPlayer79!==x||!visible){
  skillBadge79?.remove();skillBadge79=null;skillPlayer79=x
 }
 if(!visible||!gains.length||!document.createElement)return;
 const fresh=gains.filter(g=>g.first),main=fresh.length?fresh:gains.slice(0,2);
 const more=gains.length-main.length;
 const notice=document.createElement('div');
 notice.className='sk79Pop'+(fresh.length?' sk79New':'');
 notice.setAttribute('role','status');
 notice.setAttribute('aria-live','polite');
 notice.innerHTML=icon(fresh.length?'star':'chart',18)+'<div>'+skillRows79(main)+(more?'<small>另有 '+more+' 项熟练度提升</small>':'')+'</div>';
 skillBadge79?.remove();skillBadge79=notice;
 // Wait for the current story, class or day report dialog to be mounted. This
 // non-interactive notification must never dismiss the dialog or take focus.
 Promise.resolve().then(()=>{
  if(skillBadge79!==notice||x!==s||onTitle||vnSession?.e?.check80||vnSession?.e?.id==='springJobs813')return;
  if(typeof notice.showPopover==='function'){
   notice.setAttribute('popover','manual');document.body.appendChild(notice);
   try{notice.showPopover()}catch{notice.removeAttribute('popover');(dlg.open?dlg:document.body).appendChild(notice)}
  }else (dlg.open?dlg:document.body).appendChild(notice);
  setTimeout(()=>{
   notice.remove();if(skillBadge79===notice)skillBadge79=null
  },fresh.length?3600:1900)
 })
}
function skillRank80(n){
 const v=precise(n);
 return v>=9?'顶尖':v>=7?'专业':v>=5?'专长':v>=3?'熟练':'入门'
}
function skillsPanel79(){
 const known=skillKeys79.filter(k=>s[k]>0);
 return `<div class="row">${title('star','技能')}</div>
 ${known.length?'<div class="skillsGrid">'+known.map(k=>`<div class="skillCard"><span class="skillName">${skills[k]}</span><span class="skillGrade">${skillRank80(s[k])}</span></div>`).join('')+'</div>':''}
 <small class="sk79Help">首次习得后显示。熟练度达到 3、5、7、9 时，依次升为熟练、专长、专业、顶尖。</small>`
}
function skillReview79(from,log){
 const rows=skillGains79(s.logs.find(day=>day.date===from)?.before,log.after);
 if(!rows.length)return '';
 return `<section class="sk79Recap"><b>${icon('star',16)} 这段时间的专项能力</b>${skillRows79(rows)}</section>`
}
// The first visit establishes the anchor. Compute each anniversary from it so a
// February visit cannot permanently move a 31st-of-the-month appointment.
function checkDate80(origin,n){
 const t=new Date(utc(origin));
 const m=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+n*6,1)).toISOString().slice(0,10);
 return m.slice(0,8)+String(Math.min(+origin.slice(8),+last(m).slice(8))).padStart(2,'0')
}
function ensureClinic80(x){
 if(x.clinic80&&Array.isArray(x.clinic80.reports)&&/^\d{4}-\d{2}-\d{2}$/.test(x.clinic80.anchor))return x.clinic80;
 const start='2026-09-08';
 // Old saves receive a new baseline, never a fabricated backlog.
 const anchor=x.date<start||x.date===start&&!(x.flow?.i>2)?start:shift(x.date);
 return x.clinic80={anchor,reports:[]}
}
function nextVisit80(x){
 const c=ensureClinic80(x);
 return checkDate80(c.anchor,c.reports.length)
}
function visitRange80(x,from,to){
 const c=x.clinic80;if(!c||!from||!to||from>to)return [];
 const a=[];
 for(let i=c.reports.length;i<c.reports.length+12;i++){
  const d=checkDate80(c.anchor,i);
  if(d>to)break;
  if(d>=from)a.push(checkEvent80(x,d,i));
 }
 return a
}
function getPeriod80(x){
 const prev=x.clinic80.reports.at(-1);
 const logs=prev?x.logs.filter(l=>l.date>=prev.date&&l.date<x.date):x.logs.slice(-30);
 const n=logs.length,avg=k=>n?round(total(logs.map(l=>l.after?.[k]??x[k]))/n):null;
 const active=l=>l.food80?l.food80[1]>=.15:l.keys?.some(k=>['danceFit','swim','workout','stretch','walk','go75Gym','go75Rivers'].includes(k))||l.late75==='stretch';
 return {n,regular:logs.filter(l=>l.meals?.length===3).length,from:logs[0]?.date,stress:avg('stress'),mood:avg('mood'),active:logs.filter(active).length,
  late:logs.filter(l=>l.late75).length,snack:logs.filter(l=>l.snacks?.length).length}
}
const focus80=['作息','活动','压力'];
function healthNote80(p,i){
 if(!p.n)return '还没有完整的日记。今天先记下起点，下次再来对照。';
 if(i===0)return p.late?'有 '+p.late+' 晚在 23 点后追加了安排。下次忙起来，可以试试把复习挪到下午。':'这段时间没有追加深夜行动。忙完之后，你也给自己留了休息的时间。';
 if(i===1)return p.active*7<p.n*2?'有记录的活动日不多。可以约室友散步，周末去河边走一圈也算。':'有 '+p.active+' 天外出走动或运动。看看哪几次是自己真正喜欢的。';
 return p.stress>=60?'最近的日末压力偏高。试试在两次忙碌的安排之间插一段休闲。':p.stress>=30?'最近偶尔也有忙的时候。哪天日程排得满，晚上就少接一件事。':'这段时间日末压力比较低。给自己留出的空档，也值得保留。'
}
function visitReply80(p,i){
 return [
 p.late?'下次我想看看，能不能少几次熬夜。':'我想把关灯前那十分钟留给自己。',
 '不赶时间的时候，我愿意绕着湖走回去。',
 '下次事情挤到一起，我想试试先放下一件。'
 ][i]
}
function checkEvent80(x,date,number){
 const c=x.clinic80,idx=number??c.reports.findIndex(p=>p.date===date);
 const order=idx<0?c.reports.length:idx,first=!order,prev=c.reports[order-1];
 const title=first?'体检单背面的空白':['夹在校历里的约定','走廊尽头的身高尺','半年前的字迹'][((order-1)%3)];
 return {date,id:'check80-'+date,check80:true,main:true,slot:2,title,where:'南川大学 · 校医院',
 body:first?'午间，校医院发来了第一次体检的叫号。':'校医院的复查提醒到了。带上上次的记录，看看这半年。',
 lines:x=>{
  const p=getPeriod80(x),delta=prev?round(x.weight-prev.kg):0;
  const diff=delta?'比上次'+(delta>0?'增加':'减少')+'了 '+Math.abs(delta).toFixed(1)+' 公斤':'和上次一样';
  const open=first?[
   ['','号码纸从掌心滑出去，贴着地砖一路飘到长椅底下。'],
   ['ruo','找这个？我刚叫你半天了，你盯着那张表看什么呢。'],
   ['me','最后一格，写着「想对半年后的自己说什么」。体检还要写作文啊？'],
   ['ruo','我写了，别再穿系了死结的鞋来。刚在身高尺旁边蹲了五分钟。'],
   ['','我没忍住笑了一声。叫号屏跳到了我的号码。'],
   ['校医','身高 '+height979(x)+' 厘米，体重 '+x.weight.toFixed(1)+' 公斤。这里是你今天的记录。']
  ]:[
   ['','校医把两张表并排放在桌上。上一次写的那行字，透过纸背也认得出来。'],
   ['me','「'+(prev?.note||'下次见。')+'」……原来是我写的。'],
   ['校医','今天的体重是 '+x.weight.toFixed(1)+' 公斤，'+diff+'。上次你还圈了「'+focus80[prev?.focus||0]+'」。'],
   ['me',prev?.focus===1?'我翻了下手帐，这半年有 '+p.active+' 天记了活动。原来连绕路散步也算。':prev?.focus===2?'我以为最忙的几天就是这半年。翻完整本手帐，才看到中间还有那么多空隙。':'我把手帐里熬夜的日子标出来了，数了数，一共 '+p.late+' 晚。'],
   ['','候诊室的窗开了一条缝。我按住表角，伸手去拿那支熟悉的蓝笔。']
  ];
  return [...open,['校医','表背面留给你自己。下次拿回来，咱们先看看你想记住的那一件事。']]
 },
 choices:['记下关灯的时间','记下一段喜欢走的路','记下什么时候最累'].map((label,i)=>[label,'我在表背面写下了「'+focus80[i]+'」。',{}]),
 answers:(x,i)=>[['me',visitReply80(getPeriod80(x),i)],['','蓝色圆珠笔在纸上洇开了一点。手机轻轻一响，这次的诊断表到了。']]
 }
}
function finishVisit80(x,e,i){
 const c=x.clinic80;if(c.reports.some(r=>r.date===e.date)||e.date!==nextVisit80(x))return;
 const period=getPeriod80(x),r={date:e.date,name:heroName(x),kg:round(x.weight),height:height979(x),waist:body(x)[2],sport:round(x.sport),
  period,focus:i,note:visitReply80(period,i),assessment:focus80.map((_,k)=>healthNote80(period,k))};
 c.reports.push(r);
 r.next=nextVisit80(x);
 if(x.flow)x.flow.log.notes.push('校医院 · 第 '+c.reports.length+' 次体检。诊断表已存入手机手帐。')
}
function visitCard80(x,i,context='archive'){
 const r=x.clinic80.reports[i];
 return `<button class="visitRow80" onclick="showVisit80(${i},'${context}')"><span>${icon('heart',19)}</span><span><b>${i?'半年复查':'首次体检'} · 健康诊断表</b><small>${yd(r.date)}　${r.kg.toFixed(1)} kg</small></span>${icon('right',17)}</button>`
}
function visitSummary80(from,d,recap=false){
 const c=s.clinic80;
 return c.reports.map((r,i)=>r.date>=from&&r.date<=d?visitCard80(s,i,recap?from:'end'):'').join('')
}
function archiveVisit80(){
 const c=s.clinic80;
 return `<div class="visitArchive80"><div class="row"><b>校医院 · 健康档案</b><small>共 ${c.reports.length} 份</small></div><p>下次体检　${yd(nextVisit80(s))} 中午</p>${c.reports.map((_,i)=>visitCard80(s,i)).reverse().join('')||'<small>第一次体检后，诊断表会自动存到这里。之后每六个月复查一次。</small>'}</div>`
}
function viewVisits80(){modal('历次体检',archiveVisit80())}
function showVisit80(i,context){
 const c=s.clinic80,r=c.reports[i],prev=c.reports[i-1];if(!r)return;
 const p=r.period;
 const measure=(name,k,unit)=>{
  const a=r[k],b=prev?.[k],delta=prev?round(a-b):0;
  return `<tr><th>${name}<small>${unit}</small></th><td>${prev?b.toFixed(1):'·'}</td><td><strong>${a.toFixed(1)}</strong></td><td>${prev?delta?(delta>0?'+':'')+delta.toFixed(1):'持平':'初测'}</td></tr>`
 };
 const days=p.n?`<div class="visitDates80">手帐 · ${p.n} 天　${md(p.from)} 至 ${md(shift(r.date,-1))}</div><div class="visitGrid80">${[['平均压力',p.stress,'stress'],['平均心情',p.mood,'mood'],['活动天数',p.active+' 天'],['熬夜',p.late+' 晚'],['有加餐',p.snack+' 天'],['三餐齐全',(p.regular??0)+' 天']].map(([n,v,k])=>'<div><small>'+n+'</small><b>'+(k?symMini901(k,v):esc(v))+'</b></div>').join('')}</div>`:'';
 const action=/^\d{4}-\d{2}-\d{2}$/.test(context)?`<button class="btn main" onclick="summary('${context}')">返回结算</button>`:context==='live'?'<button class="btn main" onclick="closeModal();goDay()">收好诊断表，继续日程</button>':context==='archive'?'<button class="btn" onclick="viewVisits80()">查看历次体检</button>':'<button class="btn main" onclick="closeModal()">收好诊断表</button>';
 modal('身体健康诊断表',`<article class="visit80">
 <header><div>${icon('heart',20)} 南川大学校医院</div><small>第 ${i+1} 次 · ${i?'半年复查':'首次建档'}</small></header>
 <div class="row"><strong>${esc(r.name)}</strong><small>${yd(r.date)}</small></div>
 <table><thead><tr><th>测量项</th><th>上次</th><th>本次</th><th>变化</th></tr></thead><tbody>
 ${measure('身高','height','cm')}${measure('体重','kg','kg')}${measure('腰围','waist','cm')}${measure('运动','sport','点')}
 </tbody></table>${days}
 <section><b>校医记录</b>${r.assessment.map((v,k)=>'<p><strong>'+focus80[k]+'</strong>'+esc(v)+'</p>').join('')}</section>
 <aside><small>写给半年后的自己</small><p>「${esc(r.note)}」</p></aside>
 <footer>下次体检　${yd(r.next)}<br>角色模拟记录，仅用于游戏剧情。</footer>
 </article>${action}`)
}
function ensureLife(s){
 if(Object.hasOwn(s,'social')){
  delete s.social;
  delete s.weekStart?.social;
  delete s.month?.start?.social;
  delete s.month?.traitWork?.social;
  delete s.flow?.log?.before?.social;
  if(s.sns)s.sns.reference=snsRank(s)
 }
 ensureClinic80(s);
 lastSkills79.set(s,readSkills79(s));
 vnInit(s);
 ensureWardrobe(s);ensureTraining(s);
 ensureGrowth(s);ensureChat(s);ensureSocial(s);ensureSchedule(s);ensurePaths(s);upgrade75(s);
 if(s.flow&&[1,3,4].includes(s.flow.wait75))delete s.flow.wait75;
 s.mobile??={};
 const m=s.mobile;
 m.orders??=[];m.offers??=[];m.album??=[];m.wall??=1;
}
const takeouts=[
 ['周家小馆','焦糖布丁','小陶盅里凝着一层脆糖。',16,12],
 ['树下茶铺','桂花奶茶','杯套上印着一只在自习的猫。',14,10],
 ['南门炸物','海苔炸鸡','刚拆开纸袋，海苔碎就粘到了指尖。',29,22],
 ['晚风小摊','鲜虾馄饨','汤里漂着一点葱花，底下藏了颗荷包蛋。',22,21],
 ['岛上烘焙','草莓小蛋糕','顶上的草莓有一半裹着白巧克力。',24,15],
 ['晴天果铺','酸奶水果杯','店主把最甜的那层芒果放在了最底下。',18,13]
];
function orderSnack(s,i){
 const a=takeouts[i],m=s.mobile;
 if(!a||m.ordered===s.date||s.cash<a[3]||isFull(s))return false;
 const [shop,name,copy,cost,fill]=a;
 money(s,-cost,'外卖 · '+name);
 s.month.extra++;s.month.meal+=cost;
 (s.wardSnacks??=[]).push(name);const gain=snackFullness(s,fill);fx(s,{full:gain,mood:Math.round(2*comfortBonus827(s,gain)),taste:.04});manualFood827(s);
 m.ordered=s.date;m.orders.unshift({date:s.date,shop,name,cost});m.orders.length=Math.min(12,m.orders.length);
 return true
}
const phCampaigns=[
 ['纸风车烘焙','拍开店前的第一炉面包','把面包出炉时的脆响收进去，留一段不说话的镜头。','shoot',320],
 ['湖畔书店','剪一条雨天书店短片','从屋檐的水滴剪到书页，店长还想留住翻书的声音。','edit',300],
 ['云朵衣橱','周末出游试穿','用一组试穿照展示口袋究竟能放下多少东西。','model',420],
 ['南桥咖啡','一支咖啡店的微纪录','拍一次早高峰，最后把镜头交给店门口晒太阳的小狗。','shoot',360]
];
function weeklyOffer(s){
 const monday=shift(s.date,-((dow(s.date)+6)%7));
 const i=Math.abs(Math.floor(utc(monday)/(7*DAY)))%phCampaigns.length;
 return {monday,i,until:shift(monday,6),pay:phCampaigns[i][4]+Math.round(Math.min(800,Math.sqrt(s.fans)*.4+s.biz*22))}
}
function acceptOffer(s){
 const o=weeklyOffer(s);
 if(!canEarn813(s)||s.mobile.offers[0]?.monday===o.monday)return false;
 s.mobile.offers.unshift({...o,state:'待交付'});
 s.mobile.offers.length=Math.min(8,s.mobile.offers.length);return true
}
function mobileDay(s,log){
 const m=s.mobile,o=m.offers[0];
 for(const i of runRows821(log)){
  const p=s.plan[i];
  if(!p?.meet||p.id!==log.keys[i]||!Object.hasOwn(people,p.meet))continue;
  const [who,key]=[p.meet,p.id];
  const lines={
   ke:'我把小店地址存好了。下次坐窗边，能看师傅把面拉得比门还高。',
   mian:'回去的路上我把耳机摘了。今天你那句话，我还想再想想。',
   ruo:'你走以后我又跑了一圈。今天最喜欢的，还是两个人散步那一圈。',
   zhou:'你说路灯一盏盏亮起来像在倒计时。回头一看，真的很像。',
   wang:'今天你带来的那一页，我写好了批注。下次我们从最后一张照片看起。',
   su:'送你去路口的时候，我忽然想到了今天那身衣服还差什么。一只装车票的口袋。'
  };
  if(key==='club'||m.lastMeet?.[who]&&s.date<shift(m.lastMeet[who],7))continue;
  if(who==='su'||who==='wang')fx(s,{[who]:1});
  chatAdd(s,who,lines[who]);(m.lastMeet??={})[who]=s.date;
 }
 if(o?.state==='待交付'&&canEarn813(s)){
  const [who,name,,key]=phCampaigns[o.i];
  if(log.keys.includes(key)&&s.date<=o.until&&(key!=='model'||log.notes.some(x=>x.includes('交付一组试穿照')))){
   money(s,o.pay,'手机邀约 · '+who);o.state='已结款';
   log.notes.push('「'+name+'」交给了'+who+'，收到 '+yuan(o.pay)+'。');
   fx(s,{biz:.15})
  }else if(s.date>=o.until){
   o.state='已过期';log.notes.push(who+'的邀约到期，档期已经留给其他人。')
  }
 }
 if(m.ordered===s.date)log.notes.push(m.orders[0].shop+' · '+takeouts.find(x=>x[1]===m.orders[0].name)[2]);
 const k=runKeys821(log.keys).find(x=>['photo','travel','model','shoot','date','cook'].includes(x));
 if(k){
  const label={photo:'校园光影',travel:'鹿港的风',model:'试衣间的镜子',shoot:'今天的主角是食物',date:'沿江散步',cook:'两个人的晚饭'}[k];
  m.album.unshift({date:s.date,label,caption:wearText(s),key:k});
  m.album.length=Math.min(24,m.album.length)
 }
}

;
const paths={
 speaker908:'M3 9h4l6-5v16l-6-5H3Z M16 9q3 3 0 6 M19 6q6 6 0 12',
 smile79:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 14q4 5 8 0M9 9v1m6-1v1',
 call78:'M6 3h2l2 5-2 2c1 3 3 5 6 6l2-2 5 2v2c0 2-1 3-3 3C10 21 3 14 3 6q0-3 3-3Z',
 phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M10 5h4M11 19h2',
 album:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M3 17l6-6 5 5 3-3 4 4M17 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 bubble:'M8 15a7.5 6 0 1 1 5.5-10.6M8 15l-4 2 1-3M20 18l1 3-4-1.5C7 21 6 9 16 9c6 0 8 6 4 9Z',
 compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-2.5 5.5L8 16l2.5-5.5Z',
 film:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M10 8l6 4-6 4Z',
 send:'M2 10 22 2l-8 20-3-9Zm9 3L22 2',

 home:'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
 backpack:'M9 5V4q0-2 3-2t3 2v1M4 12a8 7 0 0 1 16 0v8q0 2-2 2H6q-2 0-2-2zM8 22v-6q0-2 2-2h4q2 0 2 2v6M10 10h4M8 17h8',
 cup:'M5 7h14l-2 15H7zM4 7h16m-9 0 2-4 5-1M6 12q3 2 6 0t6 0',
 food:'M4 3v6c0 4 6 4 6 0V3M7 3v18M19 3q-5 4-5 11h5m0-11v18',
 sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5 M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 bag:'M4 7h16l1 14H3zM8 10V6a4 4 0 0 1 8 0v4',
 user:'M17 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0M3 21a9 7 0 0 1 18 0',
 people:'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21v-2a7 5 0 0 1 15 0v2M17 5a4 4 0 0 1 0 7m2 3c3 1 3 3 3 5',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 14h1m5 0h1m-7 3h1m5 0h1',
 work:'M4 7h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V9q0-2 2-2M8 7V4q0-1 1-1h6q1 0 1 1v3M2 11q10 5 20 0M12 12v4',
 shirt:'M8 3 2 6v6l4-1v10h12V11l4 1V6l-6-3a4 4 0 0 1-8 0',
 book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
 settings823:'M3 6h18M3 12h18M3 18h12',
 save:'M4 3h13l4 4v13q0 1-1 1H4q-1 0-1-1V4q0-1 1-1M8 3v6h8V3m-9 18v-8h10v8',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 1-1 2m0 3v.2',
 wallet:'M20 9V7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15v-5M21 11h-5a2.5 2.5 0 0 0 0 5h5z',
 heart:'M12 21 3 12C-2 4 7 1 12 7c5-6 14-3 9 5Z',
 zap:'M14 2 4 14h7l-1 8 10-13h-7Z',
 down:'m6 9 6 6 6-6',left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',
 play:'m7 4 12 8-12 8Z',fast:'m3 5 9 7-9 7zm10 0 9 7-9 7z',
 edit:'M16 4a2.9 2.9 0 0 1 4 4L8 20l-5 1 1-5ZM14 6l4 4',
 pin:'M12 22C6 15 4 13 4 9a8 8 0 0 1 16 0c0 4-2 6-8 13zM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 x:'m6 6 12 12M6 18 18 6',check:'m4 12 5 5L20 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 target:'M21 12a9 9 0 1 1-9-9m4 9a4 4 0 1 1-4-4m0 4 9-9m-4 0v4h4',
 note:'M6 3h14v18H6q-2 0-2-2V5q0-2 2-2ZM8 3v18m3-13h6m-6 4h4',
 list:'M9 6h12M9 12h12M9 18h12M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2',
 msg:'M4 4h16q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 1-2ZM8 9h9m-9 4h5',
 star:'M12 2q1 9 10 10-9 1-10 10-1-9-10-10Q11 11 12 2Z',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',chart:'M4 20V10m8 10V4m8 16v-7',
 reload:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
 sleep:'M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5Z',
};
const icon=(k,n=19)=>'<svg class="icon" aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" stroke="currentColor" fill="'+(['play','fast'].includes(k)?'currentColor':'none')+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
const logo='<svg width="37" height="37" viewBox="0 0 40 40" fill="currentColor">'+Array.from({length:5},(_,i)=>'<path transform="rotate('+72*i+' 20 20)" d="M20 19C16 16 9 10 15 4Q18 1 20 4Q23 1 26 4C30 10 23 17 20 19" />').join('')+'<circle cx="20" cy="20" r="5" fill="white"/><circle cx="20" cy="20" r="3" fill="#ffd27c"/></svg>';

function timeArt(i){
 i=runBase821(i);
 const content=['<circle cx="23" cy="27" r="12" fill="#ffb749"/><path d="M3 27h40v14H3z" fill="#fff1d7"/><path d="M6 27h34m-29 5h23m-18 5h13M23 6v4M8 12l3 3m27-3-3 3" stroke="#ec9940" stroke-width="2.8" stroke-linecap="round"/>','<circle cx="19" cy="18" r="11" fill="#ffbc56"/><path d="M19 2v3M5 18H2m6-12 2 3m20-3-2 3" stroke="#fdb550" stroke-width="2.6" stroke-linecap="round"/><path fill="#88adeb" d="M10 37a7 7 0 0 1 1-14q4-12 15-7 5 1 7 8a7 7 0 1 1 0 13Z"/><path fill="#fff" d="M8 34a5 5 0 1 1 4-10q5-10 13-5 5 3 4 7a5 5 0 1 1 2 8Z"/>','<path fill="#8877db" d="M22 6A17 17 0 1 0 41 27 15 15 0 0 1 22 6"/><path fill="#f4b549" d="M32 5l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>','<circle cx="23" cy="23" r="11" fill="#F8B644"/><path d="M23 3v5m0 30v5M3 23h5m30 0h5M9 9l4 4m20 20 4 4M9 37l4-4m20-20 4-4" stroke="#ee9d31" stroke-width="3" stroke-linecap="round"/>','<path fill="#fd927b" d="M8 29a15 15 0 1 1 30 0Z"/><path d="M4 29h38M10 34h23m-18 5h13" stroke="#eb8165" stroke-width="2.6" stroke-linecap="round"/><path d="M5 9q5 0 6 4 2-4 7-4" stroke="#ba6b6a" fill="none" stroke-width="2"/>','<path d="M9 34a8 8 0 0 1 0-16 12 12 0 0 1 23 0 8 8 0 1 1 2 16" fill="#FFF1CF"/><path d="M9 33h28q-1 9-14 9T9 33" fill="#77bcaf"/><path d="M15 26c5-4-3-5 2-9m6 9c5-4-3-5 2-9m5 9c5-4-3-5 2-9" fill="none" stroke="#D29D46" stroke-width="2" stroke-linecap="round"/>'][[0,3,5,1,4,2][i]];
 return '<span class="art a'+i+'"><svg width="34" height="34" viewBox="0 0 46 46">'+content+'</svg></span>'
}

;
// Wardrobe miniatures share a small paper-and-ink palette. The two original
// sets use their painted thumbnails; no miniature artwork enters the save.
var garmentIcon=(()=>{
 const dyes=['f8f4ed','f6f3ee','f8f6f3','6789ad','47424b','edaab3','f8f5f1','eee0c9','3f3c42','c9c9ce',
  'e59dab','627897','6f6b77','e8d0ad','ac8163','aaabb3','f7e9ce','e7abb6','984557','f4f1e9',
  'c6c7cf','42414c','edb1bb','383943','a2c1d9','9da2ad','faf4e6','f1bbbf','393747','e9e6dd',
  'e1d4b8','303e60','f7eacb','4d8c83','f2d8b2','7d8ca4','e0ecf6','374769','93d3bd'];
 let serial=0;
 return function garmentIcon(id){
  id=Number(id);
  if(id===39||id===40)return '<i class="wcGarment" aria-hidden="true" style="display:block;aspect-ratio:1;background:var(--looks) '+(id===39?0:100)+'% 50%/200% 100% no-repeat;mix-blend-mode:multiply"></i>';
  if(!dyes[id])return '';
  const is=(...ids)=>ids.includes(id),tone='#'+dyes[id],uid='wardInk'+(++serial);
  const ink='#372e41',gold='#bc8d50',white='#fffdf5',fabric='url(#'+uid+')';
  const tint=(k,target)=>'#'+[1,3,5].map(i=>Math.round(parseInt(tone.slice(i,i+2),16)*(1-k)+target*k).toString(16).padStart(2,'0')).join('');
  const edge=tint(.42,41),shadow=tint(.3,45),light=tint(.43,255);
  const path=(d,f=fabric,s=edge,w=1,a=1)=>'<path d="'+d+'" fill="'+f+'" stroke="'+s+'" stroke-width="'+w+'" opacity="'+a+'"/>';
  const pen=(d,c=edge,w=1,a=.74)=>path(d,'none',c,w,a);
  const wash=(d,a=.15,c=ink)=>path(d,c,'none',0,a);
  const bead=(x,y,r=1.1,c=gold)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
  const group=(x,s)=>'<g transform="'+x+'">'+s+'</g>',both=s=>s+group('translate(100 0) scale(-1 1)',s);
  const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
  const buttonRow=(x,y,n,dy=7)=>repeat(n,k=>bead(x,y+k*dy,1.42,edge)+bead(x-.28,y+k*dy-.25,.87,white));
  const bow=(x,y,c)=>{
   const half=path('M0 0Q-11-8-7 1Q-7 5 0 1L-6 11L-2 9Z',c,edge,.6);
   return group('translate('+x+' '+y+')',half+group('scale(-1 1)',half)+bead(0,0,1.6,c));
  };
  const hook=pen('M46 9a4 4 0 1 1 6 3q-2 1-2 5',gold,1.6,1);
  const hanger=hook+path('M50 16Q29 24 24 30Q23 32 28 32H72Q77 32 76 30Q71 24 50 16Z M50 19L69 29H31Z','#d4af80','#b38d60',.85);
  const bar=hook+pen('M20 22L50 16L80 22Z','#bd955c',1.9);
  let art='';
  function skirt(){
   const y=is(23)?67:80;
   const outline='M29 26H71L88 '+(y-4)+'Q50 '+(y+8)+' 12 '+(y-4)+'Z';
   let folds=both(wash('M30 32L14 '+(y-5)+'L25 '+(y-2)+'Z',.24));
   if(id===8){
    folds+=both(pen('M36 33L29 77M27 37q5 4 9 4',light,1.1)+wash('M38 33L31 77L40 78Z',.15,white));
    folds+=buttonRow(50,37,5,9)+pen('M50 30V81',edge,.7);
   }else{
    folds+=repeat(8,i=>{
     const x=30+i*5,u=14+i*9,b=y-4+12*i*(8-i)/32;
     return wash('M'+x+' 32L'+u+' '+(b-1)+'l4 .6L'+(x+2)+' 32Z',.36)+pen('M'+(x+2)+' 32L'+(u+5)+' '+b,white,.85,.5)
    });
    if(id===23)folds+=pen('M15 58Q50 69 85 58M14 61Q50 72 86 61',white,1.3,.84);
   }
   return path(outline)+folds+path('M28 25Q50 28 72 25V32Q50 35 28 32Z',shadow)+both(path('M33 21H36V29H33Z','#d0a56c','#a78455',.7))+bead(67,29,1.3)
  }
  function pants(short=false){
   const denim=is(3,11,24),jog=is(12,15,38),wide=id===34;
   const l=short?14:wide?18:jog?27:22,r=short?46:wide?47:44;
   const y=short?72:92,b=short?52:43,a=short?22:27;
   const outline='M'+a+' 24Q21 34 '+l+' '+(y-2)+'L'+r+' '+y+'L50 '+b+'L'+(100-r)+' '+y+'L'+(100-l)+' '+(y-2)+'Q79 34 '+(100-a)+' 24Z';
   const cuff='M'+(l-.2)+' '+(y-7)+'l'+(r-l+1)+' 2v6l-'+(r-l+2)+' -2Z';
   const seam='M'+(a+1)+' 31L'+(l+1.6)+' '+(y-4)+'M'+(a+11)+' 31q0 8 -11 9';
   return path(outline)+both(
    wash('M'+(a+1)+' 31L'+l+' '+(y-3)+'L'+(l+5)+' '+(y-2)+'Z',.22)+
    wash('M44 38L'+r+' '+y+'L50 '+b+'Z',.18)+pen(seam,denim?'#f2d4a6':edge,.95)+
    pen('M43 36l-9 5M45 38l-8 7M34 48l2 '+(y-57),white,1.2,.4)+
    (jog||short&&denim?path(cuff,jog?shadow:light,edge,.75):pen('M'+(l+1)+' '+(y-5)+'l'+(r-l-1)+' 2',light,1.25))+
    (id===12?pen('M30 32L31 84',white,2):'')+
    path('M'+(a+3)+' 20h3v8h-3Z','#c19c68','#957753',.6))+
    path('M'+a+' 24Q50 27 '+(100-a)+' 24v6q-'+(50-a)+' 3 -'+(100-a*2)+' 0Z',tone)+
    (jog?bow(50,29,white):pen('M50 31v12q4 0 4-9',edge,.8)+bead(50,28,1.6,denim?gold:shadow)+both(pen('M38 25v6',edge,2)))
  }
  function dress(){
   const long=is(28,36),sleeve=is(0,18,26,27),print=id===26,strap=is(28,36);
   const hem=long?91:82,left=long?15:18;
   const collar=strap?'M36 29Q43 23 50 30Q57 23 64 29':id===18?'M32 24L43 19H57L68 24':'M32 24L42 20Q50 32 58 20L68 24';
   const top=collar+'L62 43H38Z';
   const skirt='M38 42Q29 51 '+left+' '+(hem-3)+'Q26 '+(hem+4)+' 34 '+hem+'Q42 '+(hem+5)+' 50 '+(hem+1)+'Q58 '+(hem+5)+' 66 '+hem+'Q74 '+(hem+4)+' '+(100-left)+' '+(hem-3)+'Q71 51 62 42Z';
   const arms=id===18?path('M34 23Q25 24 24 33L19 58L25 60L33 36L37 39Z')+pen('M19 55l7 2',light):path('M35 23Q24 22 25 35L32 38L36 33Z')+pen('M26 33L32 36',light,1.6);
   let art=both(sleeve?arms:pen('M38 29L40 21L43 19',edge,id===36?1.4:2.6,1));
   art+=path(top)+path(skirt)+both(wash('M32 29L38 42H45L40 37Z')+
    repeat(3,i=>{
     const x=38+i*4.7,b=left+3+i*10;
     return wash('M'+x+' 43L'+b+' '+(hem-1)+'L'+(b+6)+' '+(hem+.1)+'Z',.19-i*.022)+
       pen('M'+(x+2)+' 48L'+(b+6)+' '+(hem-1),white,1.35,.5)
    }));
   if(print||id===27||id===36){
    const count=print?4:3;
    art+=repeat(count,k=>repeat(k+3,i=>{
     const x=41-k*4+i*(18+k*8)/(k+2),y=49+k*9+(i%2)*3;
     return print?pen('M'+x+' '+y+'l2 3', '#71967c',1.2)+bothPetals(x,y):bead(x,y,1,white)
    }));
   }
   if(id===18)art+=path('M43 15H57V22Q50 24 43 22Z',shadow)+repeat(4,i=>pen('M'+(43+i*4.5)+' 25v14',light,.8));
   if(id===0)art+=pen('M40 22Q50 37 60 22M21 75Q50 82 79 75','#c7aa83',1.45)+buttonRow(50,31,3,4);
   if(id===36)art+=both(wash('M39 44L15 89Q31 81 42 58Z',.64,white)+pen('M19 84L39 48',white,1.5));
   art+=path('M37 40Q50 42 63 40V44Q50 46 37 44Z',id===0?'#c9ad8a':shadow,edge,.8);
   if(!is(18,28))art+=bow(58,42,id===0?'#c3a378':id===27?'#cd7488':id===36?white:light);
   if(id===28)art+=pen('M36 29Q43 23 50 30Q57 23 64 29',light,1.5)+pen('M18 83Q50 94 82 83',light,1);
   return art
  }
  function bothPetals(x,y){
   return group('translate('+x+' '+y+')',pen('M-1.8 0H1.8M0 -1.8V1.8','#d68982',1.6,1)+bead(0,0,.78,'#dda452'))
  }
  function shirt(){
   const short=is(2,19,21,22,5),puff=id===22,hood=is(10,13,30),coat=is(7,14,35),zip=is(6,30,38),cardi=id===16;
   const long=is(7,14),bottom=long?90:id===20?64:id===35?78:71,knit=is(9,16,17);
   const cuff='M10 62L21 65L19 71L8 68Z';
   let arm=short?path(puff?'M28 26Q11 24 11 44L22 49L33 37Z':'M28 26L8 43L19 52L32 41Z')+
    pen(puff?'M12 41L23 46':'M11 41L21 49',edge,1):
    path('M28 26Q21 26 17 36L8 64L20 68L30 42Z')+path(cuff,shadow)+wash('M27 29L17 66L21 66L32 42Z')+pen('M12 57L19 60L14 60',light,1);
   const torso='M27 26L40 19Q50 23 60 19L73 26Q70 44 75 '+(bottom-1)+'Q50 '+(bottom+4)+' 25 '+(bottom-1)+'Q30 44 27 26Z';
   let art=hood?path('M33 27Q30 12 50 16Q70 12 67 27L50 35Z'):'';
   art+=both(arm)+path(torso)+both(wash('M27 28L35 44L30 '+(bottom-1)+'L25 '+(bottom-1)+'Q30 49 27 28Z',.18)+
    pen('M30 29Q35 36 31 47M30 49L39 43M30 54L36 51',light,1.3));
   if(coat||cardi||is(5,33)){
    art+=pen('M50 35V'+bottom,edge,1.2)+both(path('M40 19L50 40L34 31L38 28L34 25Z',light,edge,.85)+
     (coat||cardi?path('M30 54L42 55L41 58L30 57Z',tone,edge,.7):''))+
     (coat?both(buttonRow(46,43,3,8)):buttonRow(50,42,4,7));
    if(long)art+=path('M26 50Q50 53 74 50L75 55Q50 58 25 55Z',shadow,edge,.75)+bow(53,52,tone);
    if(id===33)art+=wash('M37 39L42 65L47 54L46 43Z',.38,white)+path('M54 39H66V48L60 51L54 48Z',tone,edge,.65);
    if(id===5)art+=pen('M27 67Q50 70 73 67',white,2)+path('M55 39H66V49H55Z',light,edge,.8);
   }else if(hood){
    art+=path('M34 24Q32 14 50 17Q68 14 66 24Q60 29 50 33Q40 29 34 24Z',shadow)+
     both(pen('M44 30L42 44',white,1.6)+bead(42,44,1.2,white))+
     (zip?'':path('M37 49H63L68 62H32Z',tone)+pen('M39 50L34 60M61 50L66 60',light,1.3));
   }else if(id===20){
    art+=path('M20 29L80 29L76 37Q50 43 24 37Z',light)+bow(50,36,white);
   }else if(is(21,22))art+=path('M39 20V32H61V20Q50 23 39 20Z',shadow)+pen('M38 20V33H62V20',light,1.5)+(puff?bow(50,34,light):'');
   else if(is(6,9,38))art+=path('M39 16H61V26Q50 29 39 26Z',shadow)+pen('M40 19H60',light);
   else art+=path(id===17?'M40 19L50 34L60 19Q50 22 40 19Z':'M40 19Q50 39 60 19Q50 22 40 19Z',shadow,edge,.85);
   if(id===6)art+=repeat(5,k=>pen('M28 '+(30+k*8)+'q22 4 44 0',edge,1.45,.6)+pen('M29 '+(32+k*8)+'q21 4 42 0',white,1.7))+
    both(pen('M17 39l10 3M14 47l10 3M12 55l10 3',edge,1.2));
   if(knit)art+=both(repeat(3,k=>pen('M'+(33+k*4)+' 36q-2 18-1 30',shadow,.85,.52)))+pen('M26 65Q50 68 74 65',shadow,1.4);
   if(zip)art+=pen('M50 25V70',edge,1.6)+pen('M49 25V70',white,1.1)+bead(50,29,1.5);
   if(id===19)art+=path('M55 34H66V43L60 46L55 43Z',tone,edge,.82)+pen('M56 36H65','#7b949f',1.6);
   if(id===38)art+=both(pen('M25 29L13 61M40 24L44 34',white,2.7))+pen('M28 62H72',white,3);
   if(is(10,13,38,30))art+=path('M26 65Q50 68 74 65V71Q50 74 26 71Z',shadow,edge,.8);
   return art
  }
  function shoes(){
   const sport=id===37,canvas=id===1;
   const shoe=path('M14 49L16 31Q16 26 21 29Q32 39 42 29L49 26Q62 42 75 43Q86 44 86 54L82 58H14Z')+
    path('M14 50Q70 55 86 49L86 57Q71 63 14 58Z',white,edge,1.3)+
    pen('M16 55Q73 59 84 54',canvas?'#9d5954':edge,.95)+
    path('M19 32Q30 42 43 31L48 29L42 36Q28 43 19 32Z',shadow,edge,.65)+
    pen('M16 40Q23 41 24 51M39 36Q50 39 57 51',edge,.86)+
    (canvas?path('M65 51Q68 42 75 43Q84 43 86 49Z',light,edge,.8)+bead(32,44,3.2,'#8995a7'):
     sport?path('M17 42L36 49L52 40L39 53H27Z','#d6e6ef',edge,.7)+pen('M68 46L76 47','#d6e6ef',2):
     bothPetals(33,44)+pen('M24 42L28 51M37 42L41 51','#cba982',2.6))+
    repeat(4,i=>pen('M'+(44+i*5)+' '+(34+i*3)+'l6 -3',edge,3.1)+pen('M'+(44+i*5)+' '+(34+i*3)+'l6 -3',white,1.7));
   return group('translate(10 -7) rotate(-15 50 44) scale(.91)',shoe)+group('translate(-3 17) rotate(7 50 44)',shoe)
  }
  function swim(){
   return both(pen('M29 36L35 23L41 19',edge,4))+
    path('M29 29Q36 22 50 34Q64 22 71 29Q61 44 70 63Q58 64 54 77H46Q42 64 30 63Q39 44 29 29Z')+
    both(wash('M31 31L46 49L37 62L31 63Q39 44 31 31Z',.24)+pen('M30 34L45 48L37 62',light,1.8))+
    (id===31?pen('M34 39L50 52L65 39',white,2):path('M32 49Q50 53 68 49Q72 59 79 66Q50 77 21 66Q28 59 32 49Z')+bow(49,51,'#c79269'))
  }
  if(is(1,29,37))art=shoes();
  else if(is(4,8,23))art=bar+skirt();
  else if(is(3,11,12,15,24,25,34))art=bar+pants(is(3,24,25));
  else if(is(0,18,26,27,28,36))art=hanger+dress();
  else if(is(31,32))art=hanger+swim();
  else if(is(5,38))art=group('translate(19 18) scale(.82)',bar+pants(id===5))+group('translate(-2 5) scale(.78)',hanger+shirt());
  else art=group(id===19?'translate(-4 1) scale(1.08 1.07)':id===20?'translate(0 6)':is(7,14)?'':'translate(0 4)',hanger+shirt());
  return '<svg class="wcGarment" aria-hidden="true" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" style="display:block;aspect-ratio:1" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd">'+
   '<defs><linearGradient id="'+uid+'" x1="0" y1="0" x2=".94" y2=".26">'+
   [shadow,tone,light,tone,light,tone,shadow].map((c,i)=>'<stop offset="'+[0,.16,.32,.53,.74,.89,1][i]+'" stop-color="'+c+'"/>').join('')+'</linearGradient></defs>'+
   '<ellipse cx="50" cy="95" rx="27" ry="2.2" fill="#76648a" opacity=".08"/>'+art+'</svg>'
 }
})();

;
// The room, drawer, and camera are transient. Keep all equipment in the v4 save.
let wardTab=0,wardType=0,wardQty=1,wardSize='',wardPreview=-1,wardSource;

let wardView=0,wardKg=null,wardWide=false,wardFrame=null,wardFrom=0,wardAuto=false;
let wardPaused=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const wardRailOrder=[1,4,2,3,5];
const wardRailIcons=['','wcDress','wcTee','wcSkirt','wcCoat','wcShoe'];
function stance81(state){
 if(type979(state)!=='petite')return 'rest';
 return state.wardPose81==='peace'?'peace':'night'
}
const naturalSheets83={"40":"natural40-014134721e89.webp","19":"natural19-25f7bcd4ee4e.webp","7":"natural7-5da08cdadc0f.webp"};
// Y in the full-length camera. Use an unbroken painted face up to the chin,
// then transition in the neck region, above the three different necklines.
function naturalSeam83(x,y){
 const radius=Math.abs(x-472);
 const edge=267-21*Math.max(0,Math.min(1,(radius-32)/60));
 const v=Math.max(0,Math.min(1,(y-edge)/17));
 return v*v*(3-2*v)
}
// Keep the pose token for old saves. Resolve the actual visible item by layer,
// not array order: an outer layer always covers a top or dress.
function naturalLook83(ids){
 return ids.find(i=>cat(i)==='外套')??ids.find(i=>cat(i)==='套装')??ids.find(i=>cat(i)==='上衣')??39
}
function wearPose83(ids){return stance81(s)}
function fittingPose82(ids=wardSelection().ids){
 return wardKg!==null&&stance81(s)==='night'?'peace':wearPose83(ids)
}
function posePicker81(){
 if(type979(s)!=='petite')return '';
 const selected=fittingPose82();
 return `<div id="wcStance" class="wcGlass wcStance" role="group" aria-label="衣柜与主页姿势">
  ${[['peace','比耶'],['night','自然']].map(([value,label])=>`<button type="button" data-pose81="${value}" aria-pressed="${selected===value}" onclick="selectPose81(this.dataset.pose81)">${label}</button>`).join('')}
 </div>`
}
function selectPose81(value){
 if(page!==3||onTitle||type979(s)!=='petite'||!['peace','night'].includes(value))return;
 if(value==='night'){
  if(wardKg!==null){wardKg=null;if(wardFrame!==null){cancelAnimationFrame(wardFrame);wardFrame=null}}
  else if(value===stance81(s))return
 }else if(value===stance81(s))return;
 s.wardPose81=value;
 wardRefresh('',false,true)
}
// Outfit previews run only with look=petite, where preview75 already prevents
// saves and loads. Keep the three older direct links and their compact picker.
function sampleId83(){
 if(look979!=='petite')return 0;
 const key=new URLSearchParams(location.search).get('outfit');
 if(key==='all')return 'all';
 return [40,19,7].includes(+key)?+key:0
}
const sampleOrder84=[40,...wardCats.slice(1).flatMap(type=>wardrobeIDs.filter(i=>i!==40&&cat(i)===type))];
let featured84=40;
function sampleSet84(i){
 // Show the selected garment clearly. Ordinary category taps still use the
 // player's current mix, including a jacket or shoes until they come off.
 const kind=cat(i);
 if(kind==='上衣')return [i,({9:11,10:15,13:3,17:8,20:24,21:34,22:23,33:11})[i]??4];
 if(kind==='下装')return [({3:13,4:19,8:17,11:33,12:10,15:10,23:22,24:20,34:21})[i]??defaultTop,i];
 if(kind==='外套')return [...(({6:[defaultTop,12],7:[39],14:[9,11],16:[39],30:[19,3],35:[defaultTop,34]})[i]??[39]),i];
 if(kind==='鞋子')return [i===37?38:40,i];
 return [i]
}
function sampleIndex84(i){
 const k=s.closet.findIndex(a=>a.i===i&&fitInfo(s,a).ok);
 if(k>=0)return k;
 const size=sampleId83()==='all'&&fitInfo(s,{i,size:'S'}).ok?'S':suggestedSize(s,i);
 return s.closet.push(wardrobeItem(i,size,s.date))-1
}
function sampleWear83(id,initial=false){
 const mode=sampleId83();
 if(!mode)return;
 if(mode==='all'){
  if(initial){
   // Keep a white tee and dark skirt first when separates need a partner.
   for(const i of [19,4,...sampleOrder84])sampleIndex84(i);
   id=40;s.wardPose81='night'
  }
  if(!sampleOrder84.includes(id))return;
  featured84=id
 }else{
  if(![40,19,7].includes(id))return;
  if(initial)for(const i of [19,4,7])sampleIndex84(i);
  s.wardPose81='night'
 }
 s.worn=sampleSet84(id).map(sampleIndex84);
 if(initial)return;
 wardType=0;wardTab=0;wardKg=null;wardPreview=-1;wardSize='';wardAuto=false;wardUndo=null;
 wardRefresh('',true)
}
function sampleToggle84(k){
 if(wardTab||wardKg!==null||!wardType||!s.worn.includes(k)||sampleId83()!=='all')return false;
 const type=cat(s.closet[k].i);
 if(type!==wardCats[wardType]||!['外套','鞋子'].includes(type))return false;
 wardWear(k);
 return true
}
function sampleStep84(delta){
 const n=sampleOrder84.length;
 sampleWear83(sampleOrder84[(sampleOrder84.indexOf(featured84)+delta+n)%n])
}
function sampleLabel84(ids){
 const selected=wardPreview>=0&&!wardTab?s.closet[wardPreview]?.i:null;
 if(ids.includes(selected))featured84=selected;
 if(!ids.includes(featured84))featured84=ids.find(i=>cat(i)==='外套')??ids[0];
 return clothes[featured84]+'<small>'+(sampleOrder84.indexOf(featured84)+1)+' / '+sampleOrder84.length+'</small>'
}
function sampleTrio84(ids){
 return ids.includes(7)?7:ids.includes(40)?40:ids.includes(19)?19:0
}
function sampleRefresh84(ids){
 const label=$('sample84');
 if(label){label.innerHTML=sampleLabel84(ids);return}
 for(const b of document.querySelectorAll('#wcRoom [data-sample83]'))b.setAttribute('aria-pressed',String(+b.dataset.sample83===sampleTrio84(ids)))
}
function samples83(ids){
 const mode=sampleId83();
 if(!mode)return '';
 if(mode==='all')return `<div class="samples83 samples84" role="group" aria-label="全衣柜试穿">
  <button type="button" aria-label="上一件" onclick="sampleStep84(-1)">${icon('left',18)}</button>
  <span id="sample84" aria-live="polite" aria-atomic="true">${sampleLabel84(ids)}</span>
  <button type="button" aria-label="下一件" onclick="sampleStep84(1)">${icon('right',18)}</button>
 </div>`;
 return `<div class="samples83" role="group" aria-label="自然姿势试穿">${[[40,'雾蓝花裙'],[19,'白色短袖'],[7,'米白长大衣']].map(([id,name])=>`<button type="button" data-sample83="${id}" aria-pressed="${sampleTrio84(ids)===id}" onclick="sampleWear83(${id})">${name}</button>`).join('')}</div>`
}

function wardLeave(){
 wardUndo=null;wardAuto=false;
 wardPreview=-1;wardView=wardType=wardTab=0;wardKg=null;wardWide=false;wardSize='';
 if(wardFrame!==null){cancelAnimationFrame(wardFrame);wardFrame=null}
}
// Save confirmed outfit, pose and inventory changes only. Keep the
// renderer, pose clock, focus and touch scroll alive while browsing.
let wardUndo=null;
function wardRefresh(message='',top=false,commit=false){
 const room=$('wcRoom'),stage=$('closetStage'),tray=$('wcTray');
 if(page!==3||!room||!stage||!tray||wardSource!==s){
  draw();if(message)toast(message);return
 }
 if(commit){
  inMemory=!put('auto',s);
  if(inMemory){draw();toast('暂时无法存档，请在设置中导出进度');return}
 }
 const d=wardSelection(),active=document.activeElement;
 const restore=active?.matches?.(':focus-visible')&&active?.dataset?.focus;
 const kg=d.at.weight, ids=d.ids.join(','),scrub=String(+d.testing);
 const pose=fittingPose82(d.ids);
 if(stage.dataset.stance==='night'&&pose==='peace'&&stance81(s)==='night'&&!message)message='试重暂用比耶，收起后恢复自然';
 const changed=stage.dataset.stance!==pose||stage.dataset.kg!==String(kg)||stage.dataset.ids!==ids||stage.dataset.scrub!==scrub;
 stage.dataset.ids=ids;stage.dataset.kg=kg;stage.dataset.scrub=scrub;stage.dataset.stance=pose;
 stage.dataset.gown=+d.ids.includes(36);
 for(const button of room.querySelectorAll('[data-pose81]'))button.setAttribute('aria-pressed',String(button.dataset.pose81===stage.dataset.stance));
 room.classList.toggle('wcClean',wardWide);
 sampleRefresh84(d.ids);
 room.classList.toggle('wcMeasuring',d.testing);
 if($('wcLens'))$('wcLens').hidden=true;
 const shop=document.querySelector('#top .wcShop');
 if(shop&&shop.getAttribute('aria-label')!==(wardTab?'返回衣柜':'选购新衣'))$('top').innerHTML=navBar();
 for(const b of room.querySelectorAll('.wcCategory'))b.setAttribute('aria-expanded',String(b.dataset.focus==='cat'+wardType));
 if(!wardType)tray.replaceChildren();
 else if(top||!$('wcCards')){tray.innerHTML=wardDrawer(d);wardFloatBind()}
 else {
  for(const b of $('wcCards').querySelectorAll('.fpThumb')){
   const i=+b.dataset.item,active=d.a?.i===i;
   b.setAttribute('aria-pressed',String(active));
   b.classList.toggle('fpOn',!wardTab&&s.worn.some(k=>s.closet[k].i===i));
   if(active&&!wardTab)b.dataset.key=d.k;
  }
 }
 const wt=room.querySelector('.wcWeight');
 wt.setAttribute('aria-pressed',String(d.testing));
 wt.setAttribute('aria-label',d.testing?'收起体型预览':'体型预览');
 $('wcKg').textContent=kg.toFixed(1);
 if(d.testing!==!!$('wcMeasures'))$('wcGauge').innerHTML=d.testing?wardScalePanel(d):'';
 $('wcStatus').innerHTML=wardStatus(d);
 if(changed)wardrobeMirror.sync();
 if(restore)document.querySelector('[data-focus="'+restore+'"]')?.focus({preventScroll:true});
 if(message)toast(message)
}
function wardFloatBind(){
 const room=$('wcRoom'),list=$('wcCards');
 if(!room)return;
 room.classList.toggle('wcMeasuring',wardKg!==null);
 if(!list)return;
 const update=()=>{
  list.parentElement.classList.toggle('fpAbove',list.scrollTop>3);
  list.parentElement.classList.toggle('fpBelow',list.scrollTop+list.clientHeight<list.scrollHeight-3)
 };
 list.addEventListener('scroll',update,{passive:true});
 const selected=list.querySelector('[aria-pressed=true]');
 if(selected&&selected.offsetTop+selected.offsetHeight>list.clientHeight)
  list.scrollTop=selected.offsetTop+selected.offsetHeight/2-list.clientHeight/2;
 update();
 list.addEventListener('keydown',e=>{
  const btn=e.target.closest('.fpThumb');
  if(!btn||e.altKey||e.metaKey||e.ctrlKey)return;
  const to=({ArrowDown:btn.nextElementSibling,ArrowUp:btn.previousElementSibling,Home:list.firstElementChild,End:list.lastElementChild})[e.key];
  if(to){e.preventDefault();to.focus({preventScroll:true});to.scrollIntoView({block:'nearest',inline:'nearest'})}
 })
}
function wardSwitchSource(){
 if(wardTab&&!wardHas(wardType)){wardClose();return}
 wardGo(wardTab?0:1,wardType||1)
}
function wardDismiss(){
 if(wardWide)return;
 if($('wcLens')&&!$('wcLens').hidden){$('wcLens').hidden=true;return}
 if(wardType)wardClose()
}
document.addEventListener('click',e=>{
 if(page!==3||onTitle||dlg.open||!wardType||wardWide)return;
 if(e.target.closest?.('#closetStage')&&!e.target.closest('button'))wardDismiss()
});
window.addEventListener('resize',()=>{const list=$('wcCards');if(list)list.dispatchEvent(new Event('scroll'))},{passive:true});


function wardGo(t,c,select=-1){
 if(t&&select===retiredTop)select=defaultTop;
 wardUndo=null;
 const item=t?select:s.closet[select]?.i;
 wardType=c||(item>=0?wardCats.indexOf(cat(item)):1);
 wardAuto=false;wardTab=+t;wardPreview=select;wardSize='';wardWide=false;wardRefresh('',true)
}
function wardHas(c){return s.closet.some(a=>cat(a.i)===wardCats[c])}
function wardCategory(c){
 if(wardType===c)return wardClose();
 // A new player can try the shop's items in an empty category immediately.
 const shop=wardTab&&!wardAuto,empty=!wardHas(c);
 wardGo(shop||empty?1:0,c);wardAuto=!shop&&empty
}
function wardClose(){
 wardUndo=null;wardAuto=false;wardType=0;wardTab=0;wardPreview=-1;wardSize='';wardWide=false;wardRefresh('',true)
}
function wardPick(k){
 if(wardTab&&!wardrobeIDs.includes(k))return;
 if(sampleToggle84(k))return;
 if(!wardType)return;
 const a=wardTab?wardProduct(k):s.closet[k];
 if(!a||cat(a.i)!==wardCats[wardType])return;
 if(wardTab||wardKg!==null){
  if(k!==wardPreview)wardSize='';
  wardPreview=wardPreview===k?-1:k;wardRefresh();return
 }
 if(s.worn.includes(k)){
  if(wardPreview===k){wardMore();return}
  wardPreview=k;wardRefresh();return
 }
 wardPreview=k;wardUndo=null;
 if(!wardCombo(k)){wardRefresh();return}
 wardWear(k)
}
function wardUndoLast(){
 const before=wardUndo;
 if(!before||wardTab||wardKg!==null||!s.worn.includes(before.k))return;
 if(before.prior.some(k=>!s.closet[k]||!fitInfo(s,s.closet[k]).ok))return;
 closeModal();s.worn=before.prior;wardPreview=-1;wardUndo=null;
 wardRefresh('',false,true)
}

function wardFocus(){
 wardWide=!wardWide;
 const room=$('wcRoom');
 if(!room)return;
 room.classList.toggle('wcClean',wardWide);

 $('wcLens').hidden=true;
 const b=$('wcEye');
 b.setAttribute('aria-label',wardWide?'显示界面':'隐藏界面');
 b.title=b.getAttribute('aria-label');b.innerHTML=icon(wardWide?'wcShow':'wcHide',20);
 wardrobeMirror.sync()
}
function wardBack(){
 if(wardWide)return wardFocus();
 if($('wcLens')&&!$('wcLens').hidden){$('wcLens').hidden=true;return}
 if(wardType)return wardClose();
 if(wardKg!==null)return wardScale();
 gotoPage(wardFrom)
}
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||e.repeat||page!==3||onTitle||dlg.open)return;
 e.preventDefault();wardBack()
});
function wardScale(){
 wardKg=wardKg===null?s.weight:null;
 if(wardKg===null&&!wardTab&&!s.worn.includes(wardPreview))wardPreview=-1;
 wardRefresh()
}
function wardBodyText(at){
 const [kg,chest,waist,hip]=body(at);
 return '胸 '+chest+'　腰 '+waist+'　臀 '+hip+' cm'
}
function wardTestWeight(v){
 if(wardKg===null||!$('closetStage'))return;
 wardKg=round(BodyRules.limit(+v));
 $('wcKg').textContent=wardKg.toFixed(1);
 if(wardFrame!==null)return;
 wardFrame=requestAnimationFrame(()=>{
  wardFrame=null;
  if(wardKg===null||!$('closetStage')||!$('wcMeasures'))return;
  const d=wardSelection(),active=$('closetStage');
  $('wcMeasures').setAttribute('aria-label',wardBodyText(d.at));
  $('wcStatus').innerHTML=wardStatus(d);
  active.dataset.ids=d.ids.join(',');active.dataset.kg=wardKg;active.dataset.stance=fittingPose82(d.ids);
  active.dataset.gown=+d.ids.includes(36);
  wardrobeMirror.sync()
 })
}

function wardTrash(k,ok=false){
 const a=s.closet[k];
 if(!a||s.worn.includes(k)||starterOutfits.includes(a.i)&&s.closet.findIndex(b=>a.i===b.i)===k)return;
 if(!ok)return ask('清出这件衣服？',clothes[a.i]+' · '+a.size+' 码，清出后无法恢复。',()=>{if(s.closet[k]===a)wardTrash(k,true)});
 s.closet.splice(k,1);s.worn=s.worn.map(x=>x>k?x-1:x);wardPreview=-1;
 wardUndo=null;wardRefresh('已清出'+clothes[a.i],true,true)
}
// Match separates without changing the outfit until the user chooses 穿上.
function wardPair(a,at=s){return wardrobeShop.pair(s,a,at)}
function wardCombo(k){return wardrobeShop.combo(s,k)}
function wardWear(k){
 const a=s.closet[k];if(!a||wardKg!==null||wardTab)return;
 const on=s.worn.includes(k),prior=[...s.worn];
 if(on){
  if(!['鞋子','外套'].includes(cat(a.i)))return;
  s.worn=s.worn.filter(n=>n!==k)
 }else{
  if(!fitInfo(s,a).ok)return toast('这件穿不上，可以选购其他尺码');
  const list=wardCombo(k);if(!list)return toast('请先选择能搭配的单品');
  s.worn=list
 }
 wardUndo=on?null:{k,prior};wardPreview=on?-1:k;wardSize='';sfx908('cloth');wardRefresh(on?'已取下'+clothes[a.i]:'',false,true)
}
function wardRecommended(i){return suggestedSize(s,i)}
function wardProduct(i){return wardrobeItem(i,wardSize||wardRecommended(i),s.date)}
function wardOrder(i,quiet=false){
 if(!wardrobeIDs.includes(i)||wardKg!==null)return;
 const {error,k,undo}=wardrobeShop.buy(s,wardProduct(i));
 if(error){
  if(!quiet)toast(({owned:'这件衣服的这个尺码已在衣柜里',size:'这个尺码穿不上，请换大一码',cash:'余额不足'})[error]);
  return
 }
 wardTab=0;wardAuto=false;wardUndo=undo;wardSize='';wardPreview=k;
 if(undo)sfx908('cloth');
 wardRefresh(undo?'':'已放入衣柜',true,true)
}
function wardBonusText(o){
 return Object.entries(o).map(([key,n])=>(names[key]||skills[key])+' +'+n).join('　')
}

function wornIds(state,ids=state.worn.map(k=>state.closet[k].i)){
 if(!ids.some(i=>['上衣','套装'].includes(cat(i))))ids.unshift(5);
 return ids
}
function wardSelection(){
 const testing=wardKg!==null,at=testing?{weight:wardKg}:s;
 const k=wardPreview>=0?wardPreview:(wardTab?-1:s.worn.find(n=>!wardType||cat(s.closet[n].i)===wardCats[wardType])??-1);
 const a=k>=0?(wardTab?wardProduct(k):s.closet[k]):null;
 const on=!!a&&!wardTab&&s.worn.includes(k),info=a&&fitInfo(at,a);
 const trial=a&&!on;
 // A too-small item can be inspected but cannot replace the worn outfit.
 const show=trial&&(info.ok||testing);
 let ids=wornIds(s),missing='';
 if(show){
  // The weight slider reports sizing changes without swapping companion garments.
  const pair=wardPair(a);
  ids=pair.rest.map(n=>s.closet[n].i).concat(a.i);
  missing=pair.missing;
  if(missing)ids.push(missing==='上衣'?defaultTop:4);
  ids=wornIds(s,ids)
 }
 return {a,k,on,at,info,trial,testing,ids,missing}
}
function wardStatus({a,k,on,info,testing,missing}){
 if(!a||(!testing&&wardPreview<0))return '';
 const buy=wardTab&&!testing;
 const view=testing?'体型预览':buy?'选购':on?'已穿上':'无法换上';
 let hint='';
 if(buy)hint=`<strong>${yuan(clothingCost(a.i))}</strong><span class="fpBuy">${cat(a.i)==='鞋子'?'选购':'选码'}</span>`;
 else if(!testing&&!on)hint=missing?'缺少'+missing:'换个尺码';
 else hint=`<strong>${a.size} 码</strong><span class="wcFit ${info.tone}">${info.label}</span>`;
 return `<button type="button" class="fpTicket" data-focus="detail" aria-haspopup="dialog" aria-label="${view}，${clothes[a.i]}，${buy?yuan(clothingCost(a.i)):on||testing?a.size+' 码，'+info.label:hint}，查看详情" onclick="wardMore()">
 <span class="fpName">${clothes[a.i]}</span><span class="fpHint">${hint}</span>${icon('right',15)}</button>`
}
function wardMore(){
 const d=wardSelection(),{a,k,on,info,testing,missing}=d;
 if(!a)return;
 const i=a.i,shoe=cat(i)==='鞋子',buy=wardTab&&!testing,cost=clothingCost(i);
 const detail=shoe?'鞋码 36':info.zone+(info.ok?'余 ':'超 ')+Math.abs(info.room).toFixed(1)+' cm';
 const primary=(t,code)=>`<button type="button" class="btn main" ${code?'onclick="closeModal();'+code+'"':'disabled'}>${t}</button>`;
 const light=(t,code)=>`<button type="button" class="btn" onclick="closeModal();${code}">${t}</button>`;
 let actions='',options='',extra='',note='',title=clothes[i];
 const fitLine=`<div class="fpFitRow"><span>${shoe?'鞋码':'尺码'} <b>${a.size}</b></span><span class="wcFit ${info.tone}">${info.label}</span>${shoe?'':'<span>'+detail+'</span>'}</div>`;
 if(testing){
  title='预览 · '+title;note='仅预览，不写入存档';
  extra=`<p>${wardBodyText(d.at)}</p>`;actions=light('结束预览','wardScale()')
 }else if(buy){
  const {owned:known,error}=wardrobeShop.quote(s,a);
  note='余额 '+yuan(s.cash);
  if(!shoe)options=`<label class="fpSelect"><span>试穿尺码</span><select aria-label="试穿尺码" onchange="wardChangeSize(this.value)">${sizes.map(z=>`<option value="${z}" ${z===a.size?'selected':''}>${z}${z===wardRecommended(i)?' · 推荐':''}</option>`).join('')}</select></label>`;
  if(!info.ok)actions=primary('这个尺码穿不上','');
  else if(known>=0)actions=primary('已拥有 · '+(s.worn.includes(known)?'查看':missing?'回衣柜':'穿上'),'wardGo(0,'+wardType+');wardPick('+known+')');
  else if(error==='cash')actions=primary('余额不足','');
  else {
   note+=missing?' · 购入后放入衣柜':' · 购入后自动穿上';
   actions=primary('确认购入 '+yuan(cost),'wardConfirmBuy('+i+')')
  }
  extra=`<p>${missing?'需另配'+missing+' · ':''}单件加成　${wardBonusText(clothingBonus(i))}</p>`;
  actions+=light('继续试穿','')
 }else{
  note=on?'已穿上':missing?'缺少搭配的'+missing:'当前尺码穿不上';
  if(on){
   if(['外套','鞋子'].includes(cat(i)))actions+=primary('取下','wardWear('+k+')');
   if(wardUndo?.k===k)actions+=light('撤销换装','wardUndoLast()');
  }else if(info.ok&&!missing)actions+=primary('穿上','wardWear('+k+')');
  else if(missing)actions+=primary('选购'+missing,'wardGo(1,'+wardCats.indexOf(missing)+')');
  extra=`<p>${on?'穿搭加成':'单件加成'}　${wardBonusText(on?wornBonus(s):clothingBonus(i))}</p>`;
  const copies=s.closet.map((b,n)=>({b,n})).filter(r=>r.b.i===i);
  if(copies.length>1)options=`<div class="fpCopies">${copies.map(({b,n})=>`<button class="btn" ${k===n?'disabled':''} onclick="closeModal();wardPick(${n})">${b.size} 码${s.worn.includes(n)?' · 已穿':''}</button>`).join('')}</div>`;
  if(!shoe)actions+=light('换个尺码','wardGo(1,'+wardType+','+i+')');
  actions+=light('管理衣物','wardManage()')
 }
 modal(title,`<div class="fpDetails">
 <div class="fpProduct">${garmentIcon(i)}<div>${buy?'<b class="fpMoney">'+yuan(cost)+'</b>':''}<div>${note}</div></div></div>
 ${options}${fitLine}${extra}<div class="fpActs">${actions}</div></div>`);
}
function wardChangeSize(size){
 if(!wardTab||!sizes.includes(size)||wardPreview<0)return;
 wardSize=size;wardRefresh();wardMore();dlg.querySelector('select')?.focus({preventScroll:true})
}
function wardConfirmBuy(i){
 if(!wardTab||wardKg!==null||wardPreview!==i)return;
 wardOrder(i,true)
}
function wardManage(){
 if(wardTab||wardKg!==null)return;
 modal('管理'+wardCats[wardType],`<div class="fpDetails">${wardRows().map(({a,k})=>{
  const first=starterOutfits.includes(a.i)&&s.closet.findIndex(b=>a.i===b.i)===k;
  const why=s.worn.includes(k)?'已穿':first?'初始服装':'';
  return `<div class="fpSelect">${garmentIcon(a.i)}<b>${clothes[a.i]} · ${a.size}</b>${why?'<small>'+why+'</small>':'<button class="btn" onclick="closeModal();wardTrash('+k+')">清出</button>'}</div>`
 }).join('')}</div>`)
}

function wardBuy(i){
 const price=prices[i]*wardQty;if(!items[i]||s.cash<price)return toast('余额不足');
 money(s,-price,items[i]+' × '+wardQty);s.stock[i]+=wardQty;
 wardRefresh('已补货 · '+items[i]+' × '+wardQty)
}
function rejectFood827(){
 const message='吃不下了';
 if(!dlg.open){toast(message);return false}
 $('foodToast827')?.remove();
 const hint=document.createElement('div');
 hint.id='foodToast827';hint.setAttribute('role','status');
 dlg.append(hint);hint.textContent=message;
 setTimeout(()=>hint.remove(),2200);
 return false
}
function wardUse(i){
 if(!s.stock[i])return;
 if(i===3){
  if(s.wardMask===s.date)return toast('今天已用过面膜');
  s.wardMask=s.date;s.stock[i]--;fx(s,{looks:.32,mood:2,stress:-3})
 }else if(i===0){
  if(s.wardWater===s.date)return toast('今天已补过水');
  s.wardWater=s.date;s.stock[i]--;fx(s,{stress:-2})
 }else{
  if(isFull(s))return rejectFood827();
  const n=snack(s,items[i]);if(!n)return;
  (s.wardSnacks||(s.wardSnacks=[])).push(n);manualFood827(s)
 }
 wardRefresh('已使用 · '+items[i]+'，余 '+s.stock[i]+' 份')
}
function wardChangeView(i){
 wardView=i;
 const stage=$('closetStage');stage.dataset.view=i;
 stage.parentElement.querySelectorAll('.wcViews button').forEach((b,k)=>b.setAttribute('aria-pressed',i===k));
 wardrobeMirror.sync()
}
function wardPose(){
 wardPaused=!wardPaused;
 $('closetStage').dataset.paused=Number(wardPaused);
 const b=$('wcPose');
 b.setAttribute('aria-label',wardPaused?'播放动态':'暂停动态');
 b.title=b.getAttribute('aria-label');
 b.innerHTML=icon(wardPaused?'play':'pause',18);
 wardrobeMirror.sync()
}
Object.assign(paths,{
 pause:'M8 5v14M16 5v14',expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
 collapse:'M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5',
 hanger:'M10 6a2 2 0 1 1 3 1.73Q12 8 12 10L2 17v1h20v-1L12 10',
 scale:'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3M6 8q6-5 12 0l-3 4q-3-2-6 0L6 8M12 11l2-3'
});


Object.assign(paths,{
 wcShow:'M2 12q4-7 10-7t10 7q-4 7-10 7T2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 wcHide:'M3 3l18 18M2 12Q4 8 7 7m3-2q8-1 12 7l-3 4m-3 2Q7 21 2 12m7-2q-2 6 5 5',
 wcFocus:'M8 3H5q-2 0-2 2v3m13-5h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M14 9a2 2 0 1 0-4 0 2 2 0 1 0 4 0M8 17a4 4 0 0 1 8 0',
 wcBack:'M20 12H4m7 7-7-7 7-7',
 wcDress:'M8 2.5 6 4l2.5 6.2L3.8 20q8.2 3 16.4 0l-4.7-9.8L18 4l-2-1.5c-.8 4.7-7.2 4.7-8 0ZM8.5 10.2h7',
 wcCoat:'M9 3 5 5 2 16l3.6 1.1L7 12l-1.4 9h12L17 12l1.4 5.1L22 16 19 5l-4-2H9Zm0 0 3 7 3-7m-3 7v11M7 12h10',
 wcTee:'M8.5 3.5a3.5 3.5 0 0 0 7 0L19 5l3.5 5-4.1 2.4L17.5 11v9.5h-11V11l-.9 1.4L1.5 10 5 5l3.5-1.5Z',
 wcSkirt:'M6.5 4h11v3L22 19q-10 3-20 0L6.5 7Zm0 3h11M10 10 8.5 20m5.5-10 1.5 10',
 wcShoe:'M3.5 7q3.5 3.6 7 0l4.6 4.6c2.1 1.8 6.9.7 6.9 4.6V19H2v-6q0-3 1.5-6ZM2 16h20m-9.6-7-1.7 1.7m4.3.8-1.6 1.6',
 wcShop:'M4 8h16l1 13H3L4 8ZM8 10V6a4 4 0 1 1 8 0v4'
});
function wardRows(){
 const rows=wardTab?wardrobeIDs.map(i=>({a:wardProduct(i),k:i})):
  s.closet.map((a,k)=>({a,k})).sort((x,y)=>Number(s.worn.includes(y.k))-Number(s.worn.includes(x.k))||Number(starterOutfits.includes(y.a.i))-Number(starterOutfits.includes(x.a.i))||y.k-x.k);
 return rows.filter(({a})=>cat(a.i)===wardCats[wardType])
}
// Same garment in multiple sizes gets one thumbnail. Keep the worn or
// best fitting copy, and make other copies available from the detail view.
function wardCards(d,rows){
 const unique=new Map();
 const rank=({a,k})=>s.worn.includes(k)?-1:fitInfo(s,a).ok?Math.abs(fitInfo(s,a).spare-4.5)||0:9999;
 for(const r of rows){
  const v=unique.get(r.a.i);
  if(!v||(!wardTab&&rank(r)<rank(v)))unique.set(r.a.i,r)
 }
 return [...unique.values()].map(({a,k})=>{
  const on=!wardTab&&s.worn.includes(k),active=d.a?.i===a.i;
  return `<button type="button" class="fpThumb${on?' fpOn':''}" data-item="${a.i}" data-key="${k}" data-focus="item${a.i}" aria-pressed="${active}" aria-label="${clothes[a.i]}" onclick="wardPick(+this.dataset.key)">${garmentIcon(a.i)}<i class="fpTick" aria-hidden="true">${icon('check',11)}</i></button>`
 }).join('')
}
function wardDrawer(d){
 const rows=wardRows(),label=(wardTab?'选购':'我的')+wardCats[wardType];
 if(!rows.length)return '';
 const n=new Set(rows.map(r=>r.a.i)).size;
 return `<div class="fpRack" style="--slot:${wardRailOrder.indexOf(wardType)};--count:${n}" role="region" aria-label="${label}">
 <div role="group" id="wcCards" aria-label="${label}" class="fpScroll">${wardCards(d,rows)}</div></div>`
}
function wardScalePanel(d){
 return `<div class="fpGauge" role="group" aria-label="体型预览">
 <button id="wcMeasures" type="button" onclick="wardMeasurements()" aria-label="${wardBodyText(d.at)}"><span>预览</span>${icon('scale',16)}</button>
 <label class="wcSlider"><span>${Balance.body.maxKg}</span><input type="range" min="${Balance.body.minKg}" max="${Balance.body.maxKg}" step="0.1" aria-label="预览体重，千克" value="${d.at.weight}" oninput="wardTestWeight(this.value)"><span>${Balance.body.minKg}</span></label>
 <button type="button" aria-label="结束预览" onclick="wardScale()">${icon('x',16)}</button>
 </div>`
}
function wardMeasurements(){
 if(wardKg===null)return;
 modal('体型预览',`<div class="fpDetails"><div class="fpMoney">${wardKg.toFixed(1)} kg</div><div>${wardBodyText({weight:wardKg})}</div>
 <p>实际 ${s.weight.toFixed(1)} kg · 预览不写入存档</p><button type="button" class="btn main" onclick="closeModal();wardScale()">结束预览</button></div>`)
}

function wardViewSelect(){
 return `<div class="wcViews" id="wcLens" hidden role="group" aria-label="取景范围">${['全身','半身','近景'].map((t,i)=>`<button aria-pressed="${wardView===i}" onclick="wardChangeView(${i});$('wcLens').hidden=true">${t}</button>`).join('')}</div>`
}
function wardrobePage(){
 if(wardSource!==s){wardSource=s;wardLeave();wardQty=1}
 const d=wardSelection(),{testing,ids}=d,kg=d.at.weight;
 const pause=wardPaused?'播放动态':'暂停动态',title=esc(heroNick(s))+'的衣柜';
 const clean=wardWide?'显示界面':'隐藏界面';
 const shop=wardTab?'返回衣柜':'选购新衣';
 return `<section class="wcRoom wcFloating${wardWide?' wcClean':''}" id="wcRoom" aria-label="水彩衣柜">
 <div class="wcScene" id="wcFloatScene"><div class="wcEmptySpace" onclick="wardDismiss()"></div>
  <div id="closetStage" data-gown="${+ids.includes(36)}" data-scrub="${+testing}" data-body-type="${type979(s)}" data-stance="${fittingPose82(ids)}" data-name="${esc(heroName(s))}" data-ids="${ids.join(',')}" data-kg="${kg}" data-view="${wardView}" data-paused="${+wardPaused}">
   <div class="wcFigure"><div class="wcShadow"></div></div>
   <button class="wcLoader" type="button">正在载入立绘…</button>
  </div>
  ${samples83(ids)}
  <div class="wcRail" role="group" aria-label="服装分类">
   ${wardRailOrder.map(c=>`<button class="wcCategory" aria-controls="wcTray" data-focus="cat${c}" aria-label="${wardCats[c]}" aria-expanded="${c===wardType}" onclick="wardCategory(${c})">${icon(wardRailIcons[c],22)}<span>${wardCats[c]}</span></button>`).join('')}
  </div>
  <div id="wcTray">${wardType?wardDrawer(d):''}</div>
  <div id="wcStatus" aria-live="polite" aria-atomic="true">${wardStatus(d)}</div>
  <div id="wcGauge">${testing?wardScalePanel(d):''}</div>
  <div class="wcTools">
   ${posePicker81()}
   <div class="wcControls">
    <button class="wcGlass" aria-label="取景范围" title="取景范围" onclick="$('wcLens').hidden=!$('wcLens').hidden" aria-controls="wcLens">${icon('wcFocus',21)}</button>
    ${wardViewSelect()}
    <button class="wcGlass" id="wcPose" title="${pause}" aria-label="${pause}" onclick="wardPose()">${icon(wardPaused?'play':'pause',18)}</button>
    <button class="wcGlass" id="wcEye" title="${clean}" aria-label="${clean}" onclick="wardFocus()">${icon(wardWide?'wcShow':'wcHide',20)}</button>
   </div>
   <button class="wcWeight wcGlass" data-focus="scale" aria-pressed="${testing}" aria-label="${testing?'收起体型预览':'体型预览'}" onclick="wardScale()">${icon('scale',19)}<span><strong id="wcKg">${kg.toFixed(1)}</strong> kg</span></button>
  </div>
 </div>

 ${inMemory?'<button class="wcStorage" onclick="lobbyMenu821()">临时进度 · 设置</button>':''}
 </section>`
}

let bagFilter=0,bagState;
function itemArt812(i){
 const ink='#745775',white='#fffdf8',gold='#ffd77c',pink='#f698a3',berry='#dc6278',tea='#b96e56',cocoa='#764746',cream='#fff0ca',mint='#78c6ad';
 const path=(d,c='none',b=ink)=>'<path d="'+d+'" fill="'+c+'" stroke="'+b+'"/>',
 spot=(x,y,r,c,b='none')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" stroke="'+b+'"/>',
 box=(x,y,w,h,r,c,b=ink)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'" stroke="'+b+'"/>',
 tilt=(deg,p)=>'<g transform="rotate('+deg+' 32 32)">'+p+'</g>',
 sparkle=(x,y,c)=>'<g transform="translate('+x+' '+y+')">'+path('M0-5Q.7-.8 4 0Q.8.5 0 5Q-.7.5-4 0Q-.8-.8 0-5',c,'none')+'</g>',
 berryTop=path('M26 21C25 14 29 9 35 10Q42 11 40 20Q36 26 26 21',berry)+path('M27 12L30 8L34 10L37 6L38 10L42 11L36 14L33 12Z',mint)+spot(30,17,1,cream)+spot(35,19,1,cream)+spot(37,16,.9,cream);
 const draw=[
 ()=>tilt(13,box(26,7,12,8,2,'#70abe8')+path('M29 9V12M32 9V12M35 9V12','none','#b9e3ff')+
 path('M26 15H38V18Q45 22 45 27L44 31V43Q47 48 44 54Q41 58 32 56Q24 58 20 54Q17 50 20 43V31L19 27Q19 22 26 18Z','#e5f7ff')+
 path('M21 27H43L42 46Q46 55 34 54Q20 56 21 48Z','#9ad7f4','none')+
 path('M19 29Q30 33 45 29V43Q32 47 19 43Z','#6da9e9')+path('M20 40L28 34L33 38L37 33L44 40Q31 45 20 40',white,'none')+path('M24 26L27 22M24 48V50','none',white)+spot(39,49,2,'#cff5ff')),
 ()=>tilt(18,box(17,9,30,44,2,cocoa)+[18,32].map(x=>[10,22].map(y=>box(x,y,13,11,1,tea,cocoa)+path('M'+(x+3)+' '+(y+7)+'v-4h7','none','#f9bc8d')).join('')).join('')+
 path('M14 26L27 31L37 26L50 31L46 50H18Z','#e8e4f5')+path('M15 30L24 33L33 30L40 35L49 32V56L44 54L40 56L35 54L30 56L25 54L20 56L15 54Z',pink)+path('M17 50H47M19 36V46','none','#ffe4d8')+
 path('M32 46Q19 37 28 36Q31 36 32 39Q34 34 38 37Q42 40 32 46Z',cream,berry)),
 ()=>tilt(-10,path('M13 8L21 10L29 8L37 10L45 8L51 10Q46 28 51 54L44 53L36 55L28 53L20 55L13 53Q17 31 13 8Z','#f58763')+
 path('M15 14H49M15 49H49','none',tea)+path('M19 18Q22 28 19 44','none','#ffd28e')+
 spot(32,30,12,cream,'#ffc470')+path('M23 32Q27 18 41 27Q42 39 28 38Z',gold,tea)+path('M26 33L32 26M31 35L37 28','none','#e99c43')+
 path('M37 48Q43 40 54 41L57 47Q51 54 40 53Z',gold,tea)+path('M37 48Q48 50 54 41Q41 41 37 48',cream,tea)),
 ()=>tilt(10,box(12,9,40,46,3,'#c6e9d8')+path('M14 14H50M14 50H50','none','#7aab9d')+
 path('M18 31Q16 18 32 18Q48 18 46 32L44 39L41 38L42 42Q32 52 22 42L23 38L20 39Z',white)+
 path('M23 29Q26 25 29 29Q26 33 23 29M35 29Q38 25 41 29Q38 33 35 29M28 39Q32 36 36 39Q32 42 28 39Z','#b8dade')+path('M32 31L31 35H34')+sparkle(46,21,'#f1ae39')+sparkle(18,40,'#e893a8')),
 ()=>spot(25,29,18,'#d7955b',tea)+spot(24,26,18,'#ffdb95',tea)+
 path('M12 29Q10 14 26 12','none',cream)+spot(17,25,2.8,cocoa)+spot(23,18,2.1,cocoa)+spot(32,22,3,cocoa)+spot(21,35,2.6,cocoa)+
 spot(39,40,17,'#cd8855',tea)+spot(39,37,17,'#f8c675',tea)+path('M26 37Q26 26 37 24','none',cream)+
 [[33,32,2.7],[44,28,2],[47,41,3],[34,45,2.2],[40,37,2.1],[28,40,1],[50,34,1]].map(([x,y,r])=>spot(x,y,r,cocoa)).join(''),
 ()=>tilt(13,path('M18 18L20 12H44L46 18V49L43 54H21L18 49Z','#ee6b70')+
 path('M19 36Q27 39 35 31L45 26V33Q38 34 33 40Q26 45 19 43',cream,'none')+
 box(19,9,26,5,2,'#e8e8fb')+box(20,51,24,4,2,'#e8e8fb')+path('M22 19V32M22 46V48','none','#ffc2b7')+spot(29,26,2,white)+spot(34,21,1.2,white)+sparkle(40,43,gold)),
 ()=>tilt(-8,box(34,5,5,20,1,'#e989a9')+path('M15 21Q16 12 32 12Q48 12 49 21Z',cream)+
 path('M15 23H49L44 54Q32 59 20 54Z','#f8c786')+path('M17 26H47L46 33Q40 31 34 34Q26 36 18 32Z','#ffe7be','none')+
 box(13,20,38,5,2,white)+[24,31,39].map(x=>spot(x,51,3,cocoa)).join('')+spot(28,44,3,cocoa)+spot(36,43,3,cocoa)+spot(41,37,2.4,cocoa)+path('M21 28L23 41','none',cream)),
 ()=>path('M8 36Q7 29 33 28Q56 29 57 38Q56 51 32 54Q7 53 8 36Z','#e2dcf7')+
 path('M10 32L28 19L53 23V45L10 49Z',gold)+path('M11 38L53 34V39L11 44Z',pink,tea)+
 path('M10 29L29 17Q41 16 53 23V31Q49 39 45 31L35 32Q30 43 26 33L10 35Z',white)+path('M12 29L51 24','none','#ecd5c5')+berryTop,
 ()=>path('M19 31L31 57Q32 59 34 57L46 31Z',gold,tea)+path('M24 38L35 50M29 36L38 45M39 37L29 48M33 36L26 43','none','#ce8247')+
 path('M14 32Q13 19 25 16Q38 16 41 31Q50 37 43 39Q38 40 36 37Q32 43 26 37Q20 41 18 36Q10 37 14 32Z',cream)+
 path('M24 28Q23 13 37 11Q52 10 51 28Q56 33 49 35Q45 38 43 33Q40 41 35 34Q29 36 29 32Q21 33 24 28Z',pink)+path('M31 17L34 16M39 21L42 23M28 25L31 26','none',white)+spot(40,10,5,berry,ink)+spot(39,8,1.5,cream),
 ()=>path('M11 22H53L46 54Q33 58 18 54Z',white)+path('M12 28H52L48 46Q32 50 16 46Z','#f88068')+
 path('M24 16Q19 12 24 8M31 16Q26 11 31 6','none','#a7a1ba')+path('M39 22L49 7M43 23L56 10','none',tea)+box(9,19,46,6,3,gold)+
 path('M21 34Q31 36 43 34Q42 44 32 44Q23 44 21 34Z',cream,tea)+path('M28 33Q24 29 32 30Q36 28 38 33','none',gold),
 ()=>path('M12 33Q8 22 23 25Q24 12 34 21Q41 11 46 25Q56 22 53 34Z',gold,tea)+
 path('M22 33Q20 21 14 17Q2 27 17 34Z','#cb8656',tea)+path('M38 32Q34 17 45 12Q53 26 38 32Z','#d89954',tea)+
 spot(31,30,7,'#f5c687',tea)+spot(44,32,5,cream,tea)+spot(20,28,4,mint,'#638f7f')+path('M8 31Q32 35 56 31Q53 51 39 53H25Q10 50 8 31Z','#a8d2eb')+path('M13 38Q33 44 51 38M19 46Q34 51 45 46','none',white),
 ()=>path('M29 22Q27 13 23 8','none',tea)+path('M29 17Q32 4 47 9Q42 20 29 17Z',mint,'#458474')+
 path('M28 20C5 8 1 42 19 53Q24 56 29 53Q44 61 49 34Q50 9 28 20Z','#ef7880')+path('M14 33Q13 26 19 24','none','#ffd5be')+
 path('M32 51Q33 36 54 32Q64 55 39 56Z',mint,'#458474')+path('M34 50Q39 39 53 35Q58 54 39 53Z',cream,'none')+spot(43,45,2,tea)+spot(49,43,1.5,tea)
 ];
 return '<svg aria-hidden="true" width="56" height="56" viewBox="0 0 64 64" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="56" rx="21" ry="3.4" fill="#68497b" opacity=".13"/>'+draw[i]()+sparkle(9,14,'#f6be54')+sparkle(55,20,'#ad99e1')+'</svg>'
}

function bagPage(){
 if(bagState!==s){bagState=s;bagFilter=0;wardQty=1}
 const count=total(s.stock),qty=[1,5,10];
 const filters=['全部','持有','食品','饮品','日用'];
 const category=i=>i===3?4:[0,5,6].includes(i)?3:2;
 const list=items.map((v,i)=>i).filter(i=>!bagFilter||bagFilter===1&&s.stock[i]>0||category(i)===bagFilter);
 return `<section class="pouch812">
 <div class="panel pack812">
  <div class="line carry812"><b>${icon('backpack',18)}${count} 件</b>

   <strong>${icon('wallet',16)}${yuan(s.cash)}</strong></div>
  <div class="tabs812" role="group" aria-label="筛选物品">${filters.map((x,i)=>`<button aria-pressed="${bagFilter===i}" onclick="bagFilter=${i};wardRefresh()">${x}</button>`).join('')}</div>
  <div class="restock812" role="group" aria-label="每次补货数量"><span>每次补货</span>${qty.map(n=>`<button aria-pressed="${wardQty===n}" onclick="wardQty=${n};wardRefresh()">${n} 份</button>`).join('')}</div>
 </div>
 <div class="bagGrid rack812">${list.map(i=>{
 const used=i===3?s.wardMask===s.date:i===0?s.wardWater===s.date:false,price=prices[i]*wardQty;
 const verb=!s.stock[i]?'已用完':used?'今日已用':'使用';
 return `<article class="panel stock812 cat${category(i)}">
  <div class="art812">${itemArt812(i)}<b aria-label="库存 ${s.stock[i]} 份">×${s.stock[i]}</b></div>
  <div class="row"><h2>${items[i]}</h2><small>${yuan(prices[i])} / 份</small></div>
  <div class="desc812">${pantry80[i]?`${symArrow901('full',1)} · ${snackCalories(items[i])} 千卡<span>${portion80(items[i])}</span>`:(i===0?'缓解压力':'改善心情')+' · 每天一次'}</div>
  <div class="pick812"><button ${!s.stock[i]||used?'disabled':''} aria-label="${items[i]} · ${verb}${verb==='使用'?' 1 份':''}" onclick="wardUse(${i})">${verb}</button>
  <button ${s.cash<price?'disabled':''} aria-label="补 ${wardQty} 份${items[i]} · ${yuan(price)}" onclick="wardBuy(${i})">补 ${yuan(price)}</button></div>
 </article>`
 }).join('')||'<div class="panel empty812">背包空了。点「全部」选购补给。</div>'}</div></section>`
}
;

function bizBuy(i){
 const k=Object.keys(projects)[i];
 if(!k||s.equipment[k])return;
 const [label,price]=projects[k];
 if(s.cash<price){toast('余额不足，先攒一点吧');return}
 money(s,-price,'添置 · '+label);s.equipment[k]=true;
 draw();toast(label+'已启用'+(k==='studio'?'，从下月起计租':''));
}
function bizCash(value){
 return value<0?'−'+yuan(-value):yuan(value)
}
function bizProgress(name,n,target,unit){
 const ratio=Math.min(100,Math.round(n*100/target));
 return `<div><div class="row"><span>${name}</span><small style="font-variant-numeric:tabular-nums">${n} / ${target} ${unit}</small></div>
 <div style="background:#edebf6;border-radius:9px;height:6px;margin-top:7px" role="progressbar" aria-label="${name}" aria-valuenow="${ratio}" aria-valuemin="0" aria-valuemax="100"><div style="background:${ratio===100?'#388b76':'#7057ce'};height:100%;border-radius:9px;width:${ratio}%"></div></div></div>`
}
function bizStats(a){
 return `<div style="display:grid;gap:7px;grid-template-columns:repeat(3,minmax(0,1fr));text-align:center;border-radius:14px;background:#f5f6fb;padding:14px 4px">${a.map(([k,v])=>`<div><small class="muted">${k}</small><div style="font-weight:650;overflow-wrap:anywhere;font-size:clamp(14px,1.8vw,18px);font-variant-numeric:tabular-nums;margin-top:4px">${v}</div></div>`).join('')}</div>`
}
function bizComments(){
 const f=s.flags,m=s.month;
 if(!f.channel||(!s.fans&&!m.posts&&!m.lives))return '<small class="muted">暂时还没有观众留言。</small>';
 const recent=[];
 if(f.tangShow)recent.push(['盐粒','可可单独讲故事的时候，连停顿都很像她爸爸。']);
 if(m.lives)recent.push(s.equipment.mic?['夜宵同学','这次听清了！上回你一转头我就得开字幕。']:['阿葵','刚才弹幕刷太快了，能把做法留在置顶吗？']);
 if(f.brokenWonton)recent.push(['芝麻汤圆','馄饨那段我妈看了三遍，非说我们家包的也这样。']);
 if(f.brand||m.models)recent.push(['野梨','可以讲讲拍摄时穿的那条裙子吗？想看看坐下来的长度。']);
 if(f.lastPlate||s.id==='june')recent.push(['夜班的猫','今天又来看打烊那期。那盘炒饭真像我爸给我留的宵夜。']);
 if(s.equipment.cameraKit)recent.push(['麦子同学','连锅沿冒的热气都拍得清清楚楚，饿了。']);
 if(m.posts>=8)recent.push(['一碗雪','短视频刷得太快，还是喜欢你们坐下来慢慢聊的那几期。']);
 if(s.weight>54&&s.fans>=2000)recent.push(['柠檬与茶','从开学追到现在，'+heroNick(s)+'脸颊圆了点，笑起来还是一眼能认出。']);
 const more=[['豆芽','你们探店的地址能放在第一行吗？每次都要暂停找。'],['南门以南','来看看东门的早餐车吧，七点半前才有豆腐脑。'],['丸子同学','最喜欢可可在画面外忍不住笑的声音。'],['小钟','求一期一个人吃饭的小店，我每次都会点多。'],['一页纸','这家我也去过，靠窗那个位置下午的光真的很好。']];
 let offset=(m.posts+m.lives+s.reports.length)%more.length;
 return [...recent.slice(0,2),...more.slice(offset),...more.slice(0,offset)].slice(0,s.fans<3?1:3).map(([who,msg])=>`<div style="display:flex;gap:10px;align-items:flex-start"><span aria-hidden="true" style="display:grid;place-items:center;border-radius:50%;height:31px;width:31px;flex:none;color:#7057ce;background:#f1edfb;font-size:13px">${who[0]}</span><div><small class="muted">${who}</small><div style="margin-top:3px;line-height:1.65">${msg}</div></div></div>`).join('');
}
function mealAid77(m){
 const n=Number(m.aidMeals77);
 return n>0?'<small class="muted">本月校园助餐 '+n+' 份 · 免费，未计入支出</small>':''
}
// A family conversation is independent of the single main-story slot.
// Month state resets with the ledger. The phone keeps the last few exchanges.
const dadGift825=300;
const dadNote825='爸爸转来的应急生活费';
function dadCan825(x){
 return x.cash<=0&&x.month.dad825!=='paid'&&!x.month.ledger.some(row=>row[1]>0&&row[2]===dadNote825)
}
function dadDue825(x){return x.cash<=0&&!x.month.dad825&&dadCan825(x)}
function dadMessages825(x){
 const a=x.mobile?.dadThread825;
 return Array.isArray(a)?a.slice(-36).filter(m=>Array.isArray(m)&&/^\d{4}-\d\d-\d\d$/.test(m[0])&&['me','dad','transfer'].includes(m[1])&&typeof m[2]==='string'):[]
}
function dadAppend825(x,...lines){
 x.mobile.dadThread825=[...dadMessages825(x),...lines.map(([who,text])=>[x.date,who,text])].slice(-36)
}
function dadBegin825(x){
 if(!dadDue825(x))return;
 const recent=dadMessages825(x).at(-1);
 x.month.dad825='opened';
 const pair=!recent?['爸，在忙吗？','刚把阳台上那几盆花浇完。怎么啦？']:
 +x.date.slice(5,7)%2?['爸，你这会儿方便吗？','方便。正拿着手机想给你发消息呢。']:
 ['爸，有空吗？','有啊。你等会儿，我把电视声音关小点。'];
 dadAppend825(x,['me',pair[0]],['dad',pair[1]])
}
function dadReply825(x,take){
 if(!dadCan825(x)||!['opened','later'].includes(x.month.dad825))return false;
 const later=x.month.dad825==='later';
 if(!take){
  if(later)return false;
  x.month.dad825='later';
  dadAppend825(x,['me','没事，就是有点想家了。'],['dad','那就多给家里打电话。爸看见你名字亮起来就高兴。']);
  return true
 }
 const again=dadMessages825(x).some(m=>m[1]==='transfer');
 x.month.dad825='paid';
 money(x,dadGift825,dadNote825);
 dadAppend825(x,
  ['me',(later?'爸，其实还有件事想跟你说。':'爸，')+'这个月生活费用完了，能再给我转 '+dadGift825+' 块吗？'],
  ['dad',again?'好，爸给你转。周末有空咱俩一起算算，看看钱都花在哪儿了。':'行。你是不是还在那头琢磨怎么跟我开口呢？'],
  ['transfer',yuan(dadGift825)+'.00'],
  ['dad',again?'别为了省钱不吃早饭啊。':'下回别等花光了才说。吃饭的钱别省，听见没？'],
  ['me',again?'好，周末我打给你。':'听见啦。谢谢爸。']);
 return true
}
function dadAvatar825(){
 return '<span class="phFace dadAvatar825" aria-hidden="true"><svg viewBox="0 0 48 48"><rect width="48" height="48" fill="#f6d5a1"/><circle cx="29" cy="17" r="8" fill="#fff6d4"/><path d="M0 23l10-7 14 8 13-5 11 4v25H0Z" fill="#879b8f"/><path d="M0 22l14 7 19-3 15-8v30H0Z" fill="#486d69"/><path d="M0 28h48v20H0Z" fill="#a0bfbc"/><path d="M20 30h14m-17 4h11m-4 4h14" stroke="#fff3cb" stroke-width="1.4"/><path d="M0 33l21 7 27 4v4H0Z" fill="#285455"/></svg></span>'
}
function dadChats825(){
 const entries=phList();
 const last=dadMessages825(s).at(-1);
 const html=entries.map(phRow);
 if(last){
  const index=entries.findIndex(o=>!o.n&&(!o.last||o.last.date<=last[0]));
  html.splice(index<0?html.length:index,0,`<button class="phRow dadRow825" onclick="dadScene825()"><span class="wxAvatar">${dadAvatar825()}</span>
   <span class="phWho"><b>爸爸</b><span>${last[1]==='me'?'我 · ':''}${esc(last[2])}</span></span><span class="phMeta"><small>${last[0]===s.date?'今天':esc(md(last[0]))}</small></span></button>`)
 }
 return html.join('')
}
function dadLink825(){
 if(!dadCan825(s))return '';
 return `<button class="btn dadOpen825" onclick="dadScene825()">${icon('bubble',18)}联系爸爸 · 生活费${icon('right',15)}</button>`
}
function dadBubble825([date,who,line],i,rows){
 const mine=who==='me',transfer=who==='transfer';
 const label=!i||date!==rows[i-1][0]?`<small class="dadDate825">${esc(md(date))} · ${esc(week(date))}</small>`:'';
 const body=transfer?`<div class="dadPay825">${icon('wallet',25)}<div><b>${esc(line)}</b><span>已收款</span></div><small>微信转账</small></div>`:`<div>${esc(line)}</div>`;
 return label+`<div class="phMsg${mine?' mine':''}">${mine?phFace('me'):dadAvatar825()}<div>${body}</div></div>`
}
function dadScene825(resume=false,answered=false){
 if(onTitle||vnSample||preview75||clearing802)return;
 const owner=s,month=s.month;
 if(dadDue825(s)){
  dadBegin825(s);
  inMemory=!put('auto',s)
 }
 const can=!answered&&dadCan825(s),later=month.dad825==='later',paid=month.dad825==='paid';
 const all=dadMessages825(s);
 const rows=answered||can?all.slice(-(answered&&paid?5:2)):all;
 const thought=can?(later?'上次没说出口的那句话，还留在我的输入框里。':'我把「生活费花完了」打了又删，最后只发了句问候。'):'';
 const label=resume?(s.journey?.until>s.date?'继续快进':'继续今天'):'知道了';
 const foot=can?`<button class="dadAsk825">向爸爸要 ${dadGift825} 元生活费 ${icon('send',16)}</button>
 <button class="dadLater825">${later?'暂时不发':'先不提钱，跟爸爸聊两句'}</button>`:`<button class="dadDone825">${label}${icon('right',16)}</button>`;
 const hint=can?'每月可求助一次，下月生活费照常寄来':answered&&!paid?'需要时还可以从微信或钱包联系爸爸':'';
 modal('微信 · 爸爸',`<section class="ip-thread dadScene825 ${answered?'dadResult825':''}" id="dadScene825">
 <div class="dadHead825">${icon('wallet',17)}钱包余额 <b>${jrMoney(s.cash)}</b>${paid?'<span>本月已收款</span>':''}</div>
 <div class="dadChat825" tabindex="0" aria-label="和爸爸的聊天记录" aria-live="polite">${thought?'<p>'+thought+'</p>':''}${rows.map(dadBubble825).join('')}</div>
 <div class="dadFoot825">${hint?'<small>'+hint+'</small>':''}${foot}</div></section>`);
 const scene=$('dadScene825'),chat=scene.querySelector('.dadChat825');
 const current=()=>dlg.open&&scene.isConnected&&owner===s&&s.month===month&&!onTitle;
 chat.focus({preventScroll:true});
 if(!can){
  chat.scrollTop=chat.scrollHeight;
  const card=answered&&paid&&chat.querySelector('.dadPay825');
  if(card&&card.getBoundingClientRect().top<chat.getBoundingClientRect().top)
   chat.scrollTop+=card.getBoundingClientRect().top-chat.getBoundingClientRect().top-4
 }
 function done(){if(!current())return;closeModal();if(resume)goDay()}
 if(!can){scene.querySelector('.dadDone825').onclick=done;return}
 function answer(take){
  if(!current())return;
  if(!take&&later)return done();
  if(!dadReply825(s,take))return closeModal();
  draw();dadScene825(resume,true)
 }
 scene.querySelector('.dadAsk825').onclick=()=>answer(true);
 scene.querySelector('.dadLater825').onclick=()=>answer(false)
}
// Let the current interaction finish first. A purchase, a restored save and
// dismissing a result sheet all use the same guarded prompt.
function dadPrompt825(){
 if(onTitle||vnSample||preview75||clearing802||cityView||!dadDue825(s))return;
 const owner=s;
 requestAnimationFrame(()=>{
  if(owner===s&&!onTitle&&!dlg.open&&dadDue825(s))dadScene825()
 })
}

function allowance80(){return 1450}
function fatherAllowance813(x){money(x,allowance80(),'父亲寄来的生活费')}
function monthlyCosts80(x){
 const f=x.flags, m=x.month;
 return (f.newHome&&x.date>='2027-04-01'?1800:f.together&&x.date>='2026-11-01'?950:0)+(m.studio?900:0)+(f.outsource&&x.date>='2027-06-01'?m.posts*95:0)
}
function budget80(x){
 const rates=[7,15,15],start=Math.min(3,x.flow?.log?.meals?.length||0);
 const meals=(utc(last(x.date))-utc(x.date))/DAY*37+total(rates.slice(start)),bills=monthlyCosts80(x);
 const room=x.cash-bills-meals;
 return '<details class="budget80"><summary>本月'+(room>=0?'预计可用 ':'预计还差 ')+yuan(Math.abs(room))+'</summary><div class="stack"><div class="row"><span>余下三餐预留</span><b>'+yuan(meals)+'</b></div><div class="row"><span>月底租金及外包</span><b>'+yuan(bills)+'</b></div><small>按早餐 ¥7、午晚餐各 ¥15 预估。未计未来收入和额外消费，不会提前扣款。下月 1 日父亲会寄来生活费 '+yuan(allowance80())+'。</small></div></details>'
}
function businessPage(){
 const f=s.flags,m=s.month,j=jobs(s),L=m.ledger;
 const income=total(L.map(x=>Math.max(x[1],0))),expense=total(L.map(x=>Math.max(-x[1],0)));
 const posts=j.posts?Math.min(1,m.posts/j.posts):0;
 const rate=j.lives?(posts+Math.min(1,m.lives/j.lives))/2:posts;
 const creator=j.paid?Math.round(j.base*rate):canEarn813(s)?Math.min(13000,Math.round(payablePosts813(s)*(25+Math.sqrt(s.fans)*.47))):0;
 const model=1500*Math.min(m.models,j.models),rent=(f.newHome&&s.date>='2027-04-01'?1800:f.together&&s.date>='2026-11-01'?950:0)+(m.studio?900:0);
 const outsource=f.outsource&&s.date>='2027-06-01'?m.posts*95:0;
 const pipeline=jobHunt813(s)&&(f.channel||j.models||f.modelJob);
 const status=!jobHunt813(s)?'个人创作':j.paid?'合约进行中':f.channel?'独立创作':'筹备中';
 const split=j.lives&&f.fair?35:40;
 return `<div class="stack">
 <div class="duo">
 <section class="panel stack">
 <div class="row"><h2>${f.channel?'可可与晴天':'个人作品集'}</h2><span class="pill">${status}</span></div>
 ${f.channel?bizStats([['粉丝',fan(s.fans)],['累计获赞',fan(s.likes)],['本月新增',fan(s.fans-m.start.fans)]])+'<small class="muted">本月播放 '+fan(m.views)+' 次　·　直播成交 '+num(m.orders)+' 单</small>':bizStats([['作品',num(s.products)],['摄影','Lv.'+Math.floor(s.photo)],['剪辑','Lv.'+Math.floor(s.edit)]])+'<small class="muted">拍摄美食视频或练习剪辑，积累作品。和可可一起创办账号后，就能在这里查看观众反馈。</small>'}
 ${!jobHunt813(s)?'<small class="muted">现在可以积累作品，暂不接单或结算分成。</small>':`<h3>本月交付</h3>
 ${j.posts?bizProgress('视频',m.posts,j.posts,'条'):f.channel?`<div class="row">自由更新<small>${m.posts} 条视频 · ${m.lives} 场直播</small></div>`:''}
 ${j.lives?bizProgress('带货直播',m.lives,j.lives,'场'):''}
 ${j.models?bizProgress('模特拍摄',m.models,j.models,'组'):`<small class="muted">独立试拍 ${m.models} 组 · 按次结清</small>`}
 ${pipeline?`<div class="row"><strong>按当前进度待结</strong><strong style="color:#7057ce">${yuan(creator+model)}</strong></div>`:''}
 ${j.paid?`<small class="muted">本月你的份额为 ${split}%，按交付比例结算，最高 ${yuan(j.base)}。${j.lives?'视频与直播各占一半。工作日傍晚可在「工作」中安排直播。':''}${j.models?'模特另计，每组 ¥1,500，每月最多 4 组。':''}</small>`:j.models?'<small class="muted">模特每组 ¥1,500，每月最多 4 组，额外试拍另结。</small>':''}
 ${s.date<'2027-06-01'&&f.renew?'<small class="muted">续约从 6 月起生效，届时可在工作日傍晚的「工作」里安排直播。</small>':''}
 ${s.streak===1&&j.paid?'<small style="color:#ad522c">上月交付不足。若本月完成度仍低于 65%，公司会暂停合作。</small>':''}`}
 </section>
 <section class="panel stack">
 <div class="row"><h2>${Number(s.date.slice(5,7))} 月账本</h2><span class="pill">已入账 ${L.length} 笔</span></div>
 ${bizStats([['当前余额',bizCash(s.cash)],['收入',yuan(income)],['支出',yuan(expense)]])}
 <div class="row"><small class="muted">月初余额 ${bizCash(m.start.cash)}</small><strong>净增减 ${bizCash(income-expense)}</strong></div>
 ${rent||outsource?`<small class="muted">月底待扣　${[rent?'租金 '+yuan(rent):'',outsource?'外包剪辑 '+yuan(outsource):''].filter(Boolean).join(' · ')}</small>`:''}
 ${dadLink825()}${budget80(s)}${mealAid77(m)}${springCard813(s)}
 <h3>最近收支</h3>
 ${!L.length?'<small class="muted">第一笔收支会记在这里。</small>':''}
 ${[...L].reverse().map(([date,amount,name],i)=>`${i===4?'<details><summary style="cursor:pointer;color:#7057ce">展开其余 '+(L.length-4)+' 笔</summary><div class="stack" style="margin-top:14px;max-height:240px;overflow:auto">':''}<div class="row"><span><small class="muted">${esc(date.slice(5).replace('-','/'))}</small>　${esc(name)}</span><strong style="flex:none;color:${amount>0?'#277860':'inherit'};font-variant-numeric:tabular-nums">${amount>0?'+':''}${bizCash(amount)}</strong></div>`).join('')}${L.length>4?'</div></details>':''}
 </section>
 </div>
 <div class="duo">
 <section class="panel stack"><h2>添置设备</h2>
 ${Object.entries(projects).map(([k,[label,cost,desc]],i)=>`<div class="row"><div style="flex:1"><strong>${label}</strong><div><small class="muted">${k==='studio'?'提高商单报价，次月起每月租金 ¥900':k==='mic'?'直播收音更清楚，订单量提高':desc}</small></div></div>${s.equipment[k]?'<span class="pill">已启用</span>':s.cash<cost?`<button class="btn" style="flex:none;opacity:.58" disabled>差 ${yuan(cost-s.cash)}</button>`:`<details style="flex:none;text-align:right"><summary class="btn" style="cursor:pointer;list-style:none">${yuan(cost)}</summary><button class="btn main" style="margin-top:6px" onclick="bizBuy(${i})">确认购买</button></details>`}</div>`).join('')}
 </section>
 <section class="panel stack"><h2>评论区</h2>${bizComments()}</section>
 </div></div>`;
}

;
const jrTabs=['每日','每周','月报','抉择','成就','学年','体检'];
let jrTab=0,jrPage=0;
function jrList(){return [s.logs,s.weeks,s.reports,s.decisions,s.ach][jrTab]||[]}
function jrChange(t,p=0){jrTab=t;jrPage=p;draw()}
function jrDiff(n,unit=''){return (n>0?'+':'')+num(n)+unit}
function jrMoney(n){return (n<0?'−':'')+yuan(Math.abs(n))}
function jrSummary(o){
 return `<div class="wrap"><span class="pill">余额 ${jrMoney(o.cash)}</span><span class="pill">体重 ${round(o.weight)} kg</span><span class="pill">粉丝 ${fan(o.fans)}</span></div>`
}
function jrDelta(a,b,settled=null){
 const diffs=changesSince(a,b);
 for(const key of training79){
  if(!Number.isFinite(a[key])||!Number.isFinite(b[key]))continue;
  const to=settled?.[key]?.from??b[key],delta=precise(to-a[key]);
  if(delta)diffs.push({key,label:statLabels[key]+(settled?.[key]?'（升级前）':''),delta})
 }
 let html=diffs.map(({key:k,label:v,delta:d})=>{
  if(vitals9.includes(k))return `<tr><td>${v}</td><td>${symMini901(k,a[k])}</td><td>${symMini901(k,b[k])}</td><td>${d>0?'↑':'↓'}</td></tr>`;
  let val=x=>k==='cash'?jrMoney(x):k==='fans'?num(x):precise(x);
  return `<tr><td>${v}</td><td>${val(a[k])}</td><td>${val(settled?.[k]?.from??b[k])}</td><td class="${d>0?'up':'down'}">${d>0?'+':''}${val(d)}</td></tr>`
 }).join('');
 return html?`<details><summary>属性与关系变化</summary><table class="data"><thead><tr><th>项目</th><th>之前</th><th>之后</th><th>变化</th></tr></thead><tbody>${html}</tbody></table></details>`:'';
}
function jrChoice(o,full=false){
 let e=byId(o.id,s)||(o.body?o:null);
 let why=o.auto?(o.matched?'按「'+(goals[o.axis||o.goal]||'当日倾向')+'」选择':'托管自由选择'):'亲自选择';
 return `<div class="stack" style="overflow-wrap:anywhere"><div class="row"><b>${esc(o.title)}</b><small>${esc(why)}</small></div>${e&&full?`<small>${esc(yd(o.date))} · ${Number.isInteger(o.slot)?esc(slots[o.slot])+' · ':''}${esc(e.where)}</small><p>${esc(heroLine(s,e.body))}</p>`:''}<div class="msg"><strong>${esc(o.pick)}</strong><div style="margin-top:6px">${esc(o.text)}</div></div></div>`
}
function jrMoments(start,end){
 let a=s.decisions.filter(x=>x.date>=start&&x.date<=end);
 return a.length?`<details><summary>这一段的选择 · ${a.length}</summary><div class="stack">${a.map(o=>`<div><small>${esc(md(o.date))}</small>${jrChoice(o)}</div>`).join('')}</div></details>`:'';
}
function dayTable812(log){
 return `<table class="data"><tbody>${runRows821(log).map(i=>`<tr><td style="white-space:nowrap">${runSlot821(log,i)}</td><td>${esc(log.actions[i])}${log.meals.map((m,j)=>(log.actions.length===3?j:log.mealAt?.[j]??j*2)===i?`<br><small>${['早','午','晚'][j]}餐 · ${esc(m)}</small>`:'').join('')}</td></tr>`).join('')}${log.snacks.length?`<tr><td>加餐</td><td>${esc(log.snacks.join('、'))}</td></tr>`:''}</tbody></table>`
}
function dayHTML(log,omitVisit=false){
 return `<div class="stack" style="overflow-wrap:anywhere">
 <div class="row"><b>${esc(yd(log.date))} · ${week(log.date)}</b><small>当日收支 ${jrDiff(log.delta,' 元')}</small></div>
 ${jrSummary(log.after)}${jrLearning(log.before,log.after)}
 ${omitVisit?'':visitSummary80(log.date,log.date)}${log.events.map(x=>jrChoice(x)).join('')}
 ${dayTable812(log)}
 ${cityTalkMemory(log)}${[log.night76,log.late76].filter(Boolean).map(nightMemory906).join('')}
 ${foodDay80(log)}${energyDay81(log)}
 ${jrSlotChanges(log)}
 ${log.noSport79?'<small>今天没有运动，月末结算时会计入。</small>':log.sportRest77?'<small>今天没有运动，日终运动属性减少 '+log.sportRest77+'。</small>':''}
 ${log.night?.stress?'<small>睡醒后　'+symArrow901('stress',log.night.stress)+'</small>':''}
 ${log.notes.map(pastNote78).filter(Boolean).map(x=>`<div>${esc(x)}</div>`).join('')}
 ${log.memo?`<div class="msg">随手记 · ${esc(log.memo)}</div>`:''}
 ${jrDelta({...log.before,cash:log.after.cash-log.delta},log.after)}</div>`
}
function weekHTML(w){
 const start=[shift(w.date,-6),s.id==='june'?'2027-06-01':'2026-09-01'].sort().pop();
 return `<div class="stack"><h3>${esc(yd(start))} 至 ${esc(md(w.date))}</h3>${jrSummary(w.finish)}${jrLearning(w.start,w.finish)}<div class="msg">${esc(w.msg)}</div>${jrMoments(start,w.date)}${jrDelta(w.start,w.finish)}</div>`
}
function jrTraits(r){
 const rows=slowKeys.map(k=>{
  const item=r.traits?.[k];
  if(!item||![item.from,item.to,item.delta].every(Number.isFinite))return '';
  const change=item.delta?deltaText({key:k,delta:item.delta}):'持平';
  return `<tr><td>${statLabels[k]}</td><td>${precise(item.from)}</td><td>${precise(item.to)}</td><td class="${item.delta?'trShift':'muted'}">${change}</td></tr>`
 }).join('');
 if(!rows)return '';
 return `<section class="trMonthly"><div class="row"><b>长期属性</b><small>${md(r.date)} 结算</small></div>
 <table class="data" aria-label="长期属性月度变化"><thead><tr><th>项目</th><th>结算前</th><th>结算后</th><th>变化</th></tr></thead>
 <tbody>${rows}</tbody></table></section>`
}
function jrPastMonths(from,end){
 // A fast-forward may cross several settlements. The final date has its own report.
 const items=s.reports.filter(r=>r.date>=from&&r.date<end&&r.traits);
 if(!items.length)return '';
 return `<details><summary>长期属性 · 此前 ${items.length} 个月的结算</summary><div class="stack">${items.map(jrTraits).join('')}</div></details>`
}
function monthHTML(r){
 const income=total(r.ledger.map(x=>Math.max(x[1],0))),spend=total(r.ledger.map(x=>Math.max(-x[1],0)));
 const lines=r.ledger.map(([d,n,name])=>`<tr><td>${esc(md(d))}</td><td>${esc(name)}</td><td class="${n>0?'up':'down'}">${jrMoney(n)}</td></tr>`).join('');
 return `<div class="stack" style="overflow-wrap:anywhere">
 <div class="row"><h3>${esc(r.date.slice(0,4))} 年 ${+r.date.slice(5,7)} 月 · ${+r.days} 天</h3><span class="pill">${esc(goalLabel(r.goal))}</span></div>
 <div class="msg">${esc(r.outcome)}</div>${jrSummary(r.finish)}
 ${jrTraits(r)}${jrLearning(r.start,r.finish)}
 <div class="wrap">${Object.entries(r.count).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<small>${esc(activityNames[k]||k)} ${+v} 次</small>`).join('')}</div>
 <div class="row"><b>出勤 ${+r.attend} 次</b><small>错过安排或点名 ${+r.missed} 次</small></div>
 <div>视频 ${+r.posts} 条　直播 ${+r.lives} 场　试拍 ${+r.models} 组<br><small>播放 ${fan(r.views)} 次 · 成交 ${num(r.orders)} 单 · 新增关注 ${jrDiff(r.finish.fans-r.start.fans)}</small></div>
 ${r.out.map(x=>`<div>${esc(x)}</div>`).join('')}
 <div class="row"><span>收入 ${yuan(income)}</span><span>支出 ${yuan(spend)}</span><strong>净额 ${jrMoney(income-spend)}</strong></div>
 ${lines?`<details><summary>月度明细 · ${r.ledger.length} 笔</summary><div style="max-height:280px;overflow:auto"><table class="data"><tbody>${lines}</tbody></table></div></details>`:''}
 <details><summary>身体记录与饮食</summary><div class="wrap">${r.body.map((v,i)=>`<span class="pill">${esc(bodyLabels[i].split(' ')[0])} ${round(v)} ${i?'cm':'kg'}</span>`).join('')}</div><p>饮食支出 ${yuan(r.meal)}${r.food80?'':' · 加餐 '+(+r.extra)+' 次'}</p>${mealAid77(r)}${foodMonth80(r)}${energyMonth81(r.energy81)}</details>
 ${jrMoments(r.date.slice(0,8)+'01',r.date)}${jrDelta(r.start,r.finish,r.traits)}</div>`
}
function annualHTML(){
 let a=s.annual;
 if(!a)return '<div class="msg">8 月 31 日过后，这里会留下'+heroNick(s)+'的大一结局。之后还可以继续自由生活。</div>';
 return `<div class="stack"><small>大一回忆 · 2027 年 8 月 31 日</small><h2>${esc(a.title)}</h2>${jrSummary(a.finish)}${a.story.map(x=>`<div>${esc(x)}</div>`).join('')}<div class="msg">这一页已经收好。自由生活里，你依旧可以决定每一天。</div></div>`
}
function jrOpen(i){
 let x=jrList()[i];if(!x)return;
 const html=[dayHTML,weekHTML,monthHTML,x=>jrChoice(x,true)][jrTab];
 modal(jrTabs[jrTab]+'回顾',html(x),true);
}
function journalPage(){
 const list=jrList(),pages=Math.max(1,Math.ceil(list.length/8));
 jrPage=clamp(jrPage,0,pages-1);
 let b=list.length-1-jrPage*8;
 const rows=[];
 for(let i=b;i>=Math.max(0,b-7);i--){
  let x=list[i],d=jrTab===4?x[0]:x.date;
  if(jrTab===4){rows.push(`<div class="agenda"><time>★</time><span><b>${esc(x[1])}</b><small>${esc(yd(d))} 达成</small></span></div>`);continue}
  let title=jrTab===0?(x.events[0]?.title||runRows821(x).map(i=>x.actions[i]).join(' · ')):jrTab===1?x.msg:jrTab===2?(goalLabel(x.goal))+' · '+x.days+' 天':x.title;
  let sub=jrTab===0?(x.memo||x.notes.map(pastNote78).find(Boolean)||''):jrTab===1?'体重 '+round(x.finish.weight)+' kg · 余额 '+jrMoney(x.finish.cash):jrTab===2?x.outcome:x.pick;
  rows.push(`<button class="agenda" onclick="jrOpen(${i})"><time>${esc(d.slice(0,4))}<br>${esc(jrTab===2?+d.slice(5,7)+' 月':d.slice(5).replace('-','/'))}</time><span style="overflow-wrap:anywhere;min-width:0"><b>${esc(title)}</b><small>${esc(sub)}</small></span><span aria-hidden="true" style="flex:none;color:var(--v);font-size:21px">›</span></button>`);
 }
 const nav=pages<2?'':`<div class="row"><button class="btn" ${jrPage?'':'disabled'} onclick="jrChange(${jrTab},${jrPage-1})">较新</button><small>${jrPage+1} / ${pages}</small><button class="btn" ${jrPage+1>=pages?'disabled':''} onclick="jrChange(${jrTab},${jrPage+1})">更早</button></div>`;
 return `<section class="panel stack"><div class="wrap journal80">${jrTabs.map((t,i)=>`<button class="btn ${jrTab===i?'main':''}" aria-pressed="${jrTab===i}" onclick="jrChange(${i})">${t}</button>`).join('')}</div>
 ${jrTab===6?archiveVisit80():jrTab===5?annualHTML():rows.length?`<div>${rows.join('')}</div>${nav}`:`<div class="msg">${['安排好今天的生活，结束一天后就会留下第一篇日记。','每个周日结束后，会留下这一周的变化。','月末结算后，可以查看长期属性、收支、作品与身体记录。','做出第一次剧情选择后，就能在这里重温。','旅途刚开始，第一枚成就等你来收集。'][jrTab]}</div>`}</section>`;
}

;
// Navigation is transient. Messages, read receipts, notes and orders live in the save.
// The button supplies the accessible name and clips its icon to the home-screen tile.
let iosIconSerial=0;
function iosIcon(id){
 const uid='iosTile'+(++iosIconSerial)+'-';
 let defs='';
 const gradient=(key,colors,diagonal=false)=>{
  const name=uid+key;
  defs+='<linearGradient id="'+name+'" x1="0" y1="0" x2="'+(diagonal?1:0)+'" y2="1">'+
   colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+c+'"/>').join('')+'</linearGradient>';
  return 'url(#'+name+')';
 };
 const rect=(x,y,w,h,r,fill)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'"/>';
 const circle=(x,y,r,fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
 const path=(d,fill)=>'<path d="'+d+'" fill="'+fill+'"/>';
 const line=(d,color,width)=>'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round"/>';
 const spin=(n,shape)=>Array.from({length:n},(_,i)=>'<g transform="rotate('+360*i/n+' 32 32)">'+shape+'</g>').join('');
 const white='#fff',black='#121216';
 let bg=white,art='';
 switch(id){
  case 'calendar':
   art='<g text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Helvetica Neue, Arial, PingFang SC, sans-serif">'+
    '<text x="32" y="17" font-size="11.5" font-weight="550" fill="#ff352f">'+week(s.date)+'</text>'+
    '<text x="32" y="54.5" font-size="43" font-weight="300" fill="#070708">'+Number(s.date.slice(8))+'</text></g>';
   break;
  case 'album':
   art='<g fill-opacity=".8" style="isolation:isolate">'+['#ffcc00','#ff7d00','#ff3232','#ff2a76','#ac46c9','#248bf6','#19c5cd','#7fd51d'].map((c,i)=>
    '<g transform="rotate('+45*i+' 32 32)" style="mix-blend-mode:multiply">'+rect(24.9,4.1,14.2,24.8,7.1,c)+'</g>').join('')+'</g>';
   break;
  case 'memo':
   bg=gradient('paper',['#fff','#fdfdfd','#f5f4f1']);
   art=rect(0,0,64,17,0,gradient('yellow',['#ffdb50','#ffbf00']))+
    '<path d="M0 20H64" stroke="#b9b9b9" stroke-width=".8" stroke-dasharray="1.45 1.3"/>'+
    line('M0 31.5H64M0 43H64M0 54.5H64','#c6c7c6',.85);
   break;
  case 'journal':
   bg=gradient('sky',['#fc758f','#d468cc','#755bea','#474bc8'],true);
   art=path('M12.5 47C17 32 24 14 46 11L40 17.5Q48 13 54 11Q52 24 45 31L37.5 32L42 34Q36 40 22 42C26 35 35 25 43 20C32 25 22 35 16.5 48Z',white)+
    line('M12 53C16 44 25 32 37 24',white,2.3)+line('M28 51H49',white,2.6);
   break;
  case 'business':{
   bg=gradient('stock',['#151518','#020205']);
   for(let x=7;x<64;x+=10)art+=line('M'+x+' 0V64','#424247',.85);
   const trace='M-2 41L4 37L10 39L16 29L20 32L26 23L31 28L37 18L43 29L47 25L51 31L58 21L66 20';
   art+=path(trace+'V65H-2Z',gradient('area',['#2062ba','#0b2952','#02060f']))+
    line(trace,'#3ea2ff',2.8)+line('M37 0V64','#ff4a43',1.4)+circle(37,18,4.6,'#ff4a43')+circle(37,18,1.8,white);
   break;
  }
  case 'forum':
   bg=gradient('campus',['#46cfff','#1583f7','#1261e4']);
   art=path('M7.8 25.1L30.3 12.2Q32 11.2 33.7 12.2L56.2 25.1Q58 27 55.3 27.5H8.7Q6 27 7.8 25.1Z',white)+
    circle(32,21.2,3.2,'#2696fb')+line('M32 19.5V21.5L33.3 22.1',white,.9);
   for(let x=13;x<53;x+=11)art+=rect(x,29.5,5,15.5,1.2,white);
   art+=rect(10.5,46.8,43,3,1.5,white)+rect(7,51.2,50,3.3,1.65,white);
   break;
  case 'reels':{
   bg='#08090c';
   const note='M34 10H41.5C42 17 46.7 21.3 54 21.7V29C49.5 29 45 27.5 41.8 24.6V40.2A14.2 14.2 0 1 1 30 26.2V34A6.8 6.8 0 1 0 34 40.2Z';
   art='<g transform="translate(-1 0)"><g transform="translate(-2.1 -2.1)">'+path(note,'#1ef7ee')+'</g><g transform="translate(2.1 2.1)">'+path(note,'#fe2358')+'</g>'+path(note,white)+'</g>';
   break;
  }
  case 'shop':
   bg=gradient('fruit',['#ffae2e','#ff700d','#ff4415']);
   art=line('M22 22V19A10 10 0 0 1 42 19V22',white,3.5)+
    path('M14.7 20.6H49.3Q52.3 20.6 52.6 24L54.3 49Q54.5 54 49 54H15Q9.5 54 9.7 49L11.4 24Q11.7 20.6 14.7 20.6Z',white)+
    line('M22.1 31.6C22.5 44.6 41.5 44.6 41.9 31.6','#ff7710',3.6);
   break;
  case 'delivery':
   bg=gradient('lemon',['#ffeb60','#ffcc00']);
   art=path('M10 27C11 17 20 11 32 11S53 17 54 27Q54 29 51 29H13Q10 29 10 27Z',black)+
    path('M10.8 44Q10.8 42 13 42H51Q53.2 42 53.2 44Q53.2 53 44 53H20Q10.8 53 10.8 44Z',black)+
    line('M11.4 36Q14.7 31.3 18.2 35Q21.7 38.7 25.1 35Q28.6 31.3 32 35Q35.5 38.7 38.9 35Q42.4 31.3 45.8 35Q49.3 38.7 52.6 34',black,5)+
    line('M21 21L23 19.5M30 17.5L32 18M39.5 20L41.5 21','#ffdf2c',2.4);
   break;

  case 'wallet':
   bg='#1b1b1e';
   ['#f1a431','#27b7ef','#54d7ad','#ff5758'].forEach((color,i)=>{
    art+=rect(8,10+6.2*i,48,23,4,color);
   });
   art+=path('M7 35H22C26 35 25 40 32 40S38 35 42 35H57V49Q57 54 52 54H12Q7 54 7 49Z',gradient('slot',['#55555a','#3c3c41']));
   break;
  case 'inbox':
   bg=gradient('green',['#20d969','#0ec65c','#08b64f']);
   art=path('M24.6 10.9C34.4 10.9 42.6 17.2 43 25C31.8 23.7 23.8 31.2 23.8 39.2Q23.8 40.2 23.9 41C21.7 41 19.5 40.6 17.6 40L12.2 43.1Q11.1 43.8 11.5 42.3L13 37.6C8.7 34.8 6.2 30.8 6.2 26C6.2 17.7 14.4 10.9 24.6 10.9Z',white)+
    circle(18.2,21.5,2.25,'#15c45c')+circle(30.9,21.5,2.25,'#15c45c')+
    path('M41.6 26.6C50.4 26.6 57.6 32.3 57.6 39.5C57.6 43.3 55.5 47.1 51.9 49.5L53 53.7Q53.3 54.7 52.4 54.2L47.7 51.6Q44.8 52.5 41.6 52.5C32.8 52.5 25.6 46.6 25.6 39.5C25.6 32.3 32.8 26.6 41.6 26.6Z',white)+
    circle(36.3,35.8,1.8,'#13bf58')+circle(46.9,35.8,1.8,'#13bf58');
   break;
  case 'contacts':
   bg=gradient('linen',['#dad8d4','#c8c6c2']);
   ['#4eb0ee','#63c858','#f8be21','#f7744f'].forEach((color,i)=>{art+=rect(56.4,5+13.5*i,11,13.5,2.5,color)});
   art+=circle(29,32,21.8,'#fbfbfb')+circle(29,32,20,'#9c9c9e')+
    circle(29,26,7.7,white)+path('M14.6 46C16.2 32.4 41.8 32.4 43.4 46Q37.6 52.8 29 52.8Q20.4 52.8 14.6 46',white);
   break;
  case 'settings':{
   bg=gradient('steel',['#dfdfe2','#a8a8ac']);
   const steel=gradient('gear',['#f7f8f9','#d1d2d6','#97989b']);
   art=circle(32,32,28.6,'#eeeeef')+circle(32,32,27.6,'#73757a')+circle(32,32,26.4,'#28292d')+
    spin(48,rect(31.5,6.6,1,4.1,.4,'#afafb4'))+
    circle(32,32,22.3,'#74767a')+circle(32,32,21.4,'#1b1c20')+
    spin(24,path('M30.6 11.6H33.4L33.8 17.6H30.2Z','#bebfc4'))+
    circle(32,32,17.4,steel)+circle(32,32,13.4,'#292a2d')+
    spin(3,rect(30,17,4,10,.9,'#d3d4d6'))+
    circle(32,32,8.2,'#e5e6eb')+circle(32,32,7,steel)+circle(32,32,4.9,'#494a51')+circle(32,32,3.8,'#222329');
   break;
  }
 }
 return '<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" focusable="false" stroke="none" xmlns="http://www.w3.org/2000/svg"><defs>'+defs+'</defs>'+rect(0,0,64,64,0,bg)+art+'</svg>';
}

// Navigation belongs to the phone, never to the saved simulation.
const phoneNames={calendar:'日历',clock:'时钟',memo:'备忘录',business:'经营',forum:'校园论坛',reels:'短视频',shop:'购物',delivery:'外卖',journal:'手帐',health:'健康',settings:'设置',inbox:'微信',contacts:'通讯录',album:'照片',wallet:'钱包'};
const phoneDock=['inbox','contacts','album','wallet'],phoneGrid=Object.keys(phoneNames).filter(k=>!phoneDock.includes(k));
const wxTabs=['inbox','contacts','discover','wxme'];
const wxNames={inbox:'微信',contacts:'通讯录',discover:'发现',wxme:'我',moments:'朋友圈'};
const phPlanners=['calendar','business','journal'];
let phExpanded=false,phView='home',phKey='dorm',phQuantity=1,phLimit=7,phHistory=[];
function phReset(){phExpanded=false;phView='home';phKey='dorm';phQuantity=1;phLimit=7;phHistory=[]}
function phName(k){return k==='dorm'?(s.vn?.wx?.joined?'306 全员到齐':'306 寝室群'):people[k]}
function phFace(k){
 if(k==='me')return heroFace(heroNick(s),'phFace');
 if(k==='dorm')return `<span class="phFace wxGroup" aria-hidden="true">${['ke','mian','me','ruo'].map(phFace).join('')}</span>`;
 const i=['zhou','ke','mian','ruo','su','wang'].indexOf(k);
 return `<span class="phFace wxPortrait" style="background-position:${(i%3)*50}% ${i<3?0:100}%" aria-hidden="true"></span>`
}
function phOpen(view,k,persist=false){
 if(view==='thread'&&!phKeys().includes(k))return;
 phExpanded=page!==7&&phPlanners.includes(view);
 if(view==='calendar')cal=null;
 if(page!==7||view==='home')phHistory=[];
 else if(phView!=='home'&&phView!==view&&!(wxTabs.includes(view)&&wxTabs.includes(phView))){
  const input=document.querySelector('.ipFind input,.wxSearch input');
  phHistory.push({view:phView,top:document.querySelector('.phContent')?.scrollTop||0,query:input?.value})
 }
 if(view==='moments')snsFilterState={owner:s,mine:k==='mine'};
 if(view==='thread'){
  phKey=k;phLimit=7;
  phThread(k).forEach(m=>m.read=true)
 }
 const viewOnly=!persist&&page===7&&!dlg.open&&view!=='thread';
 phView=view;page=7;closeModal();draw({viewOnly});window.scrollTo(0,0);
 if(view==='thread')phBottom();
 if(view==='spotlight')document.querySelector('.ipFind input')?.focus()
}
function phPrev(){
 if($('light908'))return closePic908();
 const target=phHistory.pop();
 if(!target)return phOpen('home');
 phView=target.view;closeModal();draw({viewOnly:true});window.scrollTo(0,0);
 const input=document.querySelector('.ipFind input,.wxSearch input');
 if(input&&target.query){input.value=target.query;phoneFilter(input,phView==='spotlight'?'.ipResults button':'.phRow')}
 const scroller=document.querySelector('.phContent');if(scroller)scroller.scrollTop=target.top
}
function phoneTime(){return s.flow?.i===6&&!s.city?'23:50':cityFormat(cityClock(s))}
function phoneGlyph(name,n=23){
 const d={search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',camera:'M3 6H7L9 3H15L17 6H21Q23 6 23 8V19Q23 21 21 21H3Q1 21 1 19V8Q1 6 3 6ZM16.5 13a4.5 4.5 0 1 1-9.0.5.5 4.5 0 1 1 9 0',inbox:'M12 3C6 3 1.6 6.9 1.6 11.6c0 2.7 1.5 5.1 4.1 6.7l-.9 3.5 4.2-2.1c1 .3 2 .4 3 .4 5.8 0 10.4-3.9 10.4-8.5S17.8 3 12 3Z',discover:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0Zm-5-5-3 7-7 3 3-7Z',contacts:'M7 3H20Q21 3 21 5V20Q21 21 20 21H5V3H7ZM2 7H6M2 12H6M2 17H6M15.5 9A2.5 2.5 0 1 1 10.5 9a2.5 2.5 0 0 1 5 0ZM9 17q0-4 4-4t4 4Z',wxme:'M16.6 7a4.6 4.6 0 1 1-9.2 0 4.6 4.6 0 1 1 9.2 0ZM3.8 20.8q.3-6.8 8.2-6.8t8.2 6.8Z'}[name];
 return `<svg class="phoneGlyph" width="${n}" height="${n}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65"><path d="${d}"/></svg>`
}
function phoneStatus(){

 return `<div class="ipStatus"><time>${phoneTime()}</time><span class="ipIsland" aria-hidden="true"></span><span class="ipRadio" aria-hidden="true">
 <svg viewBox="0 0 44 16" fill="currentColor" aria-hidden="true"><rect x="0" y="10" width="3.7" height="5" rx=".9"/><rect x="5.1" y="7.2" width="3.7" height="7.8" rx=".9"/><rect x="10.2" y="4.4" width="3.7" height="10.6" rx=".9"/><rect x="15.3" y="1.6" width="3.7" height="13.4" rx=".9"/><path d="M24 5Q33.5-3.1 43 5L41 7.2Q33.5 1 26 7.2ZM27.4 8.7Q33.5 3.4 39.6 8.7L37.5 11Q33.5 7.5 29.5 11ZM30.8 12.4Q33.5 9.9 36.2 12.4L33.5 15.5Z"/></svg>
 <i class="ipBattery"><i style="width:80%"></i></i></span></div>`
}
function phoneIcon(id){
 if(id==='clock'){
  const [h,m]=phoneTime().split(':').map(Number);
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="#101012"/><circle cx="32" cy="32" r="28.2" fill="white"/>
  ${Array.from({length:60},(_,i)=>`<path d="M32 5v${i%5?1.25:2.5}" stroke="#1b1b20" stroke-width="${i%5?.48:.9}" transform="rotate(${i*6} 32 32)"/>`).join('')}
  ${Array.from({length:12},(_,i)=>`<text x="${32+19.7*Math.sin(i*Math.PI/6)}" y="${34.8-19.7*Math.cos(i*Math.PI/6)}" text-anchor="middle" font-family="Arial,sans-serif" font-size="8.6" fill="#141417">${i||12}</text>`).join('')}
  <path stroke="#000" d="M32 32V18" stroke-width="2.7" stroke-linecap="round" transform="rotate(${30*h+m/2} 32 32)"/><path stroke="#000" d="M32 32V10" stroke-width="1.75" stroke-linecap="round" transform="rotate(${6*m} 32 32)"/><circle cx="32" cy="32" r="2" fill="#ff8d15"/></svg>`
 }
 if(id==='health')return '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="ipHeart" x2="0" y2="1"><stop stop-color="#ff5661"/><stop offset="1" stop-color="#f40049"/></linearGradient></defs><rect width="64" height="64" fill="white"/><path d="M41 36C35 31 26 25 26 17.8C26 9.3 36 5.8 41 13C46 5.8 56 9.3 56 17.8C56 25 47 31 41 36" fill="url(#ipHeart)"/></svg>';
 return iosIcon(id)
}
function phoneTile(id,dock=false){
 const n=id==='inbox'?phCount():0,badge=n?phBadge():'';
 return `<button class="ipTile" data-app="${id}" onclick="phOpen('${id}')" aria-label="${phoneNames[id]}${n?'，'+n+' 条未读':''}"><span class="ipIcon"><i>${phoneIcon(id)}</i>${badge}</span>${dock?'':`<span class="ipLabel">${phoneNames[id]}</span>`}</button>`
}
function phoneWall(){return wallPic908()?3:[0,1,2].includes(s.mobile.iosWall)?s.mobile.iosWall:2}
function phWall(i){
 if(![0,1,2].includes(i))return;
 delete s.mobile.wallpaper908;s.mobile.iosWall=i;
 if(i!==2)s.mobile.wall=i;
 phOpen('home',undefined,true)
}
function phHome(){
 const picture=wallPic908();
 return `${picture?`<div class="backdrop908">${print908(picture.key).repeat(2)}</div>`:''}<div class="ipBoard">

 <div class="ipGrid">
 ${widget908()}
 ${phoneGrid.map(id=>phoneTile(id)).join('')}</div>
 <button class="ipSearch" onclick="phOpen('spotlight')">${phoneGlyph('search',14)}搜索</button>
 <nav class="ipDock" aria-label="常用应用">${phoneDock.map(id=>phoneTile(id,true)).join('')}</nav></div>`
}
function phoneSearch(){
 return `<div class="ipSpot"><label class="ipFind">${phoneGlyph('search',19)}<input type="search" autocomplete="off" aria-label="搜索应用" placeholder="搜索应用" oninput="phoneFilter(this,'.ipResults button')"></label>
 <div class="ipResults">${Object.entries(phoneNames).map(([id,name])=>`<button data-terms="${id==='inbox'?'消息 聊天 朋友圈 发现 微信 wechat':id==='album'?'照片 相册':id==='settings'?'壁纸 墙纸 存档 备份 导出 导入':''}" onclick="phOpen('${id}')"><span>${phoneIcon(id)}</span>${name}</button>`).join('')}</div>
 <div class="ipMissing" hidden>没有找到应用</div></div>`
}
function phoneFilter(input,selector){
 const q=input.value.trim().toLowerCase(),cont=input.closest('.phContent');let hits=0;
 for(const el of cont.querySelectorAll(selector)){
  el.hidden=!(el.textContent+' '+(el.dataset.terms||'')).toLowerCase().includes(q);
  if(!el.hidden)hits++
 }
 cont.querySelector('.ipMissing').hidden=hits>0
}
function phoneSettings(){
 return `<section class="ipSet"><h2>墙纸</h2><div class="ipWallList">${['湖畔日落','白裙留影','流光'].map((name,i)=>`<button aria-pressed="${phoneWall()===i}" onclick="phWall(${i})"><i class="wall${i}"></i>${name}<span>${phoneWall()===i?icon('check',16):''}</span></button>`).join('')}</div>
 <small>也可以在「照片」中打开一张照片，轻点手机图标设为墙纸。</small>
 <h2>游戏</h2><div class="ipSetRows">${sfx908.control(true)}${preview75?'':`<button onclick="saves()">${icon('save')}存档管理${icon('right')}</button>`}<button onclick="help()">${icon('help')}玩法说明${icon('right')}</button><button onclick="returnTitle()">${icon('home')}回到标题${icon('right')}</button></div>
 <small>状态栏显示游戏内的时间。</small></section>`
}
function phoneClock(){
 widen821(s);
 const now=s.flow?.i===6?-1:runExtra821(s.flow)??s.flow?.i??(s.noon?3:0);
 return `<section class="ipSchedule"><strong>${phoneTime()}</strong>${md(s.date)}　${week(s.date)}<div>${order821(s.date).map(i=>`<div class="${i===now?'ipNow':''}"><time>${time821(i)}</time><b>${boardLabel821(s.date,i)}</b><span>${esc(lockedStory(s,s.date,i)||planName(s.plan[i],i))}</span></div>`).join('')}</div><button class="btn" onclick="gotoPage(8)">查看日程${icon('right')}</button></section>`
}

function phKeys(){return chatKeys.filter(k=>chatAllowed(s,k))}
function phThread(k){return s.chat.threads[k]||[]}
function phUnseen(k){return phThread(k).filter(m=>!m.read&&m.from!=='me').length}
function phCount(){return total(phKeys().map(phUnseen))}
function phBadge(){
 let n=phCount();return n?`<span class="phDot" aria-hidden="true">${n>99?'99+':n}</span>`:''
}
function phList(){
 return phKeys().map(k=>({k,n:phUnseen(k),last:phThread(k).at(-1)})).sort((a,b)=>Number(!!b.n)-Number(!!a.n)||(b.last?.date||'').localeCompare(a.last?.date||'')||(b.last?.seq||0)-(a.last?.seq||0))
}
function phBottom(){
 const el=$('phScroll');if(el)el.scrollTop=el.scrollHeight
}
function phReadAll(){for(const k of phKeys())phThread(k).forEach(m=>m.read=true);draw()}
function phRow({k,n,last}){
 const preview=last?(last.from==='me'?'我 · ':k==='dorm'?(phName(last.from)||'室友')+' · ':'')+last.text:'打个招呼吧';
 return `<button class="phRow" onclick="phOpen('thread','${k}')"><span class="wxAvatar">${phFace(k)}${n?`<strong class="phDot">${n>99?'99+':n}</strong>`:''}</span>
 <span class="phWho"><b>${phName(k)}</b><span>${esc(preview)}</span></span>
 <span class="phMeta"><small>${last?(last.date===s.date?'今天':md(last.date)):''}</small></span></button>`
}
function wxSearch(){
 return `<label class="wxSearch">${phoneGlyph('search',17)}<input type="search" placeholder="搜索" autocomplete="off" aria-label="搜索会话" oninput="phoneFilter(this,'.phRow')"></label>`
}
function phInbox(){
 return `<div class="wxInbox">${wxSearch()}${vnInbox()}<div class="wxChats">${dadChats825()}</div><div hidden class="ipMissing">没有匹配的会话</div></div>`
}
function wxWheel(){
 return `<svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">${['#fa4849','#fe8c34','#ffc600','#88c436','#1baa67','#00bfc5','#438cef','#8672d5'].map((color,i)=>`<path d="M3 12Q5 4 14 1L21 9H12L7 14Z" fill="${color}" transform="rotate(${i*45} 16 16)"/>`).join('')}</svg>`
}
function wxTabbar(){
 return `<nav class="wxTabs" aria-label="微信导航">${wxTabs.map(id=>`<button onclick="phOpen('${id}')" aria-pressed="${id===phView}"><span>${phoneGlyph(id,25)}${id==='inbox'?phBadge():''}</span>${wxNames[id]}</button>`).join('')}</nav>`
}
function wxJump(view,name,sign,add='',arg=''){
 return `<button class="wxJump" onclick="phOpen('${view}'${arg?`,'${arg}'`:''})">${sign}<span>${name}</span>${add}${icon('right',18)}</button>`
}
function wxDiscover(){
 return `<div class="wxRows">
 ${wxJump('moments','朋友圈',wxWheel(),'<i class="wxPreview"></i>')}
 <div>${wxJump('reels','短视频',icon('film',24))}${wxJump('forum','校园论坛',icon('msg',24))}</div>
 <div>${wxJump('shop','购物',icon('bag',24))}${wxJump('delivery','外卖',icon('food',24))}</div>
 </div>`
}
function wxMe(){
 return `<div class="wxRows">
 <button class="wxID" onclick="phOpen('health')">${heroFace('','wxSelf')}<span><b>${heroName(s)}</b><small>南川大学 · 新闻传播系</small></span>${icon('right',18)}</button>
 ${wxJump('wallet','钱包',icon('wallet',24))}
 <div>${wxJump('moments','我的朋友圈',wxWheel(),'','mine')}${wxJump('album','相册',phoneGlyph('camera'))}</div>
 ${wxJump('settings','设置',icon('list',24))}</div>`
}
// A phone detail belongs to the glass. Keep #dlg outside #root so drawing a new
// game state cannot detach its form, listeners or pending confirmation.
let phoneObserver904,phoneLayer904=false,outerControl904=false;
function phoneFit904(){
 const phone=document.querySelector('.ipStage .device902>.ipGlass');
 if(!phone||!phoneLayer904)return;
 const rect=phone.getBoundingClientRect();
 const top=phone.querySelector('.ipStatus').getBoundingClientRect().bottom;
 const end=phone.querySelector('.ipHomeBar').getBoundingClientRect().top;
 const px=(key,v)=>dlg.style.setProperty('--glass-'+key,v+'px');
 px('x',rect.left);px('y',top);px('w',rect.width);px('h',end-top);
 px('edge',Math.max(0,rect.height*.0535-(rect.bottom-end)));
}
function phoneWatch904(){
 phoneObserver904?.disconnect();
 const phone=document.querySelector('.ipStage .device902>.ipGlass');
 if(!phone)return;
 phone.querySelectorAll('.ipBar,.phContent,.wxTabs').forEach(el=>el.inert=true);
 phoneFit904();
 if(typeof ResizeObserver!=='undefined'){
  phoneObserver904??=new ResizeObserver(phoneFit904);
  phoneObserver904.observe(phone);
  phoneObserver904.observe(phone.closest('.ipStage'))
 }
}
function phoneRelease904(){
 if(!phoneLayer904)return;
 phoneLayer904=false;
 phoneObserver904?.disconnect();
 document.querySelectorAll('.device902 .ipBar,.device902 .phContent,.device902 .wxTabs').forEach(el=>el.inert=false);
 dlg.classList.remove('phSheet904');
}
function showPanel904(inApp=true){
 const local=inApp&&!onTitle&&page===7&&!phExpanded&&!outerControl904&&
  (!dlg.open||phoneLayer904)&&!!document.querySelector('.ipStage .device902');
 if(dlg.open&&phoneLayer904!==local)dlg.close();
 if(local){
  phoneLayer904=true;
  dlg.classList.add('phSheet904');
  phoneWatch904();
  if(!dlg.open)dlg.show()
 }else{
  phoneRelease904();
  if(!dlg.open)dlg.showModal()
 }
}
window.addEventListener('resize',phoneFit904);
document.addEventListener('click',e=>{
 if(page!==7||onTitle||phExpanded||!e.target.closest?.('#top'))return;
 outerControl904=true;
 setTimeout(()=>outerControl904=false,0);
 if(phoneLayer904&&dlg.open){
  const back=e.target.closest('.left902 .round902');
  if(back){e.stopPropagation();e.preventDefault()}
  closeModal()
 }
},true);
function phoneHealth904(){
 const value=(name,v,unit)=>`<div><small>${name}</small><b>${v}<small>${unit}</small></b></div>`;
 return `<section class="phHealth904">
 <div class="healthTitle904">${heroFace(heroName(s)+'的头像','avatar')}<span><b>${esc(heroName(s))}</b><small>${md(s.date)} · ${week(s.date)}</small></span>${icon('heart',23)}</div>
 <div class="healthStats904">${value('身高',height979(s).toFixed(1),'cm')}${value('体重',s.weight.toFixed(1),'kg')}</div>
 <h2>热量与代谢</h2>
 <div class="healthRows904">${[false,true].map(long=>`<button onclick="openEnergy81()"><span>${long?'基础代谢':'今日摄入'}</span><b>${num(long?baseCalories(s):mealIntake(s.flow?.log,s.wardSnacks).intake)}<small>${long?'千卡/日':'千卡'}</small></b>${icon('right',14)}</button>`).join('')}</div>
 <h2>身体记录</h2>
 <div class="healthRows904"><button onclick="viewVisits80()"><span>健康档案</span><b>${s.clinic80.reports.length} 份</b>${icon('right',14)}</button>
 <div>下次体检<b>${yd(nextVisit80(s))}</b></div></div>
 <details><summary>历次称重</summary>${[...s.history].reverse().map(([d,w])=>`<div><small>${esc(d)}</small><b>${w.toFixed(1)} kg</b></div>`).join('')}</details>
 </section>`
}

function phonePage(){
 const view=phView,home=view==='home',wx=Object.hasOwn(wxNames,view)||view==='thread',tab=wxTabs.includes(view);
 const name=view==='thread'?phName(phKey):wxNames[view]||phoneNames[view]||'搜索';
 const render={home:phHome,inbox:phInbox,contacts:phContacts,thread:phChat,discover:wxDiscover,wxme:wxMe,moments:momentsPage,forum:forumPage,delivery:phDelivery,shop:phShop,wallet:phWallet,reels:phReels,album:phAlbum,memo:phMemo,calendar:calendarPage,business:businessPage,journal:journalPage,settings:phoneSettings,clock:phoneClock,health:phoneHealth904,spotlight:phoneSearch}[view];
 const prior=phHistory.at(-1)?.view,prev=prior==='spotlight'?'搜索':wxNames[prior]||phoneNames[prior]||'主屏幕';
 if(phExpanded&&phPlanners.includes(view)){
  return `<div class="phWrap phPlanner ph-${view}"><section class="phone phInner"><div class="phContent">${render()}</div></section></div>`
 }
 const action=view==='album'?`<button aria-label="搜索照片" onclick="findPics908()">${sym908('search',20)}</button>`:view==='inbox'?`<button class="wxRead" onclick="phReadAll()" ${phCount()?'':'disabled'}>全部已读</button>`:
  view==='moments'?`<button class="wxCompose" aria-label="发朋友圈" onclick="snsCompose()" ${s.sns.posted===s.date?'disabled':''}>${phoneGlyph('camera',23)}</button>`:
  `<button onclick="${prior?"phOpen('home')":"gotoPage(0)"}">${prior?'桌面':'今日'}</button>`;
 const bar=home?'':`<div class="ipBar"><button class="ipBack" onclick="phPrev()" aria-label="返回${prev}">${icon('left',22)}${prior?prev:'手机'}</button><h1>${name}${view==='inbox'&&phCount()?' ('+phCount()+')':''}</h1>${action}</div>`;
 return `<div class="ipStage"><div class="device902 ${home?'desktop902':'app902'}"><section class="phone ipGlass ${phPlanners.includes(view)?'phPlanner ph-'+view:''} ${wx?'isWx':''} ip-${view} ${home?'wall'+phoneWall():''}" aria-label="${esc(heroName(s))}的手机">
 ${phoneStatus()}${bar}
 <div class="phContent">${render()}</div>
 ${tab?wxTabbar():''}
 <button class="ipHomeBar" aria-label="${home?'收起手机':'返回手机桌面'}" onclick="${home?'gotoPage(0)':"phOpen('home')"}"><span></span></button>
 </section></div></div>`
}
let phoneTouch;
document.addEventListener('touchstart',e=>{
 const el=e.target.closest?.('.ipGlass');
 phoneTouch=null;
 if(!el||e.touches.length!==1||dlg.open||e.target.closest?.('#light908'))return;
 const box=el.getBoundingClientRect(),touch=e.touches[0];
 phoneTouch={el,x:touch.clientX,y:touch.clientY,edge:touch.clientX-box.left<22,bottom:box.bottom-touch.clientY<39}
},{passive:true});
document.addEventListener('touchend',e=>{
 const start=phoneTouch;phoneTouch=null;
 if(!start?.el.isConnected||e.touches.length||!e.changedTouches.length||dlg.open)return;
 const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
 if(start.bottom&&dy< -47&&-dy>Math.abs(dx)*1.5){if(phView==='home')gotoPage(0);else phOpen('home')}
 else if(start.edge&&dx>65&&dx>Math.abs(dy)*1.5){if(phView==='home')gotoPage(0);else phPrev()}
},{passive:true});
document.addEventListener('keydown',e=>{
 if(phoneLayer904&&dlg.open&&e.key==='Escape'&&!e.defaultPrevented){
  e.preventDefault();if(vnSession)vnClose();else closeModal();return
 }
 if(!onTitle&&page===7&&e.key==='Escape'&&!dlg.open&&!e.defaultPrevented){
  if(phView==='home')gotoPage(0);else phPrev()
 }
});


function phChat(){
 const k=phKey,h=phThread(k),a=chatChoices(s,k);
 const last=h.slice(-phLimit);
 return `<section class="phThread">
 <div class="row phThreadTop"><span>${k==='dorm'?'4 位成员':('好感 '+Math.round(s[k])+' / 100')}</span>
 ${k==='dorm'?'<button class="btn" onclick="phDormDate()">约室友聚餐</button>':`<button class="btn" onclick="invite('${k}')">约见面</button>`}</div>
 <div class="phChatLog" id="phScroll">
 ${h.length>last.length?'<button class="text phEarlier" onclick="phLimit+=12;draw({viewOnly:true})">更早的消息</button>':''}
 ${last.map((m,i)=>`${i&&m.date===last[i-1].date?'':`<small class="phDay">${md(m.date)} · ${week(m.date)}</small>`}
 <div class="phMsg ${m.from==='me'?'mine':''}">${phFace(m.from)}<div>${k==='dorm'&&m.from!=='me'?`<small>${esc(phName(m.from))}</small>`:''}<div>${esc(m.text)}</div></div></div>`).join('')||'<div class="phDay">还没有说过话，先打个招呼吧。</div>'}</div>
 <div class="phReplies"><small>${a.length?'选择'+heroNick(s)+'的回复 · 每天可聊一次':'今天已经聊过了，明天再来看看。'}</small>
 ${a.map((text,i)=>`<button onclick="phSpeak(${i})">${esc(text)}${icon('send',17)}</button>`).join('')}</div></section>`
}
function phSpeak(i){
 if(!chatChoices(s,phKey)[i])return;
 let feedback=chatSend(s,phKey,i);
 phThread(phKey).forEach(m=>m.read=true);draw();phBottom();
 if(feedback)toast(feedback)
}
function phDormDate(){
 if(s.flow?.log?.meals.length===3||!availableFor('dinner',5))return toast('今晚有固定安排，改天再约吧');
 ask('约 306 一起吃饭？','将今天的晚上改为和室友聚餐，预计花费 '+yuan(acts.dinner[2])+'。',()=>{pickSlot(5,'dinner');gotoPage(0)})
}
function phContacts(){
 const f=s.flags,days=s.loveStart?1+(utc(s.date)-utc(s.loveStart))/DAY:0;
 const rel={zhou:f.dating?'恋爱第 '+days+' 天 · '+(f.together?'同居中':'交往中'):f.met?'美食社学长':'还未认识 · 去美食社',ke:'室友 · '+(f.channel?'共同主创':'美食搭子'),mian:f.outsource?'实习中 · 已离开团队':f.fair?'内容策划 · 分成 30%':'室友 · 视频后期',ruo:'室友 · 田径队',su:f.brand?'品牌合伙人':'高中同学 · 服装店主',wang:'新闻摄影课老师'};
 return `<div class="stack"><section class="phWhite">
 <div class="row"><b>人际关系</b><small>好感 / 100</small></div>
 ${Object.entries(people).filter(([k])=>wxReady(s,k)).map(([k,name])=>{
 const stranger=k==='zhou'&&!f.met;
 return `<div class="phContact">
 <button onclick="${stranger?`invite('zhou')`:`phOpen('thread','${k}')`}">${phFace(k)}<span><b>${name}</b><small>${rel[k]}</small></span></button>
 <b>${Math.round(s[k])}</b><button class="btn light" aria-label="${stranger?'认识':'约见'}${name}" onclick="invite('${k}')">${stranger?'认识':'约见'}</button></div>`}).join('')}
 <small>点名字进入聊天，约见会占用今天的一限。</small></section>
 ${f.dating?`<div class="phWhite">${title('heart','和周予安的第 '+days+' 天')}${bars({trust:'信任',spark:'新鲜感',bond:'依赖',zhou:'爱意'})}</div>`:''}
 <div class="phWhite">${title('msg','朋友近况')}${s.npc.slice(0,6).map(([d,m])=>`<p><small>${md(d)}</small>　${esc(m)}</p>`).join('')||'<p>本周的消息会在周日送来。</p>'}</div></div>`
}
function phDelivery(){
 const m=s.mobile;
 return `<div class="stack"><section class="phWhite">
 <div class="row"><h2>送到${homeLabel(s).split(' ')[0]}</h2><b>${jrMoney(s.cash)}</b></div>
 <small>每日一单加餐 · 含配送费 · 饱腹 ${symMini901('full',s.full)}</small>
 ${m.ordered===s.date?`<div class="msg">今天的${esc(m.orders[0].name)}已送达，今晚会记入手帐。</div>`:''}
 ${takeouts.map(([shop,name,line,cost],i)=>`<div class="phLine"><div><b>${name}</b><small>${shop}</small><small>${symArrow901('full',1)} · ${portion80(name)} · ${snackCalories(name)} 千卡</small></div>
 <button class="btn light" aria-label="下单${name} ${yuan(cost)}" onclick="phOrder(${i})" ${m.ordered===s.date||s.cash<cost?'disabled':''}>${yuan(cost)}</button></div>`).join('')}
 </section>${m.orders.length?`<section class="phWhite"><h3>最近的订单</h3>${m.orders.map(o=>`<div class="phLine"><span>${md(o.date)}　${esc(o.name)}</span><b>${yuan(o.cost)}</b></div>`).join('')}</section>`:''}</div>`
}
function phOrder(i){
 if(isFull(s))return rejectFood827();
 const [shop,name,line,cost]=takeouts[i];
 ask(shop+' · '+name,'确认用 '+yuan(cost)+' 订一份'+name+'？送到后'+heroNick(s)+'会直接吃掉。',()=>{
  if(isFull(s))return rejectFood827();
  if(!orderSnack(s,i))return toast('今天不方便再下单了');
  snsRedraw();toast(line)
 })
}
function phShop(){
 return `<div class="stack"><section class="phWhite">
 <div class="row"><h2>校园便利店</h2><b>${jrMoney(s.cash)}</b></div>
 <div class="wrap phQty"><span>每次买</span>${[1,5,10].map(n=>`<button class="btn ${phQuantity===n?'main':''}" onclick="phQuantity=${n};snsRedraw()">${n} 份</button>`).join('')}</div>
 <small>付款后立即放入背包，点价格购买。</small>
 ${items.map((name,i)=>`<div class="phLine"><div class="line">${icon(i===3?'star':[0,5,6].includes(i)?'cup':'food',19)}
 <div><b>${name}</b><small>${yuan(prices[i])} / 份　·　持有 ${s.stock[i]}</small></div></div><button class="btn light" ${s.cash<prices[i]*phQuantity?'disabled':''} aria-label="购买${name} ${phQuantity} 份" onclick="phBuy(${i})">${yuan(prices[i]*phQuantity)}</button></div>`).join('')}
 <div class="wrap"><button class="btn" onclick="gotoPage(5)">查看背包</button><button class="btn" onclick="gotoPage(3);wardGo(1)">选购衣服</button></div></section></div>`
}
function phBuy(i){
 const qty=phQuantity,price=prices[i]*qty;
 if(!items[i]||![1,5,10].includes(qty)||s.cash<price)return;
 money(s,-price,'网购 · '+items[i]+' × '+qty);s.stock[i]+=qty;snsRedraw();toast(items[i]+' × '+qty+' 已放入背包')
}
function phWallet(){
 const L=s.month.ledger,old=s.reports.at(-1);
 const inc=total(L.filter(o=>o[1]>0).map(o=>o[1]));
 return `<div class="stack"><section class="phBalance"><div>账户余额</div><h2>${jrMoney(s.cash)}</h2>
 <div class="row"><span>本月收入 ${jrMoney(inc)}</span><span>支出 ${jrMoney(inc-total(L.map(o=>o[1])))}</span></div></section>
 ${dadLink825()}${budget80(s)}${mealAid77(s.month)}${springCard813(s)}
 <section class="phWhite"><div class="row"><b>最近收支</b><button class="text" onclick="phOpen('business')">完整账本</button></div>
 ${[...(old?.ledger||[]),...L].slice(-25).reverse().map(([date,n,name])=>`<div class="phLine"><span><small>${md(date)}</small>${esc(name)}</span><b class="${n>0?'up':''}">${n>0?'+':''}${jrMoney(n)}</b></div>`).join('')||'<p>第一笔消费会记在这里。</p>'}
 </section></div>`
}
function phReels(){
 const o=weeklyOffer(s),[who,what,how,k]=phCampaigns[o.i],r=s.mobile.offers[0],now=o.monday===r?.monday?r:null;
 const tags=[['家常美食',s.taste+s.cook+Number(!!s.growth.active.food)*3],['校园影像',s.photo+s.edit],['穿搭日常',s.model+s.style]];
 const recent=s.logs.filter(l=>l.posted).slice(-4).reverse();
 return `<div class="stack">
 <div class="phWhite stack"><div class="row"><h2>${s.flags.channel?'可可与晴天':heroNick(s)+'的草稿箱'}</h2><button class="text" onclick="phOpen('business')">经营</button></div>
 ${s.flags.channel?bizStats([['粉丝',fan(s.fans)],['获赞',fan(s.likes)],['本月播放',fan(s.month.views)]])+`<b>观众兴趣</b><small>根据擅长的内容和习惯估计</small>
 ${tags.map(([n,v])=>`<label class="phMeter">${n}<progress value="${v+1}" max="${total(tags.map(a=>a[1]+1))}"></progress>${Math.round((v+1)/total(tags.map(a=>a[1]+1))*100)}%</label>`).join('')}`:`<p>已积累 ${s.products} 份素材。和可可创办账号并选择找工作后，就能收到品牌合作邀约。</p>`}
 </div>
 ${canEarn813(s)?`<div class="phWhite stack"><div class="row"><b>${who} · 本周邀约</b><b>${yuan(now?.pay??o.pay)}</b></div><h3>${what}</h3><div>${how}</div><small>${md(o.until)} 晚截止 · 接单后完成一次「${acts[k][0]}」即可结款${k==='model'?'，试妆不计入':''}。</small>
 ${now?`<span class="pill">${now.state}</span>`:'<button class="btn main" onclick="if(acceptOffer(s)){draw();toast(\'已接单，记得安排行动\')}">接受邀约</button>'}
 ${!now||now.state==='待交付'?`<button class="btn" onclick="phSchedule('${k}')">安排${acts[k][0]}</button>`:''}
 ${s.mobile.offers.length>1?`<details><summary>往期邀约</summary>${s.mobile.offers.filter(x=>x.monday!==o.monday).map(x=>`<div class="phLine"><span>${md(x.monday)}　${phCampaigns[x.i][0]}</span><small>${esc(x.state)}</small></div>`).join('')}</details>`:''}</div>
 <section class="phWhite stack"><h3>观众留言</h3>${bizComments()}</section>`:s.flags.channel?`<section class="phWhite stack"><h3>观众留言</h3>${bizComments()}<small>目前只分享作品，不接单，也没有分成。</small></section>`:'<small>和可可开通账号后，可以在这里查看作品和观众反馈。</small>'}
 ${recent.length?`<section class="phWhite"><b>最近作品</b>${recent.map(l=>`<p>${md(l.date)}　${esc(l.notes.find(t=>t.includes('上线，新增'))||'视频已发布')}</p>`).join('')}</section>`:''}</div>`
}
function phSchedule(k){
 widen821(s);
 const why=lockHint(s,k);if(why)return modal(acts[k][0],'<div class="stack"><b>解锁条件</b><p>'+esc(why)+'</p><button class="btn" onclick="gotoPage(8)">查看日程</button></div>');
 modal('安排'+acts[k][0],`<div class="stack"><small>选择今天要替换的时段</small>${order821(s.date).map(i=>`<button class="btn" onclick="pickSlot(${i},'${k}');gotoPage(0)" ${!availableFor(k,i)?'disabled':''}>${boardLabel821(s.date,i)} · ${esc(lockedSlot(s.date,i)||planName(s.plan[i],i))}</button>`).join('')}</div>`)
}
// Photo metadata is reconstructed from the actual path, including older story books.
// Assets are immutable. Only the selected variant and hearts travel with the save.
const pics908={
 dorm:['306 全员到齐','女生宿舍 306','箱子往左滑的那一秒，四个人都伸手去接手机。可可还叼着半块饼干。'],
 f0:['第一次走进南川','南川大学正门','箱子在石板上咯噔了一下。九月的太阳，真的有点晃眼。'],
 f1:['听见名字','美食社','有人喊了他一声。回过头的时候，他手里还端着 07 号布丁。'],
 f2:['末班渡轮','南川渡口','跑了半条江堤，上一班船的尾灯已经小得像两粒盐。'],
 f3:['第四圈','田径场看台','若曦一松手，鞋尖的那道口子就又张开了。'],
 f4:['分你一边','306 的阳台','风把床单吹得鼓起来。雨眠按下了录音键。'],
 f5:['可可与晴天','周家小馆','镜头架好。第一口焦糖有一点苦。'],
 f6:['第一张试镜照','雨桐的影棚','抬起眼睛的那一刻，我还没来得及笑。'],
 f7:['十七号','东操场','迈出第一步的时候，号码布在背后轻轻响了一下。'],
 f8:['最后一个纸袋','老街冲印店','那只没有人来认领的纸袋上，写着我高中的校名。'],
 d0:['慢了半步','社团招新处','定时器还在走。我们已经笑得站不稳了。'],
 d1:['牵着手','南川老街','等她们牵起手，我才按下快门。'],
 d2:['小馆门口的长凳','周家小馆','雨停了。门前的路亮得像一条河。'],
 d3:['今年的第一场雪','南川老街','雪花落下来，刚好经过那一片灯光。'],
 d4:['半年前的船票','南川渡口','翻到这一页的时候，又听见了轮船靠岸的声音。'],
 d5:['试衣间的光','雨桐穿搭研究所','镜头外的那把椅子也进了画面。'],
 d6:['最后一盘蛋炒饭','周家小馆','葱花还冒着热气。'],
 d7:['开播前','3 号直播间','那一圈灯亮起来，台下只剩下翻台本的声音。'],
 d8:['交接区','东操场','两只手之间，只差了半个手掌的距离。'],
 e0:['生日合影','南川湖钟楼','吹蜡烛之前，先挤进同一个镜头里。'],
 e1:['可可的厨房','唐家厨房','这次可可一个人站在镜头前。'],
 e2:['放映之夜','夏日放映场','灯暗下来，幕布一点点亮了。'],
 e3:['第十二家','南川大学迎新站','地图摊开，新生们围了过来。'],
 e4:['等我一下','南川路','橱窗亮了。今天这条街也是我们的舞台。'],
 e5:['还有人要跑吗','东操场','旧计时器和一张纸条。新一届的故事就要开始了。'],
 e6:['南川来信','南川大学','照片正中空空的。画面边缘，有人举起了手。'],
 e7:['门铃下的两个人','周家小馆','定时快门响的时候，我们刚好一起回头。'],
 e8:['图书馆楼顶的星星','南川大学','在这里住了一年，今天才发现这颗星。'],
 c0:['又回到 306','女生宿舍 306','同一个位置。这次若曦踩住了行李箱的轮子。'],
 c1:['多配的一把钥匙','晴川公寓 502','钥匙圈上，挂着一只小布丁。'],
 c2:['被风吹走的红围巾','南川路','隔着玻璃，风把围巾吹了起来。'],
 c3:['重拍的那碗汤','新闻楼','热气升起来，镜头很快就蒙上了一层雾。'],
 c4:['给举手的姑娘','老街邮局','举到天光里，那张底片终于看清了。'],
 c5:['十七号，向前','东操场','定时器架好了。这一张，若曦也在里面。'],
 c6:['门铃的声音','周家小馆','这一声叮，借给顾辰放在片尾。'],
 c7:['扶住杯子','周家小馆','拍给片尾的那一张。手比声音早到了一点。'],
 c8:['裙子上的口袋','南川公交车','同一条裙子，换了三种穿法。'],
 entry:['入学照','南川大学','开学那天，领到了新学生证。'],
 lake:['湖边的白裙子','南川湖','九月的第一天。'],
 dusk:['湖边背影','南川湖','晚霞落到裙摆上。'],
 park:['四个人的摩天轮','南川游乐园','可可刚想问有没有闭眼，快门就响了。']
};
const wxPhotos908=['甜品第二份半价','四把叉子','有人在等你','听见名字','等到你了','预备','长椅上的两杯水','七点四十的早餐','09 号布丁','掀锅盖','鲜虾馄饨','葱油拌面','照烧鸡肉','清晨的终点线','开学那天的桌面','运动外套'];
const shotMap908={
 common01:'f0',firstTable:'dorm',namePhoto:['f1','w4','w5','w6'],ferryDate:'f2',oldFinish:'f3',common14:'f4',
 channelStart:['f5','f6','f7','f8'],wetMarket:['d1'],secondChance:'d2',firstKey:['c1'],
 vnB03:'c2',vnA10:[null,null,'c3'],snowCard:'d3',halfBook:'d4',vnD07:'c4',
 chairTest:'d5',vnC08:'d8',friedRice:'d6',juneLive:'d7',vnC10:[null,'c5'],
 juneBrand:[null,'c8'],juneLastDoor:['c7','c6'],julyKeKitchen:'e1',augBus:'e2',
 vnAEnd:'e3',vnBEnd:'e4',vnCEnd:'e5',vnDEnd:'e6',augThirtyOne:['c0','e7','e8']
};
const eventDates908=new Map(fixed.filter(e=>e.main).map(e=>[e.id,e]));
function artKey908(id,i,pick){
 if(id?.startsWith('special-')&&pick==='叫上室友，在湖边拍一张生日照')return 'e0';
 if(!Object.hasOwn(shotMap908,id))return '';
 const slot=shotMap908[id];
 return typeof slot==='string'?slot:slot[i]||''
}
function remember908(x,e,i){
 if(!x.mobile||!artKey908(e.id,i,e.choices[i][0]))return;
 (x.mobile.shots908??={})[e.id]={date:x.date,i}
}
function pic908(key,date,time,id=''){
 let [title,where,note]=pics908[key]||[];
 if(/^w\d+$/.test(key)){
  const n=Number(key.slice(1));
  title=wxPhotos908[n];
  if(!title)return null;
  where=({4:'大学路橱窗',5:'田径场',6:'校园长椅'})[n]||'微信';
  note=({4:'她朋友一到，她就把刘海全撩上去了。',5:'发令枪响之前，若曦指尖还抵在跑道上。',6:'那杯水一直给下班来接她的人留着。'})[n]||'保存在聊天里的照片。'
 }
 if(!title)return null;
 return {key,date,time,id,title,where,note,uid:key==='e0'?key+'-'+date:key}
}
function photoRoll908(x){
 const bag=new Map(),book=new Map((x.vn?.book||[]).map(o=>[o.id,o]));
 const decisions=new Map(x.decisions.map(o=>[o.id,o]));
 const add=(key,d,t,id)=>{
  if(!key||!d||typeof d!=='string'||d>x.date)return;
  const p=pic908(key,d,t,id);
  if(p&&!bag.has(p.uid))bag.set(p.uid,p)
 };
 for(const [key,time] of [['entry','07:55'],['dusk','08:00'],['lake','08:01']])add(key,'2026-09-01',time);
 const shots=x.mobile?.shots908||{},flags=x.flags;
 for(const [id,base] of eventDates908){
  const memory=book.get(id),d=decisions.get(id),saved=shots[id];
  if(!memory&&!d&&!saved&&!x.seen[id]&&x.vn?.picks?.[id]==null)continue;
  const e=byId(id,x)||base;
  const date=saved?.date||d?.date||(typeof x.seen[id]==='string'?x.seen[id]:(memory||x.seen[id]||x.vn?.picks?.[id]!=null)?e.date:null);
  if(!date)continue;
  const i=saved?.i??memory?.i??x.vn?.picks?.[id]??(d?e.choices.findIndex(c=>c[0]===d.pick):-1);
  const time=({breakfastNote:'07:40',common08:'06:00',common10:'22:48',channelStart:'16:00'})[id]||clock[storyHour(e)];
  const key=e.oldOnly&&id==='namePhoto'?['f1','w5',''][i]:e.oldOnly&&id==='channelStart'&&i>0?'':artKey908(id,i,d?.pick);
  add(key,date,time,id);
  if(id==='namePhoto'&&(key==='f1'||flags.photoPair))add('d0',date,time,id);
  if(e.chat&&memory?.lines)for(const [,t] of memory.lines){
   if(!/^\[(照片|图片)\]/.test(t))continue;
   const n=vnPhotoCell(t);
   if(n>=0&&n!==2&&n!==3&&(n<4||n>6||id==='namePhoto'))add('w'+n,date,time,id)
  }
 }
 // Earlier releases and the June start store a few milestones only as flags.
 if(flags.foursome||flags.privatePic||flags.groupPic||flags.paperPic||flags.handsPic)add('dorm','2026-09-01','13:00','firstTable');
 if(flags.photoPair){add('f1','2026-09-02','16:00','namePhoto');add('d0','2026-09-02','16:00','namePhoto')}
 if(flags.ferry)add('f2','2026-09-05','20:00','ferryDate');
 if(x.mobile.park75)add('park',x.mobile.park75,'15:00');
 for(const o of x.decisions)if(o.id?.startsWith('special-'))add(artKey908(o.id,0,o.pick),o.date,clock[o.slot]||'12:10',o.id);
 for(const [id,rec] of Object.entries(shots))if(id.startsWith('special-'))add('e0',rec.date,'20:00',id);
 return [...bag.values()].sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time))
}
const photos908={dorm:'art/roll/dorm-655815ba7770.webp',f:'art/roll/fresh-143d114698a5.webp',d:'art/roll/daybook-9a56329fde06.webp',e:'art/roll/ending-40d44a2e72dc.webp',c:'art/roll/campus-4d2d700de410.webp',w:'art/vn/snap.webp',entry:'art/v6/id.webp',lake:lakePortrait,dusk:'art/v6/dusk.webp',park:'art/together75.webp'};
function photoAsset908(key){
 const full=photos908[key];
 if(full)return {src:full,ratio:({dorm:4/3,entry:.8,lake:9/16,dusk:16/9,park:16/9})[key]||1};
 const n=+key.slice(1),size=key[0]==='w'?4:3;
 return {src:photos908[key[0]],ratio:1,size,col:n%size,row:Math.floor(n/size)}
}
function print908(key,loading='eager'){
 const a=photoAsset908(key);
 const sheet=a.size?` style="width:${a.size*102}%;height:${a.size*102}%;left:-${1+a.col*102}%;top:-${1+a.row*102}%"`:'';
 return `<span class="print908" style="--ratio:${a.ratio}"><img alt="" loading="${loading}" decoding="async" draggable="false" src="${a.src}"${sheet}></span>`
}

// All navigation and zoom are local to the simulated phone.
let albumView908=null;
function sym908(name,size=22,filled=false){
 const d={
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  heart:'M12 21C9.3 18.6 2 14 2 8.6A5.45 5.45 0 0 1 12 5.4 5.45 5.45 0 0 1 22 8.6C22 14 14.7 18.6 12 21Z',
  notes:'M4 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z M8 2v20 M11 8h6 M11 12h4',
  info:'M12 2a10 10 0 1 0 .01 0 M12 11v5 M12 7.5v.25',
  search:'M10 2a8 8 0 1 0 .01 0 M16 16l6 6',
  zoom:'M10 2a8 8 0 1 0 .01 0 M16 16l6 6 M6 10h8 M10 6v8',
  phone:'M7 2H17Q19 2 19 4V20Q19 22 17 22H7Q5 22 5 20V4Q5 2 7 2Z M10 5h4M11 19h2',
  back:'M15 4l-8 8 8 8',next:'M9 4l8 8-8 8',x:'M6 6l12 12M6 18L18 6'
 }[name];
 return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${filled?'currentColor':'none'}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
}
function widget908(){
 const items=photoRoll908(s),last=items.find(o=>o.id&&!o.key.startsWith('w')||o.key==='park')||items.find(o=>o.key===(s.mobile.wall===0?'dusk':'lake'));
 const name=last.key==='dorm'?'306 合照':!last.id&&last.key!=='park'?'开学纪念':last.title;
 return `<button class="ipWidget" aria-label="查看${esc(name)}" onclick="openWidget908()"><span class="ipPhoto widget908">${print908(last.key)}<span><b>${esc(name)}</b><small>${yd(last.date)}</small></span></span><span class="ipLabel">照片</span></button>`
}
function openWidget908(){
 const items=photoRoll908(s),last=items.find(o=>o.id&&!o.key.startsWith('w')||o.key==='park')||items.find(o=>o.key===(s.mobile.wall===0?'dusk':'lake'));
 phOpen('album');openPic908(albumView908.items.findIndex(p=>p.uid===last.uid))
}
function phAlbum(){
 const all=photoRoll908(s);
 albumView908={all,items:all,owner:s,tab:0,liked:new Set(Array.isArray(s.mobile.liked908)?s.mobile.liked908:[])};
 return `<div id="album908">
 <div class="find908" hidden><label>${sym908('search',17)}<input type="search" aria-label="搜索照片" placeholder="标题、地点或日期" oninput="listPics908()"></label><button onclick="findPics908()">取消</button></div>
 <div class="shelf908">${grid908()}</div>
 <nav class="tabs908" aria-label="相册分类">${['图库','收藏','手记'].map((n,i)=>`<button aria-pressed="${!i}" onclick="tab908(${i})">${sym908(['grid','heart','notes'][i],19)}${n}</button>`).join('')}</nav>
 </div>`
}
function grid908(){
 const a=albumView908;
 if(a.tab===2)return `<div class="notes908"><h2>拍摄手记</h2>${vnAlbum()}${s.flags.privatePic?'<p>306 合照 · 只留寝室群</p>':s.flags.groupPic?'<p>306 合照 · 雨眠掌镜的第二张</p>':s.flags.paperPic?'<p>306 合照 · 背面写着第一印象的拍立得</p>':s.flags.handsPic?'<p>306 合照 · 新生相册里的四只手</p>':''}
 ${s.flags.photoPair?'<p>《听见名字》 · 仅课堂<br>《慢了半步》 · 私藏</p>':''}
 ${s.mobile.album.map((o,i)=>`<button class="phLine" onclick="phMemory(${i})"><span>${esc(o.label)}<small>${esc(o.caption)}</small></span><small>${md(o.date)}</small></button>`).join('')||'<p>摄影、约会、下厨和外出时，会在这里留下记录。</p>'}</div>`;
 let prev='',out='';
 a.items.forEach((p,i)=>{
  const month=p.date.slice(0,7);
  if(prev!==month){
   out+=(prev?'</div>':'')+`<h2>${month.slice(0,4)}年${+month.slice(5)}月</h2><div class="squares908">`;prev=month
  }
  out+=`<button aria-label="${md(p.date)} · ${p.title}" onclick="openPic908(${i})">${print908(p.key,i<9?'eager':'lazy')}${a.liked.has(p.uid)?sym908('heart',15,true):''}</button>`
 });
 if(!out)return `<div class="empty908">${sym908(a.query?'search':'heart',33)}<b>${a.query?'没找到照片':'还没有收藏'}</b><span>${a.query?'换个关键词试试':'打开照片，轻点爱心即可收藏'}</span></div>`;
 return out+'</div><p class="total908">'+a.items.length+' 张照片</p>'
}
function listPics908(keep=false){
 const a=albumView908,target=document.querySelector('.shelf908');
 if(!target||!a||a.owner!==s)return;
 const top=keep?target.scrollTop:0;
 a.query=document.querySelector('.find908 input')?.value.trim().toLowerCase()||'';
 a.items=a.all.filter(p=>(!a.tab||a.liked.has(p.uid))&&(!a.query||[p.title,p.where,p.date,yd(p.date),p.note].join(' ').toLowerCase().includes(a.query)));
 target.innerHTML=grid908();target.scrollTop=top
}
function findPics908(){
 if(albumView908.tab===2)tab908(0);
 const box=document.querySelector('.find908'),input=box.querySelector('input');
 box.hidden=!box.hidden;
 if(box.hidden){input.value='';listPics908()}else input.focus()
}
function tab908(i){
 albumView908.tab=i;
 const box=document.querySelector('.find908');
 box.hidden=true;box.querySelector('input').value='';
 document.querySelectorAll('.tabs908 button').forEach((b,index)=>b.setAttribute('aria-pressed',String(index===i)));
 listPics908()
}
function openPic908(index){
 const a=albumView908,phone=document.querySelector('.ip-album');
 if(!a||a.owner!==s||!a.items[index]||!phone||$('light908'))return;
 a.index=index;a.focus=document.activeElement;
 const el=a.el=document.createElement('div');
 el.id='light908';el.setAttribute('role','dialog');el.setAttribute('aria-label','查看照片');
 el.innerHTML=`<div class="lightTop908"><button aria-label="返回图库" onclick="closePic908()">${sym908('back',24)}</button><div aria-live="polite"></div><button aria-label="照片信息" onclick="details908()">${sym908('info')}</button></div>
 <div class="viewport908"><div class="slides908"></div></div>
 <div class="lightBottom908"><div class="name908"></div><div class="strip908">${a.items.map((p,i)=>`<button onclick="move908(${i})" aria-label="前往${p.title}">${print908(p.key,'lazy')}</button>`).join('')}</div>
 <nav><button aria-label="上一张" onclick="move908(albumView908.index-1)">${sym908('back',20)}</button>
 <button class="like908" onclick="love908()"></button>
 <button aria-label="放大或还原" onclick="zoomPic908()">${sym908('zoom',21)}</button>
 <button aria-label="设为手机墙纸" onclick="usePicture908()">${sym908('phone',21)}</button>
 <button aria-label="下一张" onclick="move908(albumView908.index+1)">${sym908('next',20)}</button></nav></div>
 <div class="detail908" hidden></div>`;
 phone.querySelector('.phContent').inert=phone.querySelector('.ipBar').inert=true;
 phone.append(el);el.querySelector('button').focus({preventScroll:true});
 interact908(a);showPic908()
}
function currentPic908(){return albumView908.items[albumView908.index]}
function showPic908(){
 const a=albumView908,el=a.el,p=currentPic908(),sel=q=>el.querySelector(q);
 clearTimeout(a.tap);a.tap=0;
 a.zoom=1;a.x=a.y=0;
 const slide=sel('.slides908');
 slide.style.transition='none';slide.style.transform='';
 slide.innerHTML=[-1,0,1].map(k=>{
  const o=a.items[a.index+k];return o?`<div style="left:${k*100}%" class="slide908 ${k?'':'now908'}"${k?' aria-hidden="true"':' role="img" aria-label="'+p.title+'"'}>${print908(o.key)}</div>`:''
 }).join('');
 sel('.lightTop908 div').innerHTML=`<b>${yd(p.date)}</b><small>${p.time}</small>`;
 sel('.name908').textContent=p.title;
 const strip=sel('.strip908'),b=strip.children[a.index];
 strip.querySelector('[aria-current]')?.removeAttribute('aria-current');
 b.setAttribute('aria-current','true');strip.scrollLeft=b.offsetLeft-(strip.clientWidth-b.offsetWidth)/2;
 sel('nav button:first-child').disabled=!a.index;sel('nav button:last-child').disabled=a.index===a.items.length-1;
 markHeart908();details908(false)
}
function move908(i){
 const a=albumView908;
 if(!a?.el?.isConnected||!a.items[i]||a.index===i)return;
 a.index=i;showPic908();sfx908('swipe')
}
function markHeart908(){
 const a=albumView908,b=a.el.querySelector('.like908'),yes=a.liked.has(currentPic908().uid);
 b.setAttribute('aria-label',yes?'取消收藏':'收藏照片');b.setAttribute('aria-pressed',String(yes));b.innerHTML=sym908('heart',22,yes)
}
function love908(){
 const a=albumView908,p=currentPic908();
 if(a.liked.has(p.uid))a.liked.delete(p.uid);else a.liked.add(p.uid);
 s.mobile.liked908=[...a.liked];markHeart908();
 if(!put('auto',s))toast('未能保存收藏，请检查存储空间')
}
function details908(open){
 const p=currentPic908(),sheet=$('light908').querySelector('.detail908');
 if(open===undefined)open=sheet.hidden;
 sheet.hidden=!open;
 if(open){
  $('light908').classList.remove('bare908');
  sheet.innerHTML=`<button aria-label="收起信息" onclick="details908(false)">${sym908('x',17)}</button><b>${esc(p.title)}</b><small>${esc(yd(p.date))}　${esc(p.time)}</small><p>${esc(p.note)}</p><span>${icon('pin',15)} ${esc(p.where)}</span>`
 }
}
function usePicture908(){
 const p=currentPic908();
 if(p.key==='lake'||p.key==='dusk')return phWall(p.key==='lake'?1:0);
 s.mobile.wallpaper908=p.uid;phOpen('home',undefined,true)
}
function closePic908(){
 const a=albumView908;if(!a?.el?.isConnected)return;
 clearTimeout(a.tap);a.el.remove();a.el=null;
 document.querySelectorAll('.ip-album .ipBar,.ip-album .phContent').forEach(n=>n.inert=false);
 listPics908(true);
 const buttons=document.querySelectorAll('.squares908 button');
 const active=buttons[Math.min(a.index,buttons.length-1)];
 active?.focus({preventScroll:true});
 active?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function wallPic908(){
 return s.mobile.wallpaper908?photoRoll908(s).find(o=>o.uid===s.mobile.wallpaper908):null
}
function zoomPic908(){
 const a=albumView908;a.zoom=a.zoom>1?1:2.4;a.x=a.y=0;position908(a)
}
function position908(a){
 const pic=a.el.querySelector('.now908 .print908'),pane=a.el.querySelector('.viewport908');
 const dx=Math.max(0,(pic.offsetWidth*a.zoom-pane.clientWidth)/2),dy=Math.max(0,(pic.offsetHeight*a.zoom-pane.clientHeight)/2);
 a.x=clamp(a.x,-dx,dx);a.y=clamp(a.y,-dy,dy);
 pic.style.transform=`translate3d(${a.x}px,${a.y}px,0) scale(${a.zoom})`
}
function interact908(a){
 const el=a.el,v=el.querySelector('.viewport908'),stage=v.firstElementChild,touches=new Map();
 const dist=()=>{const [p,q]=touches.values();return Math.hypot(p.clientX-q.clientX,p.clientY-q.clientY)};
 let origin,pinch,swiping;
 // Only the image surface owns the gesture. Keep a fling from eating the next button tap.
 v.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
 v.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  v.setPointerCapture(e.pointerId);touches.set(e.pointerId,e);
  if(touches.size===2){
   clearTimeout(a.tap);a.tap=0;pinch=a.zoom/Math.max(1,dist());stage.style.transform='';return
  }
  origin={x:e.clientX,y:e.clientY,left:a.x,top:a.y,time:performance.now()};
  swiping=false;stage.style.transition='none'
 });
 v.addEventListener('pointermove',e=>{
  if(!touches.has(e.pointerId))return;
  touches.set(e.pointerId,e);
  if(pinch){if(touches.size===2){a.zoom=clamp(pinch*dist(),1,4);position908(a)}return}
  if(!origin)return;
  const dx=e.clientX-origin.x,dy=e.clientY-origin.y;
  if(Math.hypot(dx,dy)>7){clearTimeout(a.tap);a.tap=0;swiping=true}
  if(a.zoom>1){a.x=origin.left+dx;a.y=origin.top+dy;position908(a)}
  else if(swiping&&Math.abs(dx)>Math.abs(dy)){
   const edge=!a.items[a.index-Math.sign(dx)];stage.style.transform='translateX('+(edge?dx*.2:dx)+'px)'
  }
 });
 function finish(e){
  if(!touches.delete(e.pointerId))return;
  if(touches.size)return;
  if(pinch){pinch=0;origin=null;return}
  const start=origin;origin=null;
  if(!start)return;
  const dx=e.clientX-start.x,dy=e.clientY-start.y,change=Math.abs(dx)>Math.abs(dy);
  const end=e.type==='pointerup',moved=swiping||Math.hypot(dx,dy)>8;
  const go=end&&a.zoom===1&&change&&Math.abs(dx)>Math.min(v.clientWidth*.2,performance.now()-start.time<210?23:60)?a.index-Math.sign(dx):-1;
  if(go>=0&&a.items[go]){
   const dest=go>a.index?-100:100;move908(go);
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const left=dx/v.clientWidth*100-dest;
    stage.animate?.([{transform:'translateX('+left+'%)'},{transform:'translateX(0)'}],{duration:175,easing:'ease-out'})
   }
   return
  }
  stage.style.transition='transform .18s ease-out';stage.style.transform='';
  if(!end)return;
  if(!moved){
   if(!el.querySelector('.detail908').hidden)return details908(false);
   if(a.tap){clearTimeout(a.tap);a.tap=0;zoomPic908()}
   else a.tap=setTimeout(()=>{a.tap=0;el.classList.toggle('bare908')},220)
  }else if(a.zoom===1&&!change&&Math.abs(dy)>44){
   if(dy<0)details908(true);
   else if(!el.querySelector('.detail908').hidden)details908(false);else closePic908()
  }
 }
 v.addEventListener('pointerup',finish);v.addEventListener('pointercancel',finish)
}
document.addEventListener('keydown',e=>{
 const a=albumView908;
 if(e.defaultPrevented||!a?.el?.isConnected||dlg.open||a.owner!==s)return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  e.preventDefault();move908(a.index+(e.key==='ArrowLeft'?-1:1))
 }else if(e.key==='Escape'){
  e.preventDefault();
  if(!a.el.querySelector('.detail908').hidden)details908(false);else closePic908()
 }
},true);

// The shot belongs to a script cue, not to the date or a random roll.
function photoCue908(r,t){
 if(r.e.id==='firstTable'&&t.includes('咔嚓'))return 'dorm';
 if(r.e.id==='channelStart'&&t.includes('快门响了')&&!r.e.oldOnly)return 'f6';
 if(r.e.id==='augThirtyOne'&&r.done&&r.pick908===0&&r.at===r.lines.length-1)return 'c0';
 return ''
}
function preloadShot908(e){
 if(e.id!=='firstTable')return;
 const img=new Image();img.src=photos908.dorm
}
function endShot908(r){
 const shot=r?.shot908;if(!shot)return;
 clearTimeout(shot.timer);clearTimeout(shot.next);
 shot.node.remove();r.shot908=null
}
function skipShot908(r){
 const shot=r.shot908;if(!shot)return;
 if(!shot.frozen)return shot.freeze();
 endShot908(r);
 if(r.preview){closeModal();return}
 vnComplete(r)
}
function snap908(r,key){
 if(!key||r.shown908===key)return false;
 r.shown908=key;
 const node=document.createElement('button'),p=pic908(key,r.e.date,clock[storyHour(r.e)]);
 node.className='viewfinder908';node.type='button';
 node.setAttribute('aria-label',p.title+'，轻点继续');
 const resumed=!r.preview&&!r.replay&&key==='dorm'&&!!s.mobile.shots908?.firstTable;
 const short=key==='f6',delay=r.reduced||resumed?0:short?450:1900;
 if(resumed)node.classList.add('resumed908');
 const shot=r.shot908={node};
 node.innerHTML=`<div class="shotDate908">${sym908('grid',15)} ${p.where}<time>${yd(p.date)}</time></div>
 <div class="cameraField908"><div class="negative908">${print908(key)}<div class="cameraLines908"><i></i>${short?'':'<strong>3</strong><strong>2</strong><strong>1</strong>'}</div><i class="exposure908"></i></div></div>
 <div class="shotFoot908"><span class="click908"><i></i></span><span class="caption908"><b>${p.title}</b><small>${r.preview?'轻点查看手机照片':r.replay?'轻点继续':'已存入「照片」　轻点继续'}</small></span></div>`;
 node.onclick=event=>{event.stopPropagation();skipShot908(r)};
 r.node.append(node);
 node.focus({preventScroll:true});
 if(!resumed)sfx908.arm();
 shot.freeze=()=>{
  if(r.shot908!==shot||!node.isConnected||shot.frozen)return;
  clearTimeout(shot.timer);shot.frozen=true;
  if(!resumed)sfx908('shutter');
  node.classList.add('frozen908');
  if(!resumed&&!r.preview&&!r.done&&!r.replay&&r.e.id==='firstTable'){
   // Preserve the original even when the player closes before choosing who sees it.
   (s.mobile.shots908??={}).firstTable={date:s.date};
   if(s.vn)s.vn.cursor={id:r.e.id,at:r.at};
   put('auto',s)
  }
  if(r.auto)shot.next=setTimeout(()=>{if(r.shot908===shot&&vnSession===r)skipShot908(r)},1550)
 };
 if(delay)shot.timer=setTimeout(shot.freeze,delay);else shot.freeze();
 return true
}
function storyPhoto908(e,i,pick){
 const key=e.oldOnly&&e.id==='namePhoto'?['f1','w5',''][i]:e.oldOnly&&e.id==='channelStart'&&i>0?'':artKey908(e.id,i,pick);
 if(!key)return '';
 const title=pic908(key,e.date).title;
 return `<button class="shotCard908" onclick="enlargeShot908(this)" aria-label="查看${title}"><span>${print908(key)}</span><span><b>${title}</b><small>已存入「照片」</small></span>${sym908('next',16)}</button>`
}
function enlargeShot908(b){
 if(!dlg.open||dlg.querySelector('.largeShot908'))return;
 const el=document.createElement('button');el.className='largeShot908 vnZoom';el.setAttribute('aria-label','收起照片');
 el.append(b.querySelector('.print908').cloneNode(true));el.onclick=()=>{el.remove();b.focus({preventScroll:true})};
 (b.closest('.vnScreen')||dlg).append(el);el.focus({preventScroll:true})
}
function previewShot908(){
 s=init(false);simulate(s,'2026-09-02',true);
 onTitle=false;phOpen('album');
 dlg.className='vnDlg';dlg.innerHTML='<section class="vnScreen" aria-label="四个人的第一张合照"></section>';dlg.showModal();
 const r={node:dlg.firstElementChild,e:byId('firstTable',s),preview:true,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};
 snap908(r,'dorm');dlg.addEventListener('close',()=>endShot908(r),{once:true})
}

function park75(){modal('四个人的摩天轮',`<div class="stack"><img class="rhPortrait" alt="四位室友在摩天轮下的合影" src="art/together75.webp"><small>${yd(s.mobile.park75)} · 南川游乐园</small><p>雨眠说，只剩一张底片了。可可刚想问「我闭眼了吗」，快门就响了。</p></div>`,true)}
function phMemory(i){
 const o=s.mobile.album[i],l=s.logs.find(x=>x.date===o.date);
 modal(o.label,`<div class="stack"><b>${yd(o.date)}</b>${o.key==='trip'&&o.spot==='park'?'<img class="rhPortrait" src="art/together75.webp" alt="306 出游合影">':''}<p>${esc(o.caption)}</p>${l?dayHTML(l):'<small>这一天的手帐已归档。</small>'}</div>`)
}
function phMemo(){
 return `<div class="phWhite stack"><h2>${md(s.date)} · 随手记</h2>
 <textarea id="phNote" class="form" maxlength="220" rows="5" placeholder="把今天不想忘的事写下来。">${esc(s.memo)}</textarea>
 <button class="btn main" onclick="phSaveNote()">保存到今天的手帐</button>
 <small>推进到明天后，今天的随手记会自动归档。</small>
 ${s.logs.filter(l=>l.memo).slice(-15).reverse().map(l=>`<div><small>${yd(l.date)}</small><p>${esc(l.memo)}</p></div>`).join('')}</div>`
}
function phSaveNote(){s.memo=$('phNote').value.trim().replace(/[<>]/g,'').slice(0,220);draw();toast(s.memo?'已保存':'已清空今天的随手记')}


;
// Long-term habits live under Attributes.
const grSymbols={home:'home',sweet:'cup',food:'food',photo:'album',study:'book',love:'heart',social:'people',sport:'zap',work:'film',care:'star'};

function growthPanel(){
 const g=s.growth;
 const ids=growthIds.filter(id=>g.active[id]);
 return `<section class="panel stack grPanel">
 <div class="row">${title('star','自主成长')}<button class="btn light" onclick="growthRecord()">成长记录</button></div>
 ${ids.length?`<div class="grTraits" role="group" aria-label="日常习惯">${ids.map(id=>`<button class="grOne" onclick="traitOpen('${id}')">${icon(grSymbols[id],16)}${traitDefs[id].name}</button>`).join('')}</div>`:''}
 <div class="row"><span>自主建议</span><button class="btn ${g.auto?'light':''}" role="switch" aria-checked="${!!g.auto}" onclick="toggleInstinct()">${g.auto?'已开启':'已关闭'}</button></div>
 <small>${heroNick(s)}会按习惯安排空闲时间，托管时也会参考自己的喜好。手动安排优先，关闭后仍记录习惯。</small>
 </section>`
}
function toggleInstinct(){s.growth.auto=!s.growth.auto;draw();toast(s.growth.auto?heroNick(s)+'会参考自己的习惯':'已关闭自主建议，保留今天的安排')}
function traitOpen(id){
 if(!s.growth.active[id])return;
 const t=traitDefs[id];
 modal(t.name,`<div class="stack"><div class="msg">「${t.voice}」</div><p>${t.desc}</p></div>`)
}
const oldStatKeys802={专业能力:'major',新闻采编:'major',视频制作:'edit',美食品鉴:'taste',镜头表现:'camera',商业谈判:'biz',服装模特:'model'};
const oldStatPattern802=new RegExp(Object.keys(oldStatKeys802).join('|'),'g');
function pastNote78(text){
 if(typeof text!=='string')return '';
 if(/^「[^」]+」已经过半，手帐里画了 \d+ 颗星。$/.test(text))return '';
 return ringNote9(text).replace(/精力[ +−\-0-9.]+[， ]?/g,'').replace(/，?今晚精力少恢复 18，压力多 8。/g,'').replace(/，精力少恢复 \d+ 点/g,'').replace(oldStatPattern802,name=>statLabels[oldStatKeys802[name]]).replace(/学业(?= [0-9+−])/g,'智力').replace(/^心愿成真「[^」]+」 /,'')
}
function growthRecord(){
 modal('成长记录',`<div class="stack">${s.growth.history.map(h=>`<div class="grRecord"><small>${yd(h.date)}</small><div>${esc(pastNote78(h.text))}</div></div>`).join('')||'<p>养成新习惯后，可以在这里回顾它带来的变化。</p>'}</div>`)
}

// A read-only viewer. Only the new-game confirmation supplies an onFinish callback.
let introActive=null;
const openingScenes=[
 {id:'sun',ms:4600,lines:['九月的阳光有些刺眼。'],art:'阳光穿过树叶，知晴抬手遮了一下眼睛。'},
 {id:'arrival',ms:5400,lines:['夏知晴拖着一只米白色行李箱，','第一次走进大学校园。'],art:'行李箱的轮子碾过树影，知晴走进爬满绿藤的拱门。'},
 {id:'school',ms:4600,lines:['高中三年，','她一直是学校里公认的校花。'],art:'回忆里，知晴抱着课本和同学说笑着走过走廊。'},
 {id:'race',ms:6100,lines:['还有人偷偷把她运动会上的照片发到了网上，','收获了几万点赞。'],art:'跑道边，扎着马尾的知晴回头笑了，照片下面的红心越来越多。'},
 {id:'lake',ms:5200,lines:['她倒是挺期待大学生活的。'],art:'回到南川，知晴倚着栏杆，望向波光粼粼的湖面。'}
];
const introPauseIcon='<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6 4v10m6-10v10"/></svg>';
function introTile(n,cls=''){
 return '<div class="opTile opTile'+n+' '+cls+'" aria-hidden="true"><i></i></div>'
}
function introGlints(){
 return '<div class="opAir" aria-hidden="true">'+[[8,78],[29,54],[52,86],[65,5],[87,69],[78,26],[5,37],[31,16],[48,72],[92,85],[17,27],[64,51]].map(([x,y],k)=>
 '<i style="left:'+x+'%;top:'+y+'%;--lag:'+(-k*.41)+'s;--size:'+(6+k%4*4)+'px"></i>').join('')+'</div>'
}
function introPicture(i){
 if(i===2)return '<div class="opGhost">'+introTile(4)+'</div><div class="opPrint opSchool">'+introTile(4)+'<span class="opTape"></span></div>';
 if(i===3)return '<div class="opGhost">'+introTile(5)+'</div><div class="opPrint opRace">'+introTile(5)+
  '<div aria-hidden="true" class="opSocial">'+icon('heart',24)+'<span class="opCount"><span>'+
  ['18','104','238','567','1,326','3,501','6,712','9,680','1.5 万','2.4 万','3.6 万'].map(x=>'<b>'+x+'</b>').join('')+
  '</span></span>'+icon('bubble',22)+icon('send',21)+'</div><div class="opFlash"></div></div>'+
  '<div class="opHearts" aria-hidden="true">'+Array.from({length:8},(_,k)=>'<i style="--order:'+k+';--side:'+[-36,34,5,-17,52,22,-48,0][k]+'px">'+icon('heart',24+k%3*8)+'</i>').join('')+'</div>';
 const k=i===4?6:i*2;
 return '<div class="opFirst">'+introTile(k)+(i===0?'<span class="opGlare"></span>':'')+'</div>'+
  '<div class="opSecond">'+introTile(k+1)+'</div>'+introGlints()+
  (i===4?'<div aria-hidden="true" class="opSignature"><img src="art/v6/title.webp" alt=""></div>':'')
}
// The reading clock only runs when this spread is visible. Late callbacks
// are discarded on skip, manual page changes and immediate replays.
function prepareSpread(a,i){
 const host=$('opening'),stage=$('opStage'),ticket=++a.ticket;
 clearTimeout(a.grace);
 a.buffering=true;
 host.classList.add('opBuffering');
 stage.classList.remove('opUnavailable');
 const pic=new Image();
 function done(ok){
  if(a!==introActive||ticket!==a.ticket||!a.buffering)return;
  clearTimeout(a.grace);
  a.buffering=false;
  host.classList.remove('opBuffering');
  stage.classList.toggle('opUnavailable',!ok);
  introSchedule()
 }
 a.grace=setTimeout(()=>done(false),12000);
 pic.onload=()=>{
  if(a===introActive&&a.ticket===ticket)stage.classList.remove('opUnavailable');
  done(true)
 };
 pic.onerror=()=>done(false);
 pic.src=i<2?'art/v6/arrival.webp':'art/v6/memories.webp';
 if(pic.complete&&pic.naturalWidth)done(true)
}
function introRender(){
 const a=introActive, i=a.index, scene=openingScenes[i];
 clearTimeout(a.timer);
 a.remaining=scene.ms;
 const stage=$('opStage');
 // Manual page turns while paused show a complete page. Resume without replaying its entrance.
 stage.classList.toggle('opStill',a.paused);
 stage.classList.remove('opReading');
 stage.innerHTML='<div class="opSheet op-'+scene.id+'" style="--opTime:'+scene.ms+'ms">'+
  '<div class="opArt" role="img" aria-label="'+esc(heroLine(a,scene.art))+'">'+introPicture(i)+'</div>'+
  '<div class="opLines">'+scene.lines.map((t,j)=>'<p class="opCap opCap'+j+'">'+esc(heroLine(a,t))+'</p>').join('')+'</div></div>';
 $('opSteps').innerHTML=openingScenes.map((item,k)=>'<button type="button" onclick="introGo('+k+')" aria-label="第 '+(k+1)+' 幕" '+(i===k?'aria-current="step"':'')+' class="'+(i>k?'opDone':i===k?'opCurrent':'')+'"><i style="--opTime:'+scene.ms+'ms"></i></button>').join('');
 $('opPrev').disabled=i===0;
 $('opNext').textContent=i===openingScenes.length-1?(a.replay?'结束回看':'进入校园'):'下一幕';
 $('opPage').textContent='0'+(i+1)+' / 05';
 prepareSpread(a,i);
 if(a.buffering)introSchedule()
}
function introSchedule(){
 const a=introActive;
 if(!a)return;
 clearTimeout(a.timer);
 $('opening').classList.toggle('opPaused',a.paused);
 $('opPause').innerHTML=a.paused?icon('play',17)+'继续':introPauseIcon+'暂停';
 if(!a.paused&&!a.buffering){
  a.since=performance.now();
  const k=a.index;
  a.timer=setTimeout(()=>{if(a===introActive&&!a.paused&&k===a.index)introNext()},a.remaining);
 }
}
function introGo(i){
 if(!introActive||!openingScenes[i])return;
 introActive.index=i;introRender()
}
function introPause(){
 const a=introActive;if(!a)return;
 if(!a.paused&&!a.buffering)a.remaining=Math.max(1,a.remaining-performance.now()+a.since);
 a.paused=!a.paused;
 // A pause on the first frame of a cut must never leave an empty page.
 if(a.paused&&!a.autoResume)$('opStage').classList.add('opReading');
 introSchedule()
}
function introNext(){
 if(!introActive)return;
 if(introActive.index+1===openingScenes.length)return introEnd();
 introGo(introActive.index+1)
}
function introPrev(){if(introActive)introGo(introActive.index-1)}
function introEnd(){
 const a=introActive;if(!a)return;
 clearTimeout(a.timer);clearTimeout(a.grace);introActive=null;
 $('opening').classList.remove('opBuffering');
 const op=$('opening');op.hidden=true;op.innerHTML='';
 document.body.classList.toggle('opShowing',false);
 $('root').inert=false;
 if(a.replay){$('introReplay')?.focus({preventScroll:true});return}
 a.onFinish?.()
}
function playIntro(replay=true,onFinish=null,identity=s.identity){
 if(introActive||!onTitle)return;
 closeModal();
 const op=$('opening');
 introActive={identity,index:0,ticket:0,replay,onFinish,paused:!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,timer:null};
 $('root').inert=true;
 document.body.classList.toggle('opShowing',true);
 op.hidden=false;
 op.innerHTML='<div class="opLayout"><div class="opHead"><span class="opBrand">'+logo+'南川日记</span><span class="opChapter">序章</span><span id="opPage"></span>'+
 '<button class="opSkip" onclick="introEnd()">'+(replay?'返回标题':'跳过片头')+'</button></div>'+
 '<div class="opStage" id="opStage" aria-live="polite" aria-atomic="true" onclick="introNext()"></div>'+
 '<div class="opControls"><button id="opPause" onclick="introPause()"></button><div id="opSteps" role="group" aria-label="片头进度"></div>'+
 '<button id="opPrev" onclick="introPrev()">上一幕</button><button id="opNext" onclick="introNext()">下一幕</button></div></div>';
 introRender();op.focus({preventScroll:true})
}
document.addEventListener('keydown',e=>{
 if(!introActive||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
 if(e.key==='Escape')introEnd();
 else if(e.key==='ArrowRight')introNext();
 else if(e.key==='ArrowLeft')introPrev();
 else if(e.key===' '&&e.target?.tagName!=='BUTTON')introPause();
 else return;
 e.preventDefault()
});
document.addEventListener('visibilitychange',()=>{
 const a=introActive;if(!a)return;
 if(document.hidden&&!a.paused){a.autoResume=true;introPause()}
 else if(!document.hidden&&a.autoResume){a.autoResume=false;introPause()}
});

;
// Playback state lives in the save. Only the current dialog and its callbacks are ephemeral.
let gate5=null;
function scheduleCampus(){
 gate5=null;
 const guide=guidePhase(s);
 if(guide==='meeting')return goDay();
 if(guide==='courses')return guideShow();
 if(s.flow?.offer)return askMoment5();
 campusPanel()
}
function campusChanged(){
 const gate=gate5;gate5=null;
 syncCampusPlan(s);closeModal();draw();
 if(gate&&gate.state===s&&gate.date===s.date&&!campusNeeds(s)){
  if(gate.resume)return runTo(gate.until,false,gate.animate);
 }
 if(!gate&&s.vn&&s.date==='2026-09-01'&&!s.seen.common01&&!s.pending&&!s.flow&&!campusNeeds(s))return goDay();
 toast('课表已更新，点固定安排可以请假或改约')
}
function timetableEntry(){
 if(guidePhase(s)==='meeting')return '<button class="termLink" onclick="goDay()">'+icon('book',17)+'<span>继续报到</span><small>在 306 和室友一起选课</small>'+icon('right',15)+'</button>';
 const need=campusNeeds(s);
 return `<button class="termLink ${need?'newTerm':''}" onclick="scheduleCampus()">${icon('book',17)}<span>${need?'学期选课':'我的课表'}</span><small>${esc(campusLabel(s))}</small>${icon('right',15)}</button>`
}
function termNotice(from,d){
 return s.logs.filter(l=>l.date>=from&&l.date<=d&&l.termReport).map(l=>`<button class="termLink" onclick="campusPanel('history')">${icon('book',18)}<span>学期结算</span><small>${esc(l.termReport)}</small>${icon('right',16)}</button>`).join('')
}
function planName(p,i){
 if(s.vn?.booked&&s.date==='2026-09-23'&&p===s.plan[i]&&s.vn.slot===i)return vnDays[s.vn.tryKey];
 if(!p)return '自由活动';
 if(!p.fixed&&i===5&&p.id==='idle75')return '夜间安排';
 if(i===5&&!p.fixed&&!p.text&&kind76(p.id)>=0){
  if(kind76(p.id)===0&&Object.hasOwn(people,p.who78))return (p.id==='night75Call'?'致电':'夜聊')+' · '+people[p.who78];
  return p.id==='night75Call'?'打电话':nightTitles76[kind76(p.id)]
 }
 if(!p.fixed&&(p.infill||p.id==='sunrise'||p.id==='pause')&&(i===0||i===2))return i===0?'起床与早餐':'午餐与午休';
 if(p.fixed&&!['skip','leave'].includes(p.mode))return p.fixed.name+(p.project813?' · '+p.project813:'');
 return p.text||acts[p.id]?.[0]||'新生报到'
}
function modeName(p){
 if(p.mode&&p.mode!=='attend')return p.mode==='skip'&&p.fixed?.kind!=='club'?'逃课':schoolModes[p.mode];
 return {required:'主修',elective:'选修',club:'社团'}[p.fixed?.kind]||''
}
function fixedSlotDialog(i){
 return pickerAttendance(s.date,i)
}
function restoreSpare(i){
 const p=s.plan[i];if(!canEditSlot(s,i)||!p.fixed||!p.spare)return;
 if(!allowed(s,p.spare.id,i))return toast(lockHint(s,p.spare.id)||'原安排暂时不可用，请另选活动');
 s.plan[i]=changeAttendance(p,'leave',p.spare);closeModal();draw()
}
function markSchedule(i,mode){
 const p=s.plan[i];if(!p?.fixed||!canEditSlot(s,i))return;
 if(mode==='leave'||mode==='skip')return slotDialog(i,'',mode);
 s.plan[i]=changeAttendance(p,mode);if(p.project813)s.plan[i].project813=p.project813;closeModal();draw()
}
function pickSlot(i,k,t='',mode=''){
 if(!dayPlanOK9(s,k,i)||!allowed(s,k,i)||!canEditSlot(s,i))return false;
 if(page===0&&s.flow&&(runExtra821(s.flow)??s.flow.i)===i&&eating827.has(k)&&isFull(s))return rejectFood827();
 const old=s.plan[i],act={id:k,manual:true,text:projectText813(t)};
 if(old.fixed&&!['leave','skip'].includes(mode)){fixedSlotDialog(i);return false}
 s.plan[i]=old.fixed?changeAttendance(old,mode,act):act;
 if(i===3&&['plan','ready'].includes(guidePhase(s))){s.vn.guide.step='ready';draw();guideShow();return true}
 closeModal();draw();return true
}
function slotDialog(i,g='',mode=''){
 adoptJobs813(s);
 return pickerChoices(s.date,i,g,mode)
}
function customSlot(i,mode='',g=''){
 return pickerCustom(s.date,i,mode,g)
}
function availableFor(k,i){return i!==0&&i!==2&&canEditSlot(s,i)&&!s.plan[i].fixed&&allowed(s,k,i)}
function invite(k){
 if(!wxReady(s,k))return toast('加上室友微信后就可以约见了');
 if(!Object.hasOwn(people,k))return;
 const a={zhou:s.flags.met?'date':'club',ke:'cafe',mian:'talk',ruo:'walk',su:'model',wang:'class'}[k];
 widen821(s);
 const indexes=dayPeriods821(s.date).filter(i=>availableFor(a,i));
 const reason=indexes.length?'':lockHint(s,a);
 if(reason)return modal(people[k],`<div class="stack"><b>${esc(acts[a][0])}</b><div>${esc(reason)}</div><button class="btn" onclick="gotoPage(8)">查看日程</button></div>`);
 modal(people[k],`<div class="stack"><b>${acts[a][0]}${acts[a][2]?' · '+yuan(acts[a][2]):''}</b>
 <small>${indexes.length?'选一个空闲时段，替换原来的安排。':'没有合适的空档，可以先在「日程」调整课表或处理临时事件。'}</small>
 ${indexes.map(i=>`<button class="btn" onclick="meetToday('${k}','${a}',${i})">${boardLabel821(s.date,i)} · ${esc(planName(s.plan[i],i))}</button>`).join('')}</div>`)
}
function meetToday(k,a,i){
 if(!availableFor(a,i)||!Object.hasOwn(people,k))return;
 const label={su:'和雨桐试拍新装',wang:'和王老师讨论作业'}[k];
 s.plan[i]={id:a,text:label||'',manual:true,meet:k};
 gotoPage(0);toast('已安排今天'+boardLabel821(s.date,i)+'的见面')
}
function planFuture(d){
 adoptJobs813(s);
 if(d<=s.date||d>weekLimit())return;
 modal(md(d)+' · '+week(d),`<div class="stack">${slots75(d)}<small>早餐和午休自动进行。点上方时段单独安排，课表优先。</small>
 ${s.planned?.[d]?`<button class="btn light" onclick="clearDay75('${d}')">清除当天预排</button>`:''}</div>`)
}
function clearDay75(d){
 if(d<=s.date||d>weekLimit()||!s.planned?.[d])return;
 ask('清除 '+md(d)+' 的预排？','当天的自选安排和夜间安排都会清除，课表和剧情不变。',()=>{delete s.planned[d];closeModal();draw()})
}
function routineDraft(){
 const board=page===8,d=board?weekFocus:s.date,ctx=pickerState(d);
 return weekPlan(d).map((p,i)=>{
  if(board&&!periods821.includes(i))return s.routine?.[i]||empty75(i);
  const a=cleanPlan(p,i);
  if(!a.meet&&!a.trip&&!p.trip&&i!==0&&i!==2&&!lockedStory(s,d,i)&&!(d===s.date&&s.noon&&i<3)&&dayPlanOK9(ctx,a.id,i)&&allowed(ctx,a.id,i))
   return {id:a.id,...(a.text?{text:a.text}:{})};
  return {id:naturalSlots[i]}
 })
}
function routineDialog(){
 const rows=routineDraft(),board=page===8,indices=board?dayPeriods821(weekFocus):order821(s.date);
 modal('日程模板',`<div class="stack"><p>按${board?md(weekFocus):'今天'}的安排生成。只重复自选项目，课表优先。邀约与请假不重复。${rows.some(p=>p?.id==='martShift')?'便利店兼职仅在周一至周五重复。':''}</p>${indices.map(i=>`<div class="row"><small>${label821(i)}</small><b>${esc(planName(rows[i],i))}</b></div>`).join('')}
 <button class="btn main" onclick="repeatPlan(true)">${s.routine?'用这份安排替换模板':'重复这份安排'}</button><button class="btn" onclick="repeatPlan(false)">恢复自由活动</button></div>`)
}
function repeatPlan(t){
 widen821(s);
 if(t)s.routine=routineDraft();
 else{
  s.routine=page===8&&s.routine?.[5]?.id&&s.routine[5].id!=='idle75'?s.routine.map((p,i)=>periods821.includes(i)?empty75(i):p):null;
  const next=suggest(s);
  s.plan=next.map((p,i)=>{
   const old=s.plan[i],booked=s.planned?.[s.date]?.[i]&&!s.planned[s.date][i].autoFill;
   return (page===8&&!periods821.includes(i))||slotDone(s,i)||s.flow?.offer||old.manual||old.fixed||booked||(!old.repeat&&(old.meet||old.text))?old:p
  })
 }
 draw();closeModal();toast(t?'已套用模板':'已恢复自由活动')
}

function goDay(){
 const d=s.journey?.until>=s.date?s.journey.until:s.date;
 runTo(d,false,d===s.date&&!s.journey?.fast)
}
let advancingBatch=false;
async function playBatch(state,steps,total){
 // Keep the last completed autosave and the pre-trip backup untouched while
 // running. The modal prevents concurrent input between complete game days.
 advancingBatch=true;
 const panel=document.createElement('dialog');
 panel.className='dialog';
 panel.setAttribute('aria-label','正在快进');
 panel.innerHTML='<div class="dcontent"><h2>正在快进</h2><p role="status"></p><progress style="width:100%"></progress></div>';
 panel.addEventListener('cancel',e=>e.preventDefault());
 const label=panel.querySelector('p'),bar=panel.querySelector('progress');
 bar.max=total;
 bar.value=0;
 label.textContent=yd(state.date);
 try{
  document.body.appendChild(panel);
  panel.showModal();
  for(;;){
   await new Promise(resolve=>requestAnimationFrame(resolve));
   if(s!==state||onTitle||clearing802)return null;
   const deadline=performance.now()+8;
   let step;
   do{
    step=steps.next();
    if(step.done)return step.value
   }while(performance.now()<deadline);
   bar.value=step.value;
   label.textContent=yd(state.date)+' · '+step.value+' / '+total+' 天'
  }
 }finally{
  advancingBatch=false;
  panel.remove()
 }
}
function runTo(d,auto,animate=d===s.date&&!auto,fastForward=false){
 if(advancingBatch)return;
 if(pendingDuet906(s.flow?.log)){gotoPage(0);return}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<s.date||d>shift(s.date,364))return;
 const total=1+(utc(d)-utc(s.date))/DAY;
 const batch=auto&&!animate&&total>=14&&typeof requestAnimationFrame==='function'&&typeof HTMLDialogElement!=='undefined';
 const rollback=batch?copy(s):null;
 page=0;
 if(s.journey?.start==null||s.journey.until!==d)s.journey={start:s.date,until:d};
 s.journey.fast=!animate;
 if(fastForward||d>s.date)s.journey.batch75=true;
 const start=s.journey.start;
 const args=[s,d,auto,animate,!s.journey.batch75];
 if(batch){
  closeModal();
  return playBatch(s,simulationDays(...args),total).then(result=>{
   if(result)completeSchedule(result,start,d,animate)
  },error=>{
   console.error('Fast forward interrupted',error);
   // Restore the in-memory snapshot even if persistent storage was unavailable.
   if(!clearing802&&s===args[0]){
    s=rollback;
    ensureLife(s);
    gotoPage(0);
    toast('快进未完成，已恢复至快进前的进度')
   }
  })
 }
 return completeSchedule(simulate(...args),start,d,animate)
}
function completeSchedule(r,start,d,animate){
 cal=null;
 if(r.dad825){draw();return dadScene825(true)}
 if(r.choose75===5||r.choose75===6||r.frame?.i===5&&s.flow?.log.night76&&!s.journey.batch75){
  closeModal();s.flow.wait75=s.flow.i;draw();window.scrollTo(0,0);return
 }
 if(r.choose75!=null){draw();return open75(r.choose75)}
 if(r.guide){draw();return guideShow()}
 if(r.tutorial){draw();return wxTutorial()}
 if(r.enroll){draw();gate5={state:s,date:s.date,until:d,animate,resume:d>s.date};campusPanel();return}
 if(r.event){draw();story(d);return}
 if(r.offer){draw();askMoment5();return}
 if(r.frame){
  draw();
  const ref=s.flow,at=ref.i,extra=runExtra821(ref),progress=play=>{if(s.flow===ref&&ref.i===at&&runExtra821(ref)===extra&&!onTitle)runTo(d,false,play)};
  return scenePlay(r.frame,()=>progress(true),()=>progress(false))
 }
 delete s.journey;draw();summary(start)
}
function askMoment5(){
 const f=s.flow,o=f?.offer;
 if(!o)return;
 sceneAsk(o,i=>{
  if(s.flow!==f||o!==f.offer)return;
  const before=beforeAction79(s),text=resolveMoment(s,i,false);
  if(!text)return toast('现在无法这样安排，请换一项');
  draw();
  modal(o.title,`<div class="stack"><div class="storytext">${esc(text)}</div>${sceneChanges(changesSince(before,s))}
   <button class="btn main" onclick="goDay()">${s.journey?.until>s.date?'继续快进':'继续今天'}</button><button class="btn" onclick="gotoPage(8)">查看余下日程</button></div>`)
 })
}

;
// The planner only materializes cells the player changed. Untouched time stays smart.
let weekFocus=null;
const weekStart5=d=>shift(d,-((dow(d)+6)%7));
const boardDays=d=>Array.from({length:7},(_,i)=>shift(weekStart5(d),i));
// Assignment deadlines still refer to instructional days only.
const weekDays5=d=>Array.from({length:5},(_,i)=>shift(weekStart5(d),i));
const weekLimit=()=>shift(s.date,364);
const weekNames={
 homework9:'作业',coffee9:'咖啡',
 proof:'校对',martShift:'店员',transcribe:'转写',stretch:'拉伸',journalLove:'心事',
 press:'采写',seminar:'研讨',improv:'即兴',retouch:'修图',tutor:'家教',assist:'助理',column:'约稿',practice:'试妆',thrift:'搭配',danceFit:'舞蹈',swim:'游泳',quiet:'听歌',garden:'园艺',volunteer:'志愿',bake:'烘焙',letter:'写信',
 sunrise:'洗漱',pause:'午休',dusk:'湖畔',class:'自习',review:'笔记',workout:'跑圈',rest:'补觉',daySnack:'零食',cafe:'探店',shoot:'拍片',dinner:'聚餐',home:'追剧',date:'约会',cook:'做饭',consult:'辅导员',edit:'剪辑',model:'试拍',live:'直播',job:'兼职',photo:'扫街',walk:'散步',talk:'聊天',shop:'补货',club:'试吃',spa:'护肤',solo:'下厨',business:'商单',meeting:'开会',travel:'海边',brand:'打版',friends:'串门',family:'电话',train:'口播',partner:'电影',checkin:'报到'};
const weekSubjects={news:'新闻',field:'影像',writing:'采访',photo:'摄影',psych:'心理',nutrition:'营养',drama:'表演',kitchen:'烹饪',cutting:'剪辑',food:'美食社',dance:'舞蹈社',lens:'摄影社',council:'学生会',editing:'编辑',comment:'评论',avlang:'视听',fusion:'融合',pe:'体育',feature:'特稿',shortvideo:'短视频',photopractice:'摄影',newmedia:'新媒体',pr:'公关',hosting:'主持'};

function weekRaw(d){
 if(s.planned?.[d])return spanPlan821(s,copy(s.planned[d]),d);
 return naturalSlots.slice(0,hasExtendedDay(s,d)?8:6).map(id=>({id,autoFill:true}))
}
function weekPlan(d){
 if(d<s.date)return null;
 if(d===s.date){widen821(s);return s.plan}
 return dated75(s,d)
}
function weekMeta(d,i,p){
 if(d>=s.date&&i>=6&&!hasExtendedDay(s,d))return {name:'无课时',short:'·',cls:'past',info:''};
 const now=d===s.date,dayDone=now&&slotDone(s,i);
 if(d<s.date){
  const log=(s.logs||[]).find(l=>l.date===d);
  if(log&&log.actions&&log.actions[i]){
   const name=log.actions[i];
   return {name,short:name.slice(0,2)||'✓',cls:'past',info:'已完成'};
  }
  return {name:'已过去',short:'·',cls:'past',info:''};
 }
 if(!p){
  if(periods821.includes(i)&&d>=s.date)return {name:'自由活动',short:'自由',cls:'free',info:'可安排'};
  return {name:'已过去',short:'·',cls:'past',info:''};
 }
 const forced=lockedStory(s,d,i),ev=p.fixed;
 if(dayDone&&s.flow?.log?.missedCity?.[i])return {name:s.flow.log.missedCity[i],short:'错过',cls:'past cityMiss',info:'未能赶上 · 已跳过'};
 if(dayDone){
  const name=s.flow?.log.actions[i]||arrivalNames[i]||planName(p,i);
  return {name,short:'✓',cls:'past',info:'已完成'}
 }
 if(s.vn?.booked&&d==='2026-09-23'&&s.vn.slot===i)return {name:vnDays[s.vn.tryKey],short:'体验',cls:'event',info:'从今日页取消预约'};
 if(forced)return {name:forced,short:i===1?'考试':i===3?'联排':'直播',cls:'event',info:'固定剧情'};
 if(ev&&!['skip','leave'].includes(p.mode)){
  const shiftMode=p.mode&&p.mode!=='attend';
  return {name:ev.name,short:shiftMode?schoolModes[p.mode]:weekSubjects[ev.id],cls:ev.kind,info:p.project813?modeName(p)+' · '+p.project813:modeName(p)+' · '+ev.place}
 }
 if(!ev&&(i===0||i===2)&&p.infill)return {name:planName(p,i),short:i===0?'早餐':'午休',cls:'rhAuto',info:'自动进行'};
 if(!ev&&p.trip)return {name:planName(p,i),short:'旧约',cls:'manual',info:'已预约，可改为其他安排'};
 if(!ev&&p.id==='idle75'&&!p.text){
  return {name:i===5?'夜间安排':'自由活动',short:i===5?'夜间':'自由',cls:i===5?'rhMoon':'free',info:i===5?'在住处选一项活动':'可留空，休闲活动可以减压'}
 }
 const prepared=p.manual||p.meet||p.text||s.planned?.[d]&&!p.infill&&!p.repeat;
 const location=acts[p.id]?.[1],info=ev?ev.name+' · '+modeName(p):p.text&&!p.trip&&!p.meet?acts[p.id][0]:p.repeat?'每日模板':prepared?'亲自安排':location==='住处'?homeLabel(s):location;
 const name=planName(p,i);
 return {name,info,short:p.text?p.text:weekNames[p.id]||'行动',cls:ev?'alternate':prepared?'manual':p.repeat?'repeat':'smart'}
}
// The timetable always starts on Monday, even when opened on Sunday.
function weekJump(d){
 if(d<s.date||d>weekLimit())return;
 adoptJobs813(s);
 closeModal();weekFocus=d;page=8;onTitle=false;draw()
}
function weekShift(n){
 const date=shift(weekFocus||s.date,n*7);
 const first=s.date,last=weekLimit();
 weekJump(date<first?first:date>last?last:date)
}
function note813(d,i){
 const p=weekPlan(d)?.[i];
 if(!p?.fixed||['skip','leave'].includes(p.mode)||d===s.date&&!canEditSlot(s,i))return;
 modal('写项目',`<div class="stack"><b>${esc(p.fixed.name)} · ${md(d)} ${label821(i)}</b>
 <label for="courseProject813">这次要做什么？</label><input id="courseProject813" class="form" maxlength="44" placeholder="比如交采访提纲" value="${esc(p.project813||'')}">
 <small>只记在这一次，出勤和结算按原课表进行。留空可删除项目。</small>
 <button class="btn main" onclick="saveNote813('${d}',${i})">保存</button></div>`)
}
function saveNote813(d,i){
 const p=weekPlan(d)?.[i];
 if(!p?.fixed||['leave','skip'].includes(p.mode)||d===s.date&&!canEditSlot(s,i))return;
 const t=projectText813($('courseProject813').value);
 if(t)p.project813=t;else delete p.project813;
 if(d===s.date){closeModal();draw();return}
 saveWeekCell(d,i,!t&&p.mode==='attend'&&!p.spare?.manual&&!p.spare?.repeat?null:{...p,fixed:{id:p.fixed.id}})
}
function projectText813(str){return Array.from(str.replace(/[<>]/g,'').trim()).slice(0,44).join('')}
function weekBoard(){
 try{
 const start=s.date,end=weekLimit();
 if(!weekFocus||weekFocus<start||weekFocus>end)weekFocus=start;
 const d=weekFocus,days=boardDays(d),plans=days.map(weekPlan),main=days.map(dayCards),marked=days.indexOf(d),day=plans[marked];
 const spanCover=new Set();
 for(const date of days){const wd=dow(date);for(const i of periods821){const c=campusAt(s,date,i);if(c?.span===2&&c.slot===i){const ni=periods821[periods821.indexOf(i)+1];if(ni)spanCover.add(date+'-'+ni);}}}
 const grid=days.map((date,j)=>`<button class="wkDate ${j>4?'wkEnd':''} ${j===marked?'selected':''} ${date===s.date?'isToday':''}" aria-pressed="${j===marked}" aria-label="选择${yd(date)} ${week(date)}" onclick="weekJump('${date}')" ${date<s.date||date>end?'disabled':''}><small>周${'一二三四五六日'[j]}</small><b>${+date.slice(-2)}</b></button>`).join('')+
 [...periods821,13].map(i=>`<span class="wkTime">${label821(i)}<small>${time821(i)}</small></span>`+days.map((date,j)=>{
  if(spanCover.has(date+'-'+i))return '';
  if(i===13){
   const early=plans[j]?.[5]?.id==='night75Early',done=date<s.date||date===s.date&&slotDone(s,5);
   const name=yd(date)+(early?' · 已安排提前睡觉':' · 睡前安排');
   return `<button type="button" class="wkCell ${done?'past':'rhAuto'} ${j===marked?'wkSel':''}" title="${name}" aria-label="${name}" onclick="weekTap('${date}',13)" ${done||date>end?'disabled':''}>${early?'<span>早睡</span>':icon('sleep',18)}</button>`
  }
  const m=weekMeta(date,i,plans[j]?.[i]),event=main[j].filter(e=>storyHour(e)===i).map(e=>agendaTitle(e)).join('、');
  const c=campusAt(s,date,i),isSpan=c?.span===2&&c.slot===i;
  const text=yd(date)+' '+label821(i)+' '+m.name+' '+(m.info||'')+(event?' · '+event:'');
  return `<button class="wkCell ${m.cls} ${j===marked?'wkSel':''}${isSpan?' wkSpan2':''}" title="${esc(text)}" aria-label="${esc(text)}" onclick="weekTap('${date}',${i})" ${m.cls.startsWith('past')||date>end?'disabled':''}>${m.cls==='free'?icon('plus',17):'<span>'+esc(m.short)+'</span>'}${event?'<i></i>':''}</button>`
 }).join('')).join('');
 const cards=main[marked].filter(e=>periods821.includes(storyHour(e))),ctx=pickerState(d,day);
 const span=md(days[0])+' 至 '+md(days[6]);
 return `<section class="wkPage"><div class="row wkTop"><div><h1>周日程</h1><small>${days[0].slice(0,4)} 年 · ${span}</small></div>
 <div class="line"><button aria-label="上一周" class="square" onclick="weekShift(-1)" ${days[0]<=start?'disabled':''}>${icon('left',18)}</button><button class="btn" onclick="weekJump('${start}')">本周</button><button aria-label="下一周" class="square" onclick="weekShift(1)" ${days[6]>=end?'disabled':''}>${icon('right',18)}</button></div></div>
 <div class="wkLayout"><section class="panel wkSheet">
 <div class="row wkTools"><button class="text" onclick="scheduleCampus()">${icon('book',17)}${guidePhase(s)==='meeting'?'报到剧情':campusNeeds(s)?'学期选课':'我的课表'}</button>
 <button class="text" onclick="routineDialog()">${icon('reload',15)}日程模板</button>
 <button class="text" onclick="weekCopy()">${icon('calendar',16)}复制到多天</button></div>
  <div class="wkGrid" aria-label="周一到周日的日程"><span class="wkMonday">${icon('clock',16)}</span>${grid}</div>
 <div class="wkLegend"><span>主修</span><span>选修</span>${s.campus?.clubs?.length?'<span>社团</span>':''}<span class="wkManual9">已排</span><span>事件</span></div>
 <small class="wkGuide">点 ＋ 安排活动，周末也可以自由安排五限。</small>
 </section><aside class="panel wkDetail">
 <div class="row"><h2>${md(d)}<small>${week(d)}${d===s.date?' · 今天':''}</small></h2><button class="text" onclick="openDate('${d}')">${icon('calendar',16)}日历</button></div>
 ${cards.map(event=>`<button class="wkPlot" onclick="openDate('${d}')"><i></i>${clock[storyHour(event)]}　${esc(agendaTitle(event))}${icon('right',16)}</button>`).join('')}
 ${d===s.date?ideaCard():''}
 ${pickerLoad(d,day)}
 <div class="wkList">${dayPeriods821(d).map(i=>{
  const p=day[i],m=weekMeta(d,i,p);return `<button class="wkItem ${m.cls}" onclick="weekTap('${d}',${i})" ${m.cls.startsWith('past')?'disabled':''}>${timeArt(i)}<span>${boardLabel821(d,i)}<small>${time821(i)}</small></span><span><strong>${esc(m.name)}</strong><small>${esc(m.info)}</small>${m.cls.startsWith('past')?'':pickerForecast(ctx,p,i)}</span>${icon(m.cls.startsWith('past')?'check':m.cls==='free'?'plus':'right',15)}</button>`
 }).join('')}</div>
 ${d===s.date?`<div class="rhythm75 evening812">${nightSlot812(d,day)}</div>`:''}
 <div class="wkFoot">${d===s.date?'<button class="btn main" onclick="gotoPage(0)">返回今日</button>':`${periods821.some(i=>s.planned?.[d]?.[i]&&!s.planned[d][i].autoFill)?`<button class="btn" onclick="clearBoard813('${d}')">清空日间</button>`:''}<button class="btn main" onclick="fastDialog('${d}')">快进到这天</button>`}</div>
 </aside></div></section>`
 }catch(err){
  console.error('weekBoard error', err);
  return `<section class="wkPage"><div class="panel"><h1>周日程</h1><p class="muted">日程页加载出错，请打开控制台查看详情。</p><pre style="white-space:pre-wrap;font-size:12px;color:#c44">${esc(err?.message??err)}</pre><button class="btn main" onclick="gotoPage(0)">返回今日</button></div></section>`;
 }
}

function clearBoard813(d){
 if(d<=s.date||!s.planned?.[d])return;
 ask('清空 '+md(d)+' 的日间安排？','只清除这天的自选项目，恢复课表和日程模板。',()=>{
  const a=weekRaw(d);
  for(const i of dayPeriods821(d))a[i]={id:naturalSlots[i],autoFill:true};
  if(a.every(p=>p.autoFill))delete s.planned[d];else s.planned[d]=a;
  closeModal();draw()
 })
}

// Bedtime is a shortcut to the existing evening, never a sixth class.
function bedtime978(d){
 if(d<s.date||d>weekLimit())return;
 if(lockedStory(s,d,5))return openDate(d);
 if(d===s.date&&s.flow?.offer)return askMoment5();
 if(d===s.date&&!canEditSlot(s,5))return toast('今晚的安排已经结束');
 const p=weekPlan(d)[5];
 modal(md(d)+' · 睡前安排',`<div class="stack">
 <p>20:00 · ${esc(planName(p,5))}</p>
 <small>正常在 23:00 准备入睡。选择提前睡觉会替换当晚的安排，今晚不再熬夜。</small>
 <button class="btn main" onclick="save75('${d}',5,{id:'night75Early',manual:true})">提前睡觉</button>
 <button class="btn" onclick="nightPicker('${d}')">选择夜间活动</button>
 <button class="btn light" onclick="save75('${d}',5,{id:'idle75'})">到晚上再决定</button></div>`)
}
function weekTap(d,i){
 if(i===13)return bedtime978(d);
 if(d===s.date)widen821(s);
 adoptJobs813(s);
 if(d<s.date||d>weekLimit()||!visibleSlot821(d,i))return;
 if(page===8&&weekFocus!==d){weekFocus=d;draw()}
 if(lockedStory(s,d,i))return openDate(d);
 if(s.vn?.booked&&d==='2026-09-23'&&s.vn.slot===i)return toast('先在今日页取消体验预约');
 if(i===0||i===2)return toast((i===0?'早餐':'午餐和午休')+'自动进行');
 if(d===s.date){
  if(s.flow?.offer)return askMoment5();
  if(!s.plan[i])s.plan[i]=empty75(i);
  if(!canEditSlot(s,i))return;
  return slotDialog(i)
 }
 const p=weekPlan(d)[i];
 if(!p)return;
 if(p.fixed)return pickerAttendance(d,i);
 weekChoice(d,i)
}
function weekFixed(d,i,mode){
 if(d<=s.date||d>weekLimit())return;
 const p=weekPlan(d)[i];if(!p.fixed||!Object.hasOwn(schoolModes,mode))return;
 if(['skip','leave'].includes(mode))return weekChoice(d,i,mode);
 return saveWeekCell(d,i,mode==='attend'&&!p.project813?{id:naturalSlots[i],autoFill:true}:{id:p.fixed.kind==='club'?'club':'class',mode,fixed:{id:p.fixed.id},spare:cleanPlan(p,i),project813:p.project813})
}
function weekChoice(d,i,mode='',g=''){
 if(d>s.date&&d<=weekLimit())return pickerChoices(d,i,g,mode)
}
function weekPick(d,i,k,mode='',text=''){
 if(d<=s.date||d>weekLimit()||!dayPlanOK9(pickerState(d),k,i)||!allowed(pickerState(d),k,i)||lockedStory(s,d,i))return;
 const p=weekPlan(d)[i],a={id:k,manual:true,text:projectText813(text)};
 if(p.fixed){
  if(!['leave','skip'].includes(mode))return;
  a.fixed={id:p.fixed.id};a.mode=mode;a.spare=cleanPlan(p,i)
 }
 saveWeekCell(d,i,a)
}
function saveWeekCell(d,i,p){if(s.vn?.booked&&d==='2026-09-23'&&s.vn.slot===i)return toast('先在今日页取消体验预约');
 if(d<=s.date||d>weekLimit()||lockedStory(s,d,i)||!visibleSlot821(d,i))return;
 if(p&&!p.autoFill){
  const ev=campusAt(s,d,i),attend=ev&&p.fixed?.id===ev.id&&['attend','early','late'].includes(p.mode);
  if(!attend&&!allowed(pickerState(d),p.id,i))return;
 }
 const arr=weekRaw(d);arr[i]=p||{id:naturalSlots[i],autoFill:true};
 s.planned??={};
 if(arr.every(x=>x.autoFill))delete s.planned[d];else s.planned[d]=arr;
 closeModal();draw();toast(md(d)+' '+label821(i)+'已保存')
}
function weekTargets(d){
 const candidates=[...boardDays(d),...Array.from({length:7},(_,i)=>shift(d,i+1))];
 return [...new Set(candidates)].filter(x=>x!==d&&x>=s.date&&x<=weekLimit()).sort()
}
function weekCopy(){
 const d=weekFocus,days=weekTargets(d);
 if(!days.length)return toast('附近没有可复制的日期');
 modal('复制到多天',`<div class="stack"><p>把 ${md(d)} 的自选项目复制到所选日期的空档。邀约不复制，保留课表和已有安排。</p>
 <div class="wrap"><button class="btn" onclick="weekCheck('all')">全选</button><button class="btn" onclick="weekCheck('none')">清空勾选</button></div>
 <div class="wkTargets">${days.map((date,j)=>`<label><input type="checkbox" id="wkT${j}" ${weekStart5(d)===weekStart5(date)?'checked':''}>${+date.slice(5,7)}/${+date.slice(8)} · 周${'日一二三四五六'[dow(date)]}</label>`).join('')}</div>
 <button class="btn main" onclick="weekApply('${d}',weekTargets('${d}').filter((_,i)=>$('wkT'+i).checked))">保存到所选日期</button></div>`)
}
function weekCheck(mode){
 weekTargets(weekFocus).forEach((d,i)=>$('wkT'+i).checked=mode==='all'||mode==='work'&&dow(d)%6!==0)
}
function weekApply(d,targets){
 if(!targets.length)return toast('先选要填入的日期');
 const src=weekPlan(d);
 let count=0,days=0;
 for(const dest of new Set(targets)){
  if(!weekTargets(d).includes(dest))continue;
  const now=dest===s.date,base=now?weekPlan(dest):weekRaw(dest),ctx=now?s:pickerState(dest);
  let n=0;
  for(const [i,p] of src.entries()){
   if(!dayPeriods821(dest).includes(i)||p.trip||p.id==='idle75'&&!p.text||p.infill||p.autoFill||p.fixed||p.meet||p.fallback||lockedStory(s,d,i)||p.id==='checkin'||(d===s.date&&s.noon&&i<3))continue;
   if(weekPlan(dest)[i]?.repeat||(now&&s.planned?.[dest]&&!base[i].infill)||base[i].manual||base[i].meet||base[i].text||base[i].fixed||(!now&&!base[i].autoFill&&!base[i].infill))continue;
   if((s.vn?.booked&&dest==='2026-09-23'&&s.vn.slot===i)||campusAt(s,dest,i)||lockedStory(s,dest,i)||!dayPlanOK9(ctx,p.id,i)||!allowed(ctx,p.id,i)||now&&!canEditSlot(s,i))continue;
   base[i]={id:p.id,text:p.text||'',manual:true};n++
  }
  if(n){if(!now)(s.planned??={})[dest]=base;count+=n;days++}
 }
 if(!count)return toast('没有可复制的项目或可用空档。');
 closeModal();draw();toast('已安排 '+days+' 天，共 '+count+' 个时段')
}

;
// One set of forecasts for today's choices, future dates, courses and custom activities.
// A future date is evaluated with today's attributes. Never play a slot to obtain a preview.
function pickerState(d,day=weekPlan(d)){
 const now=d===s.date,ctx=now?s:{...s,date:d,noon:false,flow:null,pending:null};
 if(!day)return ctx;
 // Real history wins over plans. Empty future cells cannot trigger combos.
 const keys=day.map((p,i)=>{
  if(now&&slotDone(s,i))return s.flow?.log?.keys[i]||'checkin';
  if(p.fixed&&!['leave','skip'].includes(p.mode))return p.fixed.kind==='club'?({food:'club',dance:'workout',lens:'photo',council:'friends'})[p.fixed.id]||'friends':'class';
  return p.autoFill?null:p.id
 });
 return {...ctx,projectedKeys:keys}
}
function pickerValues(){
 return `<div class="pkNow pickReading9" aria-label="当前状态">${ringPanel9(s,'plan')}<span class="cash9">${icon('wallet',16)}${yuan(s.cash)}</span></div>`
}
function pickerTone({key,delta}){
 if(key==='stress')return delta<0?'relief':'strain';
 if(key==='cash')return delta>0?'pay':'expense';
 if(['lazy','greed','appetite','full'].includes(key))return 'trait';
 return delta<0?'cost':'gain'
}
function pickerNumbers(effects,history=false){
 const practice=workLabels79.get(effects);
 return `<span class="pkNumbers">${effects.filter(e=>e.delta&&!isSlow(e.key)&&(history||!vitals9.includes(e.key))).map(e=>vitals9.includes(e.key)?symArrow901(e.key,e.delta):`<span class="pk${pickerTone(e)}">${esc(e.label)} <b>${esc(deltaText(e))}</b></span>`).join('')}${practice?'<span class="pktrait">'+esc(practice)+' · 月末结算</span>':''}</span>`
}
function pickerSummary(estimate){
 const {effects,hint,locked}=estimate;
 return pickerNumbers(effects)+(locked?`<small class="pkLock">${esc(locked)}</small>`:hint?`<small class="pkHint">${esc(hint)}</small>`:'')
}
function pickerHint(ctx,i,p){
 const cost=acts[p.id]?.[2];
 return p.id==='coffee9'?' · ¥12 起':cost>0?' · ¥'+cost:''
}
function pickerLoad(d,day){
 const n=day.filter((p,i)=>periods821.includes(i)&&p.id==='coffee9'&&!p.autoFill&&!(d===s.date&&slotDone(s,i))).length;
 if(!n)return '';
 return `<div class="pkLoad"><div><b>咖啡店 · ${n} 次</b><small>按贪食和余额点单，未计三餐</small></div><b>¥${12*n} 起</b></div>`
}
function pickerForecast(ctx,p,i){
 if(!p||p.autoFill||(!p.fixed&&(p.id==='idle75'||p.infill))||lockedStory(ctx,ctx.date,i)||p.trip||!periods821.includes(i))return '';
 const k=p.fixed&&!['leave','skip'].includes(p.mode)?(p.fixed.kind==='club'?'club':'class'):p.id;
 return !acts[k]||k==='idle75'?'':oddsBadge9(ctx,k)
}
function pickerAlternative(p,id,mode){
 return p.fixed&&mode?{id,mode,fixed:p.fixed}:{id}
}
// The picker and the two form menus share the same categories and gates.
function groupedOptions(ctx,options,render){
 return Object.entries(groups75).map(([id,name])=>{
  const items=options.filter(([k])=>dayGroup9(ctx,k)===id);
  return items.length?`<optgroup label="${esc(name)}">${items.map(render).join('')}</optgroup>`:''
 }).join('')
}
function pickerChoices(d,i,group='',mode=''){
 const day=weekPlan(d),ctx=pickerState(d,day),p=day?.[i],now=d===s.date;
 if(!p||lockedStory(ctx,d,i)||now&&!canEditSlot(s,i))return;
 if(p.fixed&&!['leave','skip'].includes(mode))return pickerAttendance(d,i);
 if(i===5)return nightPicker(d);
 if(i===0||i===2)return toast('这个时段自动进行');
 const entries=cardChoices9(ctx,i);
 const groups=Object.entries(groups75).map(([key,name])=>[key,name,entries.filter(([k])=>dayGroup9(ctx,k)===key)]).filter(g=>g[2].length);
 if(!groups.length)return;
 const current=!p.autoFill&&(!p.fixed||p.mode===mode)&&entries.some(([k])=>k===p.id)?p.id:'';
 const [tab,,cards]=groups.find(([id])=>id===group)||groups.find(([id])=>current&&id===dayGroup9(ctx,current))||groups[0];
 const area={study:'book',career:'work',enjoy:'cup'};
 const art={homework9:'edit',class:'book',rest:'home',coffee9:'cup',workout:'zap'};
 const title=md(d)+' · '+boardLabel821(d,i)+' '+(hasExtendedDay(s,d)?range821(i):time821(i))+(mode?' · '+(mode==='skip'&&p.fixed?.kind!=='club'?'逃课':schoolModes[mode]):'');
 modal(title,`<section class="pkPicker picker9">
  ${guidePicker(d,i)}${pickerValues()}
  <div class="pkHeader">
   <div class="pkFilters" role="group" aria-label="日程分类">${groups.map(([id,label,list])=>`<button type="button" aria-label="${label}，${list.length} 项" aria-pressed="${id===tab}" onclick="pickerChoices('${d}',${i},'${id}','${mode}')">${icon(area[id],16)}${esc(label)}<small>${list.length}</small></button>`).join('')}</div>
   <div class="pkActions">
    <button class="text" onclick="pickerCustom('${d}',${i},'${mode}','${tab}')">${icon('edit',15)}${p.text?'编辑项目':'写项目'}</button>
    <button class="text" onclick="clear75('${d}',${i},'${mode}')">${icon('reload',14)}自由活动</button>
   </div>
  </div>
  <div class="pkGrid">${cards.map(([id,o])=>{
   const chosen=current===id;
   const select=now?`pickSlot(${i},'${id}','','${mode}')`:`weekPick('${d}',${i},'${id}','${mode}')`;
   const extra=coreDay9.includes(id)?'':pickerNumbers(planPreview(ctx,pickerAlternative(p,id,mode),i).effects);
   return `<button class="pkCard ${chosen?'selected':''}" aria-pressed="${chosen}" onclick="${select}">
    <span class="pkTitle"><i class="pkIcon ${id==='workout'?'fit':tab}">${icon(art[id]||area[tab],16)}</i><strong>${esc(o[0])}</strong>${chosen?icon('check',14):''}${oddsBadge9(ctx,id)}</span>
    ${extra}<small class="${ctx.cash<o[2]?'pkLock':'pkHint'}">${esc(dayTip9(ctx,id))}</small>
   </button>`
  }).join('')}
  <small class="pkNote">按当前状态估算，成功率包含大成功。</small>
  </div>
 </section>`)
}

function pickerAttendance(d,i){
 const p=weekPlan(d)?.[i],now=d===s.date,ctx=pickerState(d);
 if(!p?.fixed||now&&!canEditSlot(s,i))return;
 const e=p.fixed,club=e.kind==='club',a=p.spare;
 const prior=now&&a&&allowed(ctx,a.id,i)&&(a.manual||a.meet||a.text||a.repeat||s.planned?.[d])&&!a.infill;
 const rows=[['attend',club?'准时赴约':'准时到课',e.desc],['late','迟到','晚一点赶到，错过开头'],['early','早退','提前离开，落下收尾'],['leave','请假','向'+(club?'社团':'老师')+'说明，换一项安排'],['skip',club?'缺席':'逃课',club?'不去这一次，换一项安排':'记一次缺勤，换一项安排']];
 modal(e.name,`<div class="stack pkAttendance">
  <div class="row"><span class="pill">${md(d)} · ${boardLabel821(d,i)} ${hasExtendedDay(s,d)?range821(i):time821(i)}</span><small>${esc(e.place)}</small></div>
  ${pickerValues()}
  ${prior?`<div class="msg">原安排「${esc(planName(a,i))}」与${club?'社团':'课程'}冲突。<button class="text" onclick="restoreSpare(${i})">请假并沿用原安排</button></div>`:''}
  ${['leave','skip'].includes(p.mode)?'':`<button class="btn light" onclick="note813('${d}',${i})">${icon('edit',16)}${p.project813?'编辑项目 · '+esc(p.project813):'写项目'}</button>`}
  <small>${oddsBadge9(ctx,club?'club':'class')} · 仅调整本次安排。${club?'':'出勤不足会影响成绩和学分。'}</small>
  ${rows.map(([mode,name,desc])=>{
   const select=now?`markSchedule(${i},'${mode}')`:`weekFixed('${d}',${i},'${mode}')`;
   const attendance=club?'':({attend:'100%',late:'65%',early:'65%',leave:'25%',skip:'0%'})[mode];
   return `<button class="pkCard ${p.mode===mode?'selected':''}" aria-pressed="${p.mode===mode}" onclick="${select}">
   <span class="pkTitle"><strong>${name}</strong>${p.mode===mode?`<span class="pkChosen">${icon('check',13)}已选</span>`:''}</span>
   <small class="pkHint">${attendance?'折算出勤 '+attendance+' · ':''}${esc(desc)}</small></button>`
  }).join('')}
 </div>`)
}
function pickerCustom(d,i,mode='',group=''){
 const p=weekPlan(d)?.[i],ctx=pickerState(d),now=d===s.date;
 if(!p||lockedStory(ctx,d,i)||now&&!canEditSlot(s,i))return;
 const opts=cardChoices9(ctx,i);
 const field=now?'customName':'weekText',rule=now?'customAct':'weekAct';
 const first=opts.some(([id])=>id===p.id)&&(!p.fixed||p.mode===mode)?p.id:'idle75';
 const apply=now?`pickSlot(${i},$('customAct').value,$('customName').value,'${mode}')`:`weekPick('${d}',${i},$('weekAct').value,'${mode}',$('weekText').value)`;
 const forecast=id=>id==='idle75'?'自由活动':oddsBadge9(ctx,id)+'<small>'+esc(dayTip9(ctx,id))+'</small>';
 modal(p.text?'编辑项目':'写项目',`<div class="stack pkCustom">
  <div class="row"><b>${md(d)} · ${boardLabel821(d,i)} ${hasExtendedDay(s,d)?range821(i):time821(i)}</b><button class="text" onclick="pickerChoices('${d}',${i},'${group}','${mode}')">返回选择</button></div>
  ${pickerValues()}
  <label for="${field}">项目名称</label><input id="${field}" class="form" maxlength="44" value="${esc(p.text||'')}" placeholder="比如去图书馆写采访提纲">
  <label for="${rule}">按哪种活动结算</label>
  <select class="form" id="${rule}"><option value="idle75" ${first==='idle75'?'selected':''}>自由活动</option>${groupedOptions(ctx,opts,([id,a])=>`<option ${first===id?'selected':''} value="${id}">${esc(a[0]+pickerHint(ctx,i,pickerAlternative(p,id,mode)))}</option>`)}</select>
  <div id="pkForecast" class="pkForecast" aria-live="polite">${forecast(first)}</div>
  <small>项目会记进手帐。选「自由活动」不花钱，也可以改用已解锁的活动结算。</small>
  <button class="btn main" onclick="${apply}">加入日程</button></div>`);
 $(rule).onchange=()=>{$('pkForecast').innerHTML=forecast($(rule).value)}
}

;
// Today's card is a read-only preview. No planning, story rolls or save changes on render.
function homeExcerpt(text){
 const line=String(text||'').split('\n')[0];
 return line.length>74?line.slice(0,73)+'…':line
}
function homeLine5(index,p){
 if(p?.fixed&&!['skip','leave'].includes(p.mode))return p.fixed.desc;
 if(s.stress>=85)return heroNick(s)+'翻开日程，忽然发现自己连喘口气的时间都没留。';
 if(s.stress>=82)return '脚步慢了下来。'+heroNick(s)+'把手机收进口袋，找了个有靠背的位置坐下。';
 if(s.date===last(s.date))return '日历上只剩最后一格。'+heroNick(s)+'在手帐里给这个月留了一页空白。';
 if(s.noon&&index===3)return '米白色的箱子还没来得及打开，窗外已经传来了招新的声音。';
 if(s.flags.dating&&['cook','partner','date'].includes(p?.id))return heroNick(s)+'点开两个人的聊天框，打了几个字，又换成一个小小的笑脸。';
 if(p?.id==='job')return '咖啡店的围裙口袋里还装着两颗方糖。'+heroNick(s)+'想起上一次交班时的玩笑。';
 const lines=[
  ['第一声闹钟响起，窗外已经有了自行车铃声。',heroNick(s)+'眯着眼看了看时间，又在被窝里赖了一分钟。','枕边的手机亮了。'+heroNick(s)+'伸手摸索了半天，终于关掉了闹钟。'],
  ['校园里响起整点的钟声，树荫下的人流慢慢散开。',heroNick(s)+'顺手把耳机摘下来，听见不远处有人在练习吹口哨。','窗边的光落在手腕上，时间好像过得比平常慢了一点。'],
  ['可可往寝室群里发了一张空盘子，配文只有两个字，「好吃」。','午饭时间，聊天群里的消息忽然多了起来。',heroNick(s)+'把手机翻了个面，给自己留出几分钟安静。'],
  ['阳光越过窗台，在墙面上画出一条斜线。',heroNick(s)+'给可可回了个表情，收起手机。下午刚刚开始。','杯里的冰块轻轻撞了一下，'+heroNick(s)+'抬眼看向窗外。'],
  ['天边还留着一点亮色。街角小店的招牌先后亮了起来。','一阵风吹过，'+heroNick(s)+'把散下来的发丝别到耳后。','可可在群里喊大家看晚霞。等'+heroNick(s)+'抬头，天已经是淡紫色的了。'],
  ['城市的灯一盏盏亮起来。今天还有一点时间，刚好留给自己。',heroNick(s)+'翻到今天那页手帐，笔尖在日期下面停了一会儿。','寝室群的未读数又多了一条，是若曦拍到的月亮。']
 ];
 return lines[index][Math.floor(utc(s.date)/DAY)%3]
}
// Art for memories stays fixed. Only the current portraits follow the saved weight.
function artStage(kg=s.weight){
 return [55,71,90,110,135].reduce((i,limit)=>i+Number(kg>=limit),0)
}
function heroFace(label='',cls=''){
 const i=artStage();
 return `<span class="ncFace ${cls}" ${label?`role="img" aria-label="${esc(label)}"`:'aria-hidden="true"'} style="--fx:${i%3*50}%;--fy:${i<3?0:100}%"></span>`
}
function entryPhoto(label,cls=''){
 return `<img class="${cls}" src="art/v6/id.webp" alt="${esc(label)}">`
}
function diaryArt(slot){
 const i=slot<2?0:slot<4?1:slot===4?2:3;
 return `<span class="dayPaint" aria-hidden="true"><i style="background-image:url('art/v6/day-${artStage()}.webp');background-position:${i%2?99.7:0.3}% ${i>=2?99.7:0.3}%"></i></span>`
}
// The same read-only snapshot for both live Today layouts. No projected meals or fitting-room data.
function vitals823(x){
 const metric=(key,label,value,path)=>`<button onclick="${key==='style'?'goalDialog()':'gotoPage(2)'}" aria-label="${label} ${esc(value)}，${key==='style'?'查看生活倾向':'查看收支'}">
   <span><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>${label}</span>
   <b data-stat="${key}">${key==='cash'&&value.length>8?'¥'+x.cash.toLocaleString('zh-CN',{notation:'compact',maximumFractionDigits:1}):esc(value)}</b>
  </button>`;
 return `<div class="lVitals" role="group" aria-label="当前状态">
  ${metric('cash','余额',yuan(x.cash),'M4 6h14a2 2 0 0 1 2 2v2m0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6q0-2 2-2h11v2M22 10h-6a3 3 0 0 0 0 6h6ZM16 13h1')}
  ${metric('style','生活倾向',goalLabel(x.goal),'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM17 7l-3 7-7 3 3-7Z')}
 </div>`
}

function todayPage(){
 const f=s.flow,offer=f?.offer;
 const index=runExtra821(f)??f?.i??(s.noon?3:0),finished=index===6&&runExtra821(f)==null,p=s.plan[index];
 const guide=guidePhase(s),need=!guide&&campusNeeds(s),journey=s.journey?.until>s.date;
 const chosen=s.decisions.at(-1),resolved=chosen?.date===s.date;
 const e=(s.pending&&byId(s.pending,s))||(f?.storyId&&byId(f.storyId,s))||(!f&&!resolved?due(s.date):null);
 const forced=!finished&&lockedStory(s,s.date,index);
 const where=forced?(index===1?'考场':index===3?'演播厅与教务楼':'直播间'):
  p?.fixed&&!['skip','leave'].includes(p.mode)?p.fixed.place:acts[p?.id]?.[1];
 const here=s.city?.date===s.date&&s.city.cursor===cityCursor(s)&&!finished?'南川大学':where&&where!=='住处'?where:homeLabel(s);
 const primary=need&&!journey?'scheduleCampus()':'goDay()';
 let button=need?'学期选课':wxWaiting(s)?'继续微信教学':offer?'回应临时事件':s.pending?(e?.chat?'回复微信':'继续剧情'):finished?'查看日结算':journey?'继续快进':f||resolved?'继续今天':'开始今天';
 if(guide&&guide!=='meeting'){
  button=({courses:'继续选课教学',enroll:'继续选课',daily:'继续日常教学',plan:'安排下午',ready:'查看今日安排'})[guide]||button
 }else if(guide==='meeting'&&!wxWaiting(s)&&s.seen.common01&&!s.seen.firstTable&&!s.pending){
  button='去 306 寝室'
 }
 if(!need&&!guide&&!offer&&!s.pending&&f?.wait75!=null&&gate75(s,f))button=f.i===6?'睡前时光':'安排今晚';
 const stamp=cityFormat(cityClock(s));
 const place=finished||need?homeLabel(s):offer?.place||(e&&(s.pending||storyHour(e)===index)&&e.where)||here;
 const key=(ico,title,fn,badge=false)=>`<button onclick="${fn}"><i>${icon(ico,23)}${badge?'<u></u>':''}</i><span>${title}</span></button>`;
 const holiday=off75(s.date);
 return `<section class="lobby821 ${holiday?'isOff':''}" aria-label="今日">
   <div class="lBackdrop" aria-hidden="true"></div>
   ${lobbyActor821.markup()}
   <div class="lToday16">
   <button class="lDate" onclick="gotoPage(6)" aria-label="${esc(yd(s.date)+week(s.date)+'，'+stamp+'，'+place)}，查看日历">
    <span><b>${md(s.date)}</b>${week(s.date)} ${icon('right',15)}</span>
    <small>${icon('clock',14)}${stamp}<em></em><span class="lPlace">${esc(place)}</span></small>
   </button>
   ${vitals823(s)}
   </div>
   <button class="lStart" onclick="${primary}"><span>${button}</span>${icon('play',16)}</button>
   <div class="lRail lLeft">
    ${key('compass','外出','outChoice()')}
    ${key('shirt','衣柜','gotoPage(3)')}
    ${key('fast','快进','fastDialog()')}
   </div>
   <div class="lRail lRight">
    ${preview75?key('home','退出','returnTitle()'):''}
    ${key('calendar','日程','gotoPage(8)')}
    ${key('book','主线','lobbyStory821()',!!vnTryButton()||wxWaiting(s))}
   </div>
   <div class="lBase">
    ${ringWarning9(s)?`<div class="voice9">${icon('bubble',15)} ${esc(ringWarning9(s))}</div>`:''}
   </div>
   ${preview75?`<span class="lDemo">${look979?build979(s).label+' · ':''}试玩不存档</span>`:''}
 </section>`
}
function outChoice(){
 const lobby=document.querySelector('.lobby821');
 if(!lobby)return;
 lobby.classList.add('outPick');
 let box=lobby.querySelector('.outSelect');
 if(!box){
  box=document.createElement('div');
  box.className='outSelect';
  lobby.appendChild(box);
 }
 box.innerHTML=`<div class="vnSelect"><div>我的选择</div>
  <button onclick="outPick('campus')"><i>A</i><span>校内</span>${icon('right',16)}</button>
  <button onclick="outPick('city')"><i>B</i><span>校外</span>${icon('right',16)}</button>
 </div>`;
 box.hidden=false;
}
function outPick(where){
 const lobby=document.querySelector('.lobby821');
 lobby?.classList.remove('outPick');
 lobby?.querySelector('.outSelect')?.remove();
 if(where==='campus')campusWalk();
 else if(where==='city')cityOpen();
}
function campusWalk(){
 if(cityView||onTitle)return;
 const reason=cityBeforeTrip();
 if(reason)return toast(reason);
 // Enter the same school as on the city map, preserving its encounters and clock.
 cityOpen();
 if(cityLocation(s)==='school'&&!cityView?.scene)cityEnter()
}
function lobbyMenu821(){
 const list=[
  preview75?['x','退出试玩','returnTitle()']:['save','存档管理','saves()'],
  ['compass','生活倾向 · '+goalLabel(s.goal),'goalDialog()'],
  ['help','玩法说明','help()']
 ];
 if(!preview75)list.push(['home','回到标题','returnTitle()']);
 modal('设置',`<div class="stack settings823">
  ${sfx908.control()}
  ${inMemory&&!preview75?'<small role="status">当前进度仅临时保存，请在「存档管理」中导出 JSON。</small>':''}
  ${list.map(([i,t,f])=>`<button class="tile" onclick="${f}">${icon(i,20)}<span>${esc(t)}</span>${icon('right',17)}</button>`).join('')}
 </div>`)
}
function settingsButton823(cls){
 if(preview75)return `<button class="${cls}" onclick="returnTitle()">${icon('x',17)}退出试玩</button>`;
 return `<button class="${cls}" aria-haspopup="dialog" onclick="lobbyMenu821()">${icon('settings823',17)}设置</button>`
}
function lobbyStory821(){
 modal(chapterLabel()+' · '+chapters[chapter(s.date)][0],`<div class="stack">${vnStrip()}${s.decisions.at(-1)?.date===s.date?'<button class="btn" onclick="todayChoice()">回看今日抉择</button>':''}<button class="btn" onclick="allDates()">${icon('list',17)}日程一览</button></div>`)
}

function statInk79(k,x=s){
 return ({full:'#df9c57',mood:'#51b9a6',stress:x.stress>=85?'#d15b70':x.stress>=60?'#d69337':'#9482df',
  study:'#779de9',looks:'#d98da9',aura:'#a18ae6',sport:'#50b4a6',communication:'#5f97ca',discipline:'#9084db',lazy:'#ba90c1',greed:'#e3a167',appetite:'#dda179',writing:'#6a8fd4',planning:'#8b7ec8',video:'#5aa8c4',knowledge:'#7a9ad4',expression:'#6a9ec8'})[k]
}
function stressAdvice(x){
  if(x.stress>=90)return '快撑不住了。今天先补觉，免得临时改了计划。';
  if(x.stress>=60)return '试试宿舍补觉、跑圈或在咖啡店坐坐。';
  if(x.mood<40)return '心情低落，学习和工作更容易积累压力。';
  return '压力会带到明天，记得预留休闲时间。'
}
function energyRow81(long){
 const value=long?baseCalories(s):mealIntake(s.flow?.log,s.wardSnacks).intake;
 const label=long?'代谢':'热量',sub=long?'基础代谢':'今日摄入';
 return '<button class="meter81 '+(long?'bmr81':'kcal81')+'" onclick="openEnergy81()"><strong>'+label+'</strong><span>'+sub+'</span><b>'+num(value)+' <small>千卡'+(long?'/日':'')+'</small></b>'+icon('right',15)+'</button>'
}
const signed81=n=>(n>0?'+':'')+num(n);
function breakdown81(e){
 return '<div class="grid81">'+[['摄入',num(e.intake)],['总消耗',num(e.base+e.activity+e.tef)],['差额',signed81(e.net)]].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div>'+
 '<small>基础代谢 '+num(e.base)+' ＋ 活动 '+num(e.activity)+' ＋ 消化 '+num(e.tef)+' 千卡</small>'+
 (Number.isFinite(e.outing78)&&e.outing78>0?'<small>其中外出活动消耗 '+num(e.outing78)+' 千卡</small>':'')
}
function foodRows81(rows){
 return rows.map(([n,v])=>'<div class="line81"><span>'+esc(n)+'</span><b>'+num(v)+'</b></div>').join('')
}
function energyDay81(log){
 const e=log.energy81;
 return e?'<details class="day81"><summary>热量收支 · '+signed81(e.net)+' 千卡</summary>'+breakdown81(e)+'<div class="foods81">'+foodRows81(mealIntake(log).rows)+'</div></details>':''
}
function energyMonth81(m){
 if(!m?.days)return '';
 return '<div class="month81"><b>热量记录 · '+num(m.days)+' 天</b><small>日均摄入 '+num(m.intake/m.days)+' 千卡，消耗 '+num((m.intake-m.net)/m.days)+' 千卡。<br>基础代谢 '+num(m.base)+' 千卡/日，累计差额 '+signed81(m.net)+' 千卡。</small></div>'
}
function openEnergy81(){
 const {rows,intake}=mealIntake(s.flow?.log,s.wardSnacks),b=baseCalories(s);
 const recent=s.logs.slice(-7).filter(l=>l.energy81),prev=recent.at(-1);
 const avg=recent.length?Math.round(recent.reduce((a,l)=>a+l.energy81.net,0)/recent.length):0;
 const meals=rows.length?foodRows81(rows):'<small>今天还没有进食记录。正餐和加餐会自动记在这里。</small>';
 const lastDay=prev?'<section><h3>'+md(prev.date)+' · 上次结算</h3>'+breakdown81(prev.energy81)+'</section>':'';
 const week=recent.length>1?'<p>近 '+recent.length+' 天日均差额 <b>'+signed81(avg)+' 千卡</b>。每天的明细可以在手帐里查看。</p>':'';
 modal('热量与代谢','<div class="book81"><section><div class="line81"><h3>今日摄入</h3><b>'+num(intake)+' 千卡</b></div>'+meals+'</section>'+
 '<section><div class="line81"><h3>基础代谢</h3><b>'+num(b)+' 千卡/日</b></div><small>每月初按体重趋势、运动属性和年龄更新。日常活动、锻炼和消化另计。</small></section>'+
 lastDay+'<section>'+week+'<small>摄入高于消耗，体重趋势就会上升，反之会下降。单日称重有轻微波动。持续消耗较多或体重偏低时，她会多吃一些。</small><small>数值仅用于游戏模拟。</small></section></div>')
}

function basics79(){
 const warn=ringWarning9(s);
 return `<div class="trNow trPanel snapshot902 ${stressTone(s.stress)}">
  ${warn?`<div class="quickThought9">${icon('bubble',16)} ${esc(warn)}</div>`:''}
  <div class="energyPair81">${energyRow81(false)}${energyRow81(true)}</div>
 </div>`
}
function forecastDetails79(){
 const nextBase=baseCalories({...s,date:endMonth(s.date),month:{trend81:s.mean,start:{sport:forecast79(s,'sport')}}});
 const rows=slowKeys.map(k=>{
  const from=precise(s[k]),to=forecast79(s,k),delta=precise(to-from);
  return `<tr><td>${names[k]}</td><td>${from}</td><td class="${delta?'trShift':'muted'}">${delta?deltaText({key:k,delta}):'持平'}</td><td>${to}</td></tr>`
 }).join('');
 modal('本月积累',`<div class="stack"><div class="msg">按截至今天的行动估算，${md(last(s.date))} 结束后结算。穿搭加成只在穿着时生效，不计入表内。</div>
 <table class="data"><thead><tr><th>属性</th><th>当前</th><th>预计变化</th><th>月末预估</th></tr></thead><tbody>${rows}</tbody></table>
 <div class="msg">代谢 · 当前 ${num(baseCalories(s))} 千卡/日，按当前体重趋势和运动积累，预计下月为 ${num(nextBase)} 千卡/日。</div>
 <small>上课和复习积累智力，护理有助于维持颜值，试镜和练习搭配提升气质，运动和拉伸锻炼体能。越接近上限，提升越慢。</small>
 <small>当面聊天、打电话、微信回复、采访课和社团活动都能积累交流。到店和人聊完一段也算。</small></div>`)
}
function trainingPanel(){
 const next=['tutor','column'].find(k=>lockHint(s,k));
 const message=next?'下一项 · '+acts[next][0]+'，'+lockHint(s,next):s.major<85?'「新闻」达到 85 后，成为主笔。':'你已经能独立完成一整期专栏。';
 return `<div class="panel trPanel major79">
 <div class="row"><h2 class="section">${icon('book',19)} 专业：新闻传播</h2><button class="text" onclick="trainingHelp()">成长规则 ${icon('right',15)}</button></div>
 <div class="trValue"><span>${majorTitle(s.major)}</span><strong>${precise(s.major)} <small>/ 100</small></strong></div>
 <div class="trTrack"><i style="width:${clamp(s.major)}%"></i>${[20,30,60,85].map(n=>`<b style="left:${n}%"></b>`).join('')}</div>
 <small>「新闻」反映采访和写稿的水平，会影响课程成绩和稿酬。</small>
 <small class="next79">${esc(message)}</small>
 </div>`
}
function trainingHelp(){
 modal('新闻与日程表现',`<div class="stack trHelp">
 ${ringPanel9(s,'detail')}
 <div class="msg">按当前状态去图书馆自习，成功或大成功的概率是 <b>${outcomeChance(s,'class')}%</b>。点上方圆环可以查看每一项的影响。</div>
 <h3>今天怎么安排</h3>
 <div>每限都会消耗饱腹。太饿时可以加餐，吃得太撑也会分心。心情每天早上刷新，心情越好，学习和工作时累积压力越慢。</div>
 <div>压力会留到第二天。想歇一歇，可以回宿舍补觉、去咖啡店坐坐，或去操场跑圈。状态很差时，有些计划可能临时改变。</div>
 <h3>五种结果</h3>
 <div>大成功、成功、普通、失败、大失败会带来不同的成长和心情变化。遇到不顺利的一限，之后可以调整日程。</div>
 <h3>专业与成长</h3>
 <div>上课、做专业作业和图书馆自习都能提升「新闻」，影响课程成绩和稿酬。智力、运动等长期属性在月底结算。</div>
 <div>交流靠倾听和表达来练习。和室友谈心、约朋友见面、接待顾客或参加社团都有效。好感记录你和某个人的关系，交流则会影响兼职邀请。</div>
 <button class="btn main" onclick="gotoPage(8)">查看周日程</button></div>`)
}
function jrSlotChanges(log){
 // Legacy saves may still include long-term values in per-slot summaries.
 const rows=runRows821(log).map(i=>[i,Object.entries(log.changes?.[i]||{})
  .filter(([k,d])=>Object.hasOwn(statLabels,k)&&!isSlow(k)&&Number.isFinite(d)&&d)
  .map(([key,delta])=>({key,label:statLabels[key],delta}))]).filter(([,changes])=>changes.length);
 if(!rows.length)return '';
 return `<details class="trLog"><summary>逐段变化 · ${rows.length} 个时段</summary>${rows.map(([i,values])=>`<div><strong>${runSlot821(log,i)} · ${esc(log.actions[i])}</strong>
 ${pickerNumbers(values,true)}</div>`).join('')}<small>显示行动与三餐的实际变化。剧情选择、习惯和日末结算另计，逐段明细保留最近 35 天。</small></details>`
}
function jrLearning(a,b){
 if(!a||!b)return '';
 const keys=['major','stress','mood',...Object.keys(skills)];
 const changes=changesSince(a,b).filter(c=>keys.includes(c.key));
 return changes.length?`<div class="trRecap"><b>成长与状态</b>${pickerNumbers(changes.map(c=>Object.hasOwn(skills,c.key)?{...c,label:c.from===0&&c.to>0?'获得「'+skills[c.key]+'」能力':skills[c.key]+'熟练度'}:c),true)}</div>`:''
}

;
// Drafts are kept out of the active save, including during the opening comic.
function identityDays(month,chosen){
 const days=monthLength[month-1]||31;
 return Array.from({length:days},(_,i)=>`<option value="${i+1}" ${Math.min(chosen,days)===i+1?'selected':''}>${i+1} 日</option>`).join('')
}
function allowRegistration(state){
 // An old save can be registered once, before it has played a personal birthday.
 return !state.identity&&!state.decisions.some(o=>o.title==='夏知晴的生日')&&
   !(state.date.endsWith('-06-16')&&(state.flow||state.pending))
}
function selectBuild979(j){
 return `<fieldset class="build979"><legend>选择初始体型</legend><small>开局后不可更改</small>
 <div class="types979">${['tall','petite'].map(key=>{
  const item=builds979[key];
  return `<label class="type979">
   <input type="radio" name="bodyType" value="${key}" ${key==='tall'?'checked':''} required>
   <span class="typeCard979"><i aria-hidden="true"></i>
    <span><b>${item.label}</b><small>${item.height} cm</small><small>${starting979(key,j).toFixed(1)} kg</small></span>
   </span></label>`
 }).join('')}</div></fieldset>`
}
function admission(j=null){
 const existing=j===null;
 if(existing&&!allowRegistration(s))return;
 const date=existing?s.date:j?'2027-06-01':'2026-09-01';
 modal(existing?'补填个人资料':'南川大学 · 入学登记',`<form id="enrollName" class="idForm">
  <div class="idCard">
   ${entryPhoto('入学照')}<div><small>南川大学　·　新闻传播系</small>
   <strong id="idLabel">夏知晴</strong><span>2026 级　/　306 寝室</span></div>
   <i aria-hidden="true">${icon('book',78)}</i>
  </div>
  <label for="idName">姓名</label>
  <input class="form" id="idName" name="hero" value="夏知晴" placeholder="输入角色名字" autocapitalize="off" autocomplete="off" maxlength="16" required>
  <div class="row"><label for="idMonth">生日</label><small>每年会有专属剧情</small></div>
  <div class="idBirthday"><select class="form" aria-label="生日月份" id="idMonth">${monthLength.map((_,i)=>`<option value="${i+1}" ${i===5?'selected':''}>${i+1} 月</option>`).join('')}</select>
   <select class="form" aria-label="生日日期" id="idDay">${identityDays(6,16)}</select></div>
  <small id="idHint" aria-live="polite"></small>
  ${existing?'':selectBuild979(j)}
  <div class="actions"><button class="btn light" type="button" onclick="${existing?'closeModal()':'starts()'}">${existing?'稍后再填':'返回'}</button>
   <button class="btn main" type="submit">${existing?'确认资料':j?'进入六月':'开启故事'} ${icon('right',16)}</button></div>
 </form>`);
 const name=$('idName'),month=$('idMonth'),day=$('idDay'),hint=$('idHint');
 function update(){
  const n=cleanName(name.value);
  $('idLabel').textContent=n||'未填写';
  const birthday=[month.value,day.value].map(x=>String(x).padStart(2,'0')).join('-');
  const leap=birthday==='02-29',year=+date.slice(0,4);
  let d=year+'-'+calendarBirthdayMD({identity:{birthday}},year);
  if(d<date)d=(year+1)+'-'+calendarBirthdayMD({identity:{birthday}},year+1);
  hint.textContent=n?'下次生日在 '+yd(d)+'。'+(leap?'平年在 2 月 28 日庆祝。':'')+(existing?'保留已有进度，只能补填一次。':'开局后姓名和生日固定。'):'请填写 1 到 8 个字，可用文字、数字、空格和间隔号。';
  hint.classList.toggle('bad',!n);
  if(!n||!validBirthday(birthday))return null;
  if(existing)return {name:n,birthday,bodyType:'tall',original979:true};
  const bodyType=$('enrollName').elements.namedItem('bodyType').value;
  return {name:n,birthday,bodyType}
 }
 name.oninput=day.onchange=update;
 month.onchange=()=>{day.innerHTML=identityDays(+month.value,+day.value);update()};
 $('enrollName').onsubmit=e=>{
  e.preventDefault();const identity=update();
  if(!identity)return name.focus();
  if(!existing)return newRun(j,identity);
  if(!allowRegistration(s))return closeModal();
  s.identity=identity;closeModal();draw();toast('个人资料已保存')
 };
 update()
}
function identityDetail(){
 return `<div class="idDetail"><span>${icon('calendar',16)}生日 · ${md('2000-'+heroBirthday(s))}</span><span>${build979(s)===legacy979?'身高 ':build979(s).label+' · '}${height979(s)} cm</span>${allowRegistration(s)?'<button class="text" onclick="admission()">补填姓名和生日</button>':'<small>2026 级 · 新闻传播系</small>'}</div>`
}

;
'use strict';
const $=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const storageKey='nanchuan.life.v4.',dlg=$('dlg');
// One short voice, no soundtrack changes or downloaded samples. Preferences belong to this device.
const sfx908=(()=>{
 const pref='nanchuan.ui.effects',Context=window.AudioContext||window.webkitAudioContext;
 let enabled=true,unlocked=false,ctx,source,idle,latest=0,cache=new Map();
 try{enabled=localStorage.getItem(pref)!=='0'}catch{}
 const allowed=()=>enabled&&!document.hidden&&chapterMusic802.allowsEffects();
 // Shape filtered noise and very brief damped mechanical transients. Do not consume game RNG.
 function sample(name){
  if(cache.has(name))return cache.get(name);
  const rate=ctx.sampleRate,duration={shutter:.168,swipe:.09,choice:.06,cloth:.18}[name];
  const buffer=ctx.createBuffer(1,Math.ceil(rate*duration),rate),data=buffer.getChannelData(0);
  let seed=749,body=0,air=0,peak=.001;
  function tick(t,pitch){
   if(t<0)return 0;
   const attack=Math.min(1,t*1800);
   return attack*(Math.exp(-200*t)*(air-body)*3.2+Math.sin(6.283185*pitch*t)*Math.exp(-133*t)*.35)
  }
  for(let i=0;i<data.length;i++){
   const t=i/rate,u=t/duration;
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const noise=seed/2147483648-1;
   body+=(noise-body)*Math.min(1,3100/rate);
   air+=(noise-air)*Math.min(1,19800/rate);
   const brush=(air-body)*Math.sin(Math.PI*u)**2;
   let y;
   if(name==='shutter')y=tick(t,920)+.5*tick(t-.012,570)+.84*tick(t-.077,690)+.25*tick(t-.092,360)+.24*brush;
   else if(name==='choice')y=tick(t,510)*.54+.24*tick(t-.010,355)+.08*brush;
   else if(name==='cloth')y=brush*(.68+.32*Math.cos(91*t))+.38*tick(t-.112,330);
   else y=brush*(1-u*.55);
   data[i]=y*Math.min(1,(duration-t)*1000);peak=Math.max(peak,Math.abs(y))
  }
  const gain={shutter:.24,swipe:.039,choice:.12,cloth:.065}[name]/peak;
  for(let i=0;i<data.length;i++)data[i]*=gain;
  cache.set(name,buffer);return buffer
 }
 function rest(){
  clearTimeout(idle);latest++;
  try{source?.stop();source=null}catch{}
  try{if(ctx&&ctx.state!=='closed')ctx.suspend().catch(()=>{})}catch{}
 }
 function arm(){
  if(!Context||!unlocked||!allowed())return;
  try{
   if(!ctx||ctx.state==='closed'){ctx=new Context();cache.clear()}
   clearTimeout(idle);idle=setTimeout(rest,4400);
   if(ctx.state!=='running')return ctx.resume()
  }catch{}
 }
 function gesture(e){
  if(!e.isTrusted||unlocked||!Context)return;
  unlocked=true;
  arm()?.catch(()=>{})
 }
 // Unlock on a real gesture (including iOS), without playing a sound on first load.
 for(const name of ['touchend','click','keydown'])document.addEventListener(name,gesture,{capture:true,passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)rest()});
 window.addEventListener('pagehide',rest);
 let last='',when=-Infinity;
 function play(name){
  if(!allowed()||!unlocked||!Context||!['shutter','swipe','choice','cloth'].includes(name))return;
  const now=performance.now();
  if(now-when<(last==='shutter'?185:85)&&name!=='shutter')return;
  if(last===name&&now-when<120)return;
  const serial=++latest;
  last=name;when=now;
  function start(){
   if(serial!==latest||!allowed()||ctx?.state!=='running'||performance.now()-now>260)return;
   try{
    const next=ctx.createBufferSource();next.buffer=sample(name);
    next.connect(ctx.destination);next.onended=()=>{next.disconnect();if(next===source)source=null};
    source?.stop();source=next;next.start();
    clearTimeout(idle);idle=setTimeout(rest,850)
   }catch{}
  }
  const ready=arm();
  if(ready)ready.then(start,()=>{});else start()
 }
 function control(phone=false){
  return '<button class="sfxSwitch908'+(phone?'':' tile')+'" type="button" role="switch" aria-checked="'+enabled+'" onclick="sfx908.toggle()">'+icon('speaker908',20)+'<span>游戏音效</span><i aria-hidden="true"></i></button>'
 }
 function toggle(){
  enabled=!enabled;
  try{localStorage.setItem(pref,enabled?'1':'0')}catch{}
  document.querySelectorAll('.sfxSwitch908').forEach(el=>el.setAttribute('aria-checked',String(enabled)));
  if(enabled)play('choice');else rest()
 }
 return Object.assign(play,{arm:()=>{arm()?.catch(()=>{})},control,toggle})
})();

// Only the chosen night look uses the original soft dialogue camera.
const lobbyActor821=(()=>{
 const motion=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
 const paused=()=>!!(motion?.matches||dlg.open||document.hidden);
 function markup(){
  const ids=wornIds(s),type=type979(s),pose=wearPose83(ids);
  if(pose==='night')return `<div id="lobbyCast821" class="petite979" data-body-type="petite" data-stance="night">
    <div id="petiteHome979" role="img" aria-label="${esc(heroName(s))}，自然姿势"></div></div>`;
  return `<div id="lobbyCast821" data-body-type="${type}"><div id="todayFigure905"
    data-ids="${ids.join(',')}" data-kg="${s.weight}" data-name="${esc(heroName(s))}"
    data-body-type="${type}" data-stance="${pose}" data-view="1" data-paused="${+paused()}">
    <div class="wcFigure" aria-hidden="true"></div><button type="button" class="wcLoader" hidden>正在载入立绘…</button>
    </div></div>`
 }
 function sync(){
  const stage=document.getElementById('todayFigure905');
  if(!stage)return;
  stage.dataset.paused=+paused();
  if(!dlg.open||!dlg.querySelector('#vnHeroStage'))wardrobeMirror.sync()
 }
 if(typeof MutationObserver==='function'){
  new MutationObserver(sync).observe(dlg,{attributes:true,attributeFilter:['open']});
  document.addEventListener('visibilitychange',sync);
  if(motion?.addEventListener)motion.addEventListener('change',sync);
  else motion?.addListener?.(sync)
 }
 return {markup,sync}
})();
 vnBind();
let inMemory=false,timer,page=0,cal=null,filter='全部',result=null;
// Legacy hooks read the live action tables after the schedule is initialized.
const SaveCodec = createSaveCodec({
 utc, copy, clothes, cat, sizes, starterOutfits, names, skills, people, cleanName,
 validBirthday, goals, acts, items, byId,
 isNightAction: id=>Object.hasOwn(nightActs75,id),
 emptySlot: slot=>plain75(slot)
});
const {applyDefaults:defaults978,prepare:prepare978,validate:valid}=SaveCodec;
function readable978(x){try{return !!prepare978(x)}catch{return false}}

// Persistence is the only layer here that reads or writes browser storage.
function get(key){
 if(vnSample||preview75)return null;
 try{return SaveCodec.decode(localStorage.getItem(storageKey+key)||'null')}catch{return null}
}
function put(key,obj){
 if(clearing802)return false;
 if(vnSample||preview75)return true;
 // Even when a backup exists, only warnOverwrite978 may unlock a damaged slot.
 if(key==='auto'&&(unreadable978||!preserve978()))return false;
 try{
  if(key==='auto'&&pre80&&preState80==='pending')fallback80();
  const data=JSON.stringify(obj);
  if(key!=='auto'||localStorage.getItem(storageKey+key)!==data)
   localStorage.setItem(storageKey+key,data);
  if(key==='auto'&&!get('saved80'))put('saved80',true);
  return true
 }catch{return false}
}
function rawAuto978(){
 if(vnSample||preview75)return null;
 try{return localStorage.getItem(storageKey+'auto')}catch{return null}
}
let original978=null, archive978=null, recent978=null, protected978=false, unreadable978=false;
function exportRaw978(raw,suffix){
 if(!raw)return;
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
 a.download='南川日记_'+suffix+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function archiveRow978(){
 const el=$('original978');if(!el)return;
 const rows=[];
 if(archive978)rows.push('<div class="row"><b>9.0.78 升级前原档</b><button class="btn" onclick="exportRaw978(archive978,\'9.0.78升级前\')">导出原档</button></div>');
 if(recent978&&recent978!==archive978&&recent978!==original978)rows.push('<div class="row"><b>最近迁移前的原档</b><button class="btn" onclick="exportRaw978(recent978,\'最近迁移前\')">导出原档</button></div>');
 if(original978&&original978!==archive978)rows.push('<div class="row"><b>本次读取前的原档</b><button class="btn" onclick="exportRaw978(original978,\'本次读取前\')">导出原档</button></div>');
 el.innerHTML=rows.join('');el.hidden=!rows.length
}
function preserve978(){
 if(!original978||protected978)return true;
 // Retain the first migration and the most recent one, including if IDB is unavailable.
 try{
  const first=archive978||localStorage.getItem(storageKey+'before978');
  const key=storageKey+(first&&first!==original978?'recent978':'before978');
  if(localStorage.getItem(key)!==original978)localStorage.setItem(key,original978);
  if(localStorage.getItem(key)===original978){protected978=true;archive978??=original978;archiveRow978()}
 }catch{}
 return protected978
}
function backup978(raw){
 if(vnSample||preview75)return;
 original978=raw;
 try{
  archive978=localStorage.getItem(storageKey+'before978');
  recent978=localStorage.getItem(storageKey+'recent978');
  if(raw&&(archive978===raw||recent978===raw))protected978=true;
  if(!window.indexedDB){preserve978();return}
  const open=indexedDB.open(storageKey+'rollback',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('archives');
  open.onerror=open.onblocked=()=>{if(!clearing802)preserve978()};
  open.onsuccess=()=>{
   const db=open.result;
   if(clearing802){db.close();return}
   try{
    const tx=db.transaction('archives',raw?'readwrite':'readonly'),store=tx.objectStore('archives');
    const getOld=store.get('before978');
    const getRecent=store.get('recent978');
    let value,last;
    getRecent.onsuccess=()=>{last=getRecent.result};
    getOld.onsuccess=()=>{
     value=getOld.result;
     if(value===undefined&&(archive978||raw)){value=archive978||raw;store.add(value,'before978')}
     if(value&&raw&&value!==raw)store.put(raw,'recent978')
    };
    tx.oncomplete=()=>{
     if(clearing802)return;
     if(value)archive978=value;
     if(last)recent978=last;
     if(raw&&value){
      protected978=true;
      if(value!==raw)recent978=raw;
      try{
       for(const k of ['before978','recent978']){
        const key=storageKey+k,local=localStorage.getItem(key);
        if(local&&(local===raw||local===value))localStorage.removeItem(key)
       }
      }catch{}
     }
     archiveRow978()
    };
    tx.onabort=()=>{if(!clearing802)preserve978()}
   }catch{preserve978()}finally{db.close()}
  }
 }catch{preserve978()}
}
function warnOverwrite978(next){
 if(!unreadable978)return next();
 ask('检测到无法读取的自动档','旧数据仍在本机。请先在「读取存档」中导出原档。确认后将用新的进度替换自动档，手动档保留。',()=>{
  if(!preserve978()){exportRaw978(original978,'未识别原档');return toast('备份空间不足，已请求导出原档，原进度未覆盖')}
  unreadable978=false;next()
 })
}
// UI state is transient. Keep the 4.0 namespace and the simulation format.
// The six underlying slots remain stable for 4.x-7.4 journals, story triggers and old saves.
const periods75=[1,3,4],groups75={study:'学习',enjoy:'休闲',career:'工作'};
const preview76=typeof location!=='undefined'&&/(?:^|[?&])night=1(?:&|$)/.test(location.search||'')&&!vnSample;
const previewCamera908=typeof location!=='undefined'&&/(?:^|[?&])camera=1(?:&|$)/.test(location.search||'')&&!vnSample;
// Same isolated preview rules as the weekend and night demos.
const look979=typeof location==='undefined'||vnSample?'':(/(?:^|[?&])look=(petite|tall)(?:&|$)/.exec(location.search||'')?.[1]||'');
const preview75=!!look979||previewCamera908||preview76||typeof location!=='undefined'&&/(?:^|[?&])weekend=1(?:&|$)/.test(location.search||'')&&!vnSample;
function off75(date){
 const md=date.slice(5);
 return dow(date)%6===0||!campusTerm(date)||md==='01-01'||md>='10-01'&&md<='10-07'||md>='05-01'&&md<='05-03'
}
const out75=(date,i)=>periods75.includes(i)&&off75(date);
const plain75=p=>p?.id==='idle75'&&!p.manual&&!p.text;
const empty75=i=>({id:naturalSlots[i],infill:true});
function watchReady(x){
 return x.id==='june'||x.date>='2026-09-04'||x.paths?.open?.home||x.paths?.done?.home
}
// The common-line catalogue governs newly made daytime plans, not the resolver.
// A saved appointment, a story or a weekend outing may legitimately use other IDs.
const coreDay9=['homework9','class','rest','coffee9','workout'];
const jobDay9=['martShift','proof','transcribe','job','tutor','assist','column','business','model','brand','live','shoot','edit','meeting'];
function dayGroup9(ctx,k){
 if(k==='workout')return 'enjoy';
 if(jobDay9.includes(k))return 'career';
 return activityGroup813(ctx,k)
}
function dayChoice75(ctx,k,i){
 if(!periods821.includes(i)||!acts[k])return false;
 if(coreDay9.includes(k))return allowed(ctx,k,i);
 // June's attendance warning is a one-off appointment. Qualified work and
 // its prerequisites belong to players who have actually opted into work.
 if(k==='consult')return allowed(ctx,k,i);
 if(k==='martShift')return allowed(ctx,k,i);
 if(!jobHunt813(ctx))return false;
 if(['shoot','edit','meeting'].includes(k)&&!canEarn813(ctx))return false;
 return (jobDay9.includes(k)||['press','retouch'].includes(k))&&allowed(ctx,k,i)
}
function cardChoices9(ctx,i){
 return coreDay9.concat(['consult','press','retouch'],jobDay9)
  .filter(k=>dayChoice75(ctx,k,i)).map(k=>[k,acts[k]])
}
function dayPlanOK9(ctx,k,i){
 return !periods821.includes(i)||k==='idle75'||dayChoice75(ctx,k,i)
}
function dayTip9(ctx,k){
 if(k==='homework9'){
  if(off75(ctx.date))return '休息日可以打磨作业，不计入上课日的提交次数。';
  const w=homeworkWeek(s,ctx.date);
  if(w&&!w.closed){
   if(w.done>=w.target)return '本周已交齐，继续打磨作业。';
   return '已交 '+w.done+' / '+w.target+' · '+md(w.due)+' 截止，缺交会扣主修分。'
  }
  return '按周提交，缺交会影响主修成绩。'
 }
 if(k==='class')return '积累智力和新闻经验，不计作业。';
 if(k==='rest')return '回宿舍睡一会儿，免费减压。';
 if(k==='coffee9')return ctx.cash<12?'点单至少需要 ¥12，余额不足。':'¥12 至 32，贪食、饱腹和余额影响点单。';
 if(k==='workout')return '运动能力越高，跑圈消耗的热量越多。';
 return acts[k]?.[7]||''
}
function oddsBadge9(ctx,id){
 return `<span class="odds9">成功率 <b>${outcomeChance(ctx,id)}%</b></span>`
}

Object.assign(acts,{idle75:['自由活动','住处',0,null,'neutral',-1,{},'给自己留一点时间。不会花钱，也不会替你决定生活倾向。']});
const idleLines75={
 study:'我打开笔记本，想起老师说的那句话。等写完最后一行，窗台上的光已经挪了半格。',
 enjoy:'我在窗边坐了一会儿，听完了一整张歌单。耳机摘下来的时候，正好有人推门回来。',
 career:'我在便签背面画了几幅分镜。收起笔的时候，纸上还空着一格，留给下次。',
 love:'我戴上耳机，把昨天没听完的情歌从头放了一遍。',
 friends:'走廊上有人讲笑话。我只听到了最后一句，还是跟着笑了好久。',
 fit:'我沿着树荫慢慢走了一圈，回来的时候觉得肩膀松快了些。'
};
function idleLine75(x,i){
 if(i===5)return '我放下手机，把明早要穿的衣服叠在床头，关了灯。';
 const lines=['我把晾好的衣服收进来，捧着一杯水发了会儿呆。','我坐在长椅上看树影一点点挪过鞋尖。','把耳机缠好又拆开，刚好等到窗外那只猫打了个哈欠。','我在手帐里夹了一片落叶，合上本子。这一页就留白吧。'];
 const n=scHash(x.date+'idle'+i);
 return n%3===0&&x.growth?.auto!==false&&idleLines75[x.goal]||lines[n%lines.length]
}
// Only player-created plans survive from an older auto-filled timetable.
// A suspended day (including unresolved story offers) must resume exactly where it was.
function upgrade75(x){
 if(x.calendar75)return;
 x.calendar75=1;
 if(x.plan?.length!==6||x.flow||x.pending)return;
 const planned=x.planned?.[x.date];
 x.plan=x.plan.map((p,i)=>{
  if(x.noon&&i<3||p.fixed||p.manual||p.repeat||p.meet||p.text||p.trip||lockedStory(x,x.date,i)||vnIsTrial(x,i)||planned?.[i]&&!planned[i].autoFill&&!p.infill)return p;
  return empty75(i)
 })
}
function base75(x,date){
 return naturalSlots.slice(0,hasExtendedDay(x,date)?8:6).map((id,i)=>{
  const p=x.routine?.[i];
  if(!p||p.trip||p.meet||p.id==='idle75'&&!p.text||i===0||i===2)return empty75(i);
  return {...p,manual:false,repeat:true}
 })
}
function dated75(x,date){
 const saved=x.planned?.[date],plan=saved&&spanPlan821(x,saved,date),base=base75(x,date);
 const a=base.map((p,i)=>!plan?.[i]||plan[i].autoFill?p:copy(plan[i]));
 return applyCampus(x,a,date)
}
function save75(d,i,p){
 if(d<s.date||d>weekLimit()||!p||i!==5||lockedStory(s,d,i))return;
 if(!allowed(pickerState(d),p.id,i))return toast('这个时段无法安排，请重新选择');
 if(d!==s.date)return saveWeekCell(d,i,p);
 if(!canEditSlot(s,i)||s.plan[i]?.fixed)return;
 const live=page===0&&s.flow?.i===i&&s.flow.wait75===i;
 s.plan[i]=p;
 closeModal();draw();
 if(live&&!plain75(p))return goDay();
 toast(plain75(p)?'已清空，到时再选':label821(i)+'已安排 · '+planName(p,i))
}
function end75(k){
 const f=s.flow;
 if(!f||f.i!==6||f.end75||s.pending||f.offer||pendingDuet906(f.log))return;
 if(k){
  if(!Object.hasOwn(acts,k)||!nightCanStay(s,f.log))return;
  if(kind76(k)===2&&isFull(s))return rejectFood827();
  if(nightExtra(s,k,f.log)===false||!f.log.late75)return
 }
 f.end75=true;delete f.wait75;closeModal();goDay()
}
function gate75(x,f){
 const i=f.i,p=x.plan[i];
 if(i===6)return !f.end75&&(!!f.log.night76||nightCanStay(x,f.log));
 if(lockedStory(x,x.date,i)||vnIsTrial(x,i)||p?.fixed||!plain75(p))return false;
 return i===5
}
function open75(i){
 if(i===6)return nightPicker(s.date,true);
 if(i===5)return nightPicker(s.date);
}
function clear75(d,i,mode){
 // An explicit free period overrides a recurring template for just this date.
 if(d===s.date)return pickSlot(i,'idle75','',mode);
 return weekPick(d,i,'idle75',mode)
}
function nightSlot812(d,p){
 const time=d===s.date?(s.flow?.i??(s.noon?3:0)):0;
 const night=p[5],after=time>=6;
 const nightLabel=after?(s.flow?.end75?'已结束':'准备入睡'):weekMeta(d,5,night).name;
 return `<button class="rhNight" type="button" onclick="${after?'goDay()':`weekTap('${d}',5)`}">${icon('star',16)}<span>${after?'23:00':'20:00'} · ${homeLabel(s)}</span><b>${esc(nightLabel)}</b>${icon('right',15)}</button>`
}
function slots75(d){
 const p=weekPlan(d),now=d===s.date;
 const ids=dayPeriods821(d),left=ids.filter(i=>(!now||!slotDone(s,i))&&!lockedStory(s,d,i));
 const rows=ids.map(i=>{
  const m=weekMeta(d,i,p[i]),past=m.cls.startsWith('past'),open=!past&&!p[i].fixed&&!lockedStory(s,d,i)&&plain75(p[i])&&m.cls!=='event';
  const label=m.name;
  const compact=p[i].trip?label.split(' · ')[0]:label;
  return `<button type="button" class="${open?'open':m.cls}" onclick="weekTap('${d}',${i})" ${past?'disabled':''} aria-label="${time821(i)} ${esc(label)}" title="${esc(label)}"><span>${ids.length===5?label821(i)+'　':''}${time821(i)}${icon(past?'check':open?'plus':'right',14)}</span><strong>${esc(compact)}</strong></button>`
 }).join('');
 return `<section class="rhythm75">
 <div class="rhHead"><b>${icon('calendar',16)}日间安排</b><small>${now?'今日':md(d)} · ${left.filter(i=>!p[i].fixed&&p[i].id==='idle75'&&!p[i].text).length} 段自由时间</small></div>
 <div class="rhRow ${ids.length===5?'rhFive821':''}">${rows}</div>
 ${nightSlot812(d,p)}</section>`
}
function demo75(){
 // Isolated session for a shareable weekend preview, outside the standard continue slots.
 s=init(false);simulate(s,'2026-09-04',true);
 page=0;onTitle=false;draw()
}
;
// Read-only support for trips booked in earlier saves. The original action
// keys, spot metadata and companion visits still settle once, at their saved time.
const outing75=(()=>{
 const times=[1,3,4],room=['ke','mian','ruo'],friends=[...room,'zhou'];
 const extras={
  go75Soup:['食堂新品投票','学校食堂',0,null,'enjoy',-3,{taste:.12,mood:2},'试喝窗口的两种新汤，投票选出下周菜单。'],
  go75Desk:['旁听公开课','教学楼',0,null,'study',4,{study:.35,major:.12},'坐在最后一排，记下一个自己想研究的问题。'],
  go75Rivers:['沿湖散步','南川湖',0,null,'fit',-6,{sport:.22,mood:2},'沿湖走到钟楼，给脑子放个假。'],
  go75Sale:['淘打折文具','校园超市',8,null,'enjoy',-3,{mood:2,discipline:.08},'挑一本适合装在外套口袋里的速记本。'],
  go75Fit:['试穿新品','商业街',0,null,'enjoy',-3,{style:.16,makeup:.05},'试几套不同风格，记住最合适的剪裁。'],
  go75Cake:['尝当日甜点','甜品街',24,null,'enjoy',-6,{taste:.17,mood:2,full:12},'一份点心计入今天的加餐。'],
  go75Taster:['试吃隐藏菜单','甜品街',12,null,'enjoy',-4,{taste:.21,cook:.06,mood:2,full:10},'常客限定小份试吃，计入今天的加餐。'],
  go75Collab:['拍甜品店宣传照','甜品街',0,null,'career',7,{cash:98,photo:.13,biz:.09},'店主会给熟悉这里的摄影师一笔拍摄费。'],
  go75Read:['窗边读书','咖啡店',16,null,'study',-5,{study:.2,aura:.15},'点一杯咖啡，把想读的那章读完。'],
  go75Taste:['尝新菜，写意见卡','周家小馆',12,null,'enjoy',-4,{taste:.14,cook:.08,mood:1,full:9},'评价今天的试菜小碗，计入加餐。'],
  go75Film:['看一场电影','电影院',36,null,'enjoy',-9,{mood:4,aura:.1},'买一张票，关掉两个小时的手机。'],
  go75Clip:['参加映后谈','电影院',24,null,'study',1,{edit:.11,major:.12},'听主创聊剪辑，试着为短片另拟结尾。'],
  go75Tour:['看布光示范','摄影工作室',0,null,'study',3,{photo:.12,camera:.07},'站在灯架旁，看看一盏灯能改变什么。'],
  go75Gym:['体验器械训练','健身房',26,null,'fit',-6,{sport:.58,discipline:.13},'跟教练练习器械动作和呼吸。'],
  go75Pier:['坐车去看灯塔','鹿港海边',96,null,'enjoy',-12,{photo:.1,mood:4},'乘傍晚的班车，在防波堤上看灯塔亮起来。'],
  go75Notes:['采集市井声音','南川老街',0,null,'study',3,{major:.19,edit:.08},'问过摊主后，录下一段南川话。'],
  go75Wheel:['乘摩天轮','游乐园',54,null,'enjoy',-9,{mood:5,photo:.07},'绕一圈，在最高处找学校的钟楼。'],
  go75Arcade:['挑战闯关赛','游乐园',32,null,'fit',-4,{mood:2,sport:.33},'投篮、套圈和迷宫，一张票三关。']
 };
 const fashions={go75White:defaultTop,go75Blue:11,go75Knit:17,go75Dress:0};
 for(const [k,n] of Object.entries(fashions))extras[k]=['购买'+clothes[n],'商业街',clothingCost(n),-4,'enjoy',-3,{style:.11,mood:2},'到店按当天推荐尺码购买，放进衣柜。'];
 Object.assign(acts,extras);
 vnActions.A+=' coffee9 daySnack night75Snack night75Porridge go75Soup go75Cake go75Taster go75Taste';
 vnActions.B+=' go75Fit go75White go75Blue go75Knit go75Dress go75Tour';
 vnActions.C+=' go75Rivers go75Gym go75Arcade';
 vnActions.D+=' homework9 night75Prep go75Read go75Notes go75Desk go75Collab go75Clip';
 const spots={};
 function add(key,area,name,symbol,tag,actions,bonus,first,third){
  spots[key]={area,name,symbol,tag,actions:actions.split(' '),bonus,first,third};
 }
 add('books',0,'图书馆','book','自习 · 志愿','class volunteer talk',{study:.45},
  '靠窗第三张桌子有一道月牙形的划痕。她顺着划痕摆好了书签。','月牙桌旁多了张小纸条。「想找上次那本书的话，在二楼东角。」');
 add('field',0,'运动场','target','散步 · 慢跑','stretch workout walk',{sport:.5},
  '跑道旁的白板上写着「最后一圈了」，下面有十几个不同笔迹的「再来」。','她擦掉昨天的回复，拿起笔，第一次写下「再来」。');
 add('canteen',0,'学校食堂','food','试吃 · 选菜','go75Soup solo',{taste:.14},
  '阿姨给她两只小碗，嘱咐她一定要先尝左边的。','公告栏里贴出了投票结果，左边那锅汤赢了三票。');
 add('classroom',0,'教学楼','backpack','旁听 · 实训','go75Desk review press seminar',{major:.25},
  '空教室的黑板上还写着半句「如果这是你的第一篇报道……」。','粉笔字后面接上了她自己的问题。下课时，有人把它抄进了笔记。');
 add('club',0,'社团活动楼','people','试吃 · 排练','club danceFit improv',{mood:3},
  '招新摊上摞着一堆传单，有人把它们叠成了纸船。','那艘歪歪的小船，现在挂在活动室门口，成了临时门牌。');
 add('lake',0,'南川湖','compass','摄影 · 漫步','go75Rivers photo date',{photo:.13},
  '湖边有只不怕人的白鹭。她停，它也停。','她举起手机，白鹭正好在木栈道尽头展开了翅膀。');
 add('market',0,'校园超市','bag','补货 · 文具','go75Sale shop',{mood:3},
  '小票背面印着一句「明天也记得吃早餐」。','店员笑着递来一张新的小票。「这张是不是还没收集到？」');
 add('dorm',0,'306 寝室','home','补觉 · 串门','rest friends quiet practice garden',{stress:-2},
  '风从纱窗钻进来，晾衣杆上的衣架叮当响。','知晴在衣架之间系了几根旧发绳。终于能安静地听见风了。');
 add('street',1,'商业街','shirt','搭配 · 买衣服','go75Fit thrift go75White go75Blue go75Knit go75Dress',{style:.2},
  '店员在试衣镜上贴了一张小纸条。「请转个圈再决定。」','店员已经记得她喜欢什么颜色，提前把衣架留在了窗边。');
 add('cake',1,'甜品街','cup','甜点 · 探店','go75Cake cafe shoot go75Taster go75Collab',{taste:.18},
  '店主在新品旁放了一本留言簿。知晴在页脚画了一颗草莓。','店主认出了那颗草莓，把手写菜单翻到背面。「这页只给熟客看。」');
 add('coffee',1,'咖啡店','work','读书 · 兼职','go75Read job',{biz:.12},
  '门上有一枚小铜铃，咖啡机喷气时，谁也听不清它响没响。','进门时，她试着把门推慢一点。柜台里有人跟着铃声抬头笑了。');
 add('kitchen',1,'周家小馆','food','试菜 · 下厨','go75Taste cook',{cook:.2},
  '黑板菜单最后一行写着「今日心情」，标价是一个笑脸。','黑板菜单的最后一行换成了她上次写在意见卡上的一句话。');
 add('cinema',1,'电影院','film','观影 · 映后谈','go75Film go75Clip',{aura:.36},
  '检票员在票根上剪出了一颗小小的星星。','检票员又剪了两颗星。「我记得，今天是第三张。」');
 add('studio',1,'摄影工作室','album','试拍 · 助理','go75Tour assist model business',{camera:.17},
  '摄影棚的地板上贴满了彩色胶带。每种颜色都标着不同的站位。','试灯的时候，她没等提醒就找到了那条淡蓝色的线。');
 add('gym',1,'健身房','zap','训练 · 游泳','go75Gym swim danceFit',{sport:.46},
  '前台给她一枚钥匙，挂绳上印着「慢慢来」。','上次调不好高度的座椅，这次一下子就卡在了熟悉的位置。');
 add('beach',1,'鹿港海边','sun','海风 · 灯塔','travel go75Pier',{mood:4},
  '车门一开，空气里都是咸味。她在海堤上捡了一块淡蓝色的玻璃。','海边小店把她攒下的三块海玻璃穿成了一串风铃。');
 add('oldtown',1,'南川老街','note','采访 · 采风','go75Notes press shoot',{major:.26},
  '卖藕的阿婆把秤放在台阶上，腾出手给她比画从前的河道。','阿婆摊开一张旧照片。如今的巷子口，过去真的停过一条船。');
 add('park',1,'游乐园','star','摩天轮 · 闯关','go75Wheel go75Arcade',{mood:4},
  '检票口画着一只倒着走的小熊，脚印一路爬上了墙。','她终于顺着脚印找到了藏在屋檐下的旧园徽。');
 const all=new Set(Object.values(spots).flatMap(o=>o.actions));
 const mandatory={cafe:'ke',date:'zhou',cook:'zhou',walk:'ruo',garden:'ruo',talk:'mian',friends:'dorm'};
 const solo=new Set(['rest','job','model','assist','business','go75Collab']);
 const outfits={books:'study',classroom:'study',studio:'looks',street:'looks',park:'sport',cake:'aura',cinema:'aura',oldtown:'aura'};
 const anchors={
  ke:['dorm market canteen','cake street park','coffee cinema canteen'],
  mian:['books classroom coffee','oldtown studio lake','books cinema dorm'],
  ruo:['field gym lake','gym club beach','lake field market'],
  zhou:['kitchen market oldtown','club kitchen street','kitchen lake cinema']
 };
 const party=k=>k==='dorm'?room:friends.includes(k)?[k]:[];
 const known=(x,k)=>k==='zhou'?!!x.flags.met:room.includes(k)&&wxReady(x,k);
 const guests=x=>friends.filter(k=>known(x,k));
 const bookedAt=(x,d,i,k)=>{
  const trip=(x.date===d?x.plan:x.planned?.[d])?.[i]?.trip;
  return trip&&Object.hasOwn(spots,trip.spot)&&party(trip.with).includes(k)?trip.spot:''
 };
 const dayHash=(d,salt)=>scHash(d+'|'+salt);
 function weather(d){
  const n=dayHash(d,'sky')%10;
  return n<4?'晴天':n<7?'多云':n<9?'小雨':[12,1,2].includes(+d.slice(5,7))?'小雪':'有风'
 }
 const wet=d=>['小雨','小雪'].includes(weather(d));
 function where(x,d,i,k){
  const time=times.indexOf(i);if(time<0||!known(x,k))return '';
  const appointment=bookedAt(x,d,i,k);if(appointment)return appointment;
  const options=anchors[k][time].split(' ');
  let dest=options[dayHash(d,k+i)%options.length];
  if(wet(d)&&['field','lake','oldtown','beach','park'].includes(dest))dest={ke:'cake',mian:'books',ruo:'gym',zhou:'kitchen'}[k];
  if(k==='zhou'&&i===4&&dow(d)===0&&x.flags.sundayDinner)dest='kitchen';
  if(k==='ruo'&&x.ruo>=40&&i===1&&!wet(d))dest='field';
  return dest
 }
 function visiting(x,d,i,spot){
  return guests(x).filter(k=>where(x,d,i,k)===spot)
 }
 function special(x,d,i){
  if(i===1&&dow(d)===0&&x.flags.marketDoc)return ['oldtown','早市跟拍',{major:.18,photo:.09},'阿婆把菜筐挪了半步，让出一个拍早市的好角度。'];
  if(i===4&&dow(d)===0&&x.flags.sundayDinner&&x.flags.met)return ['kitchen','周日晚饭',{zhou:1,trust:.35},'两个人挽起袖子，在灶台边分完了这个星期的趣事。'];
  const choices=i===1?[
   ['books','旧书交换',{study:.3},'扉页上是一幅铅笔画，她拿自己的书签换了回来。'],
   ['oldtown','早市开张',{mood:2},'摊主把开市第一声吆喝教给了她。'],
   ['field','接力练习',{sport:.36},'她替缺席的同学跑了第三棒，接力棒在掌心里还是热的。']]:
   i===3?[
    ['club','社团开放日',{mood:2},'她被拉去当新招牌的第一个观众，还帮忙把它扶正。'],
    ['street','穿搭展',{style:.12},'橱窗里的穿搭展把同一件外套穿出了四种样子。'],
    ['cake','限时试味',{taste:.12},'柜台前摆着一排小勺。她一尝就猜到了柚子皮。']]:
   [['lake','落日放映',{mood:3},'最后一缕晚霞沉下去，湖对岸亮起了一块小小的银幕。'],
    ['cinema','胶片专场',{edit:.12},'片尾的齿孔滑进画面，放映室里传来清脆的一声响。'],
    ['canteen','新菜评选',{taste:.12},'她把今天的票投给了一道险些被撤掉的家常菜。']];
  if(wet(d))return choices[i===1?0:i===3?2:1];
  return choices[dayHash(d,'event'+i)%choices.length]
 }
 function allowedTrip(x,id,i){
  if(workLock813(x,id))return false;
  if(!times.includes(i)||!off75(x.date)||!all.has(id))return false;
  if(['date','cook'].includes(id)&&!x.flags.met)return false;
  if(id==='go75Taster'&&(x.trips75?.cake||0)<3)return false;
  if(id==='go75Collab'&&((x.trips75?.cake||0)<5||x.photo<2))return false;
  if(id==='go75Pier'&&lockHint(x,'travel'))return false;
  return !lockHint(x,id)
 }
 function benefit(x,spot){
  const k=outfits[spot];
  return k&&wornBonus(x)[k]?statLabels[k]:''
 }
 function settle(x,p,i,log){
  const trip=p?.trip,place=trip?.spot;
  if(!Object.hasOwn(spots,place)||!spots[place].actions.includes(p.id))return {};
  const a=spots[place],d=x.date,ev=special(x,d,i),guest=trip.with||'',crew=party(guest),present=visiting(x,d,i,place);
  (log.with77??={})[i]=crew.length&&crew.every(k=>known(x,k))?guest:'';
  const records=x.trips75??={};
  const count=records[place]=(Number.isInteger(records[place])?records[place]:0)+1;
  let caption=count===1?a.first:count===3?a.third:'';
  if(count===3){
   fx(x,a.bonus);log.notes.push(a.name+' · 第三次到访。');log.notes.push(a.third)
  }
  if(ev[0]===place){
   fx(x,ev[2]);log.notes.push(a.name+' · '+ev[1]+'。');log.notes.push(ev[3]);if(!caption)caption=ev[3]
  }
  if(Object.hasOwn(fashions,p.id)){
   const n=fashions[p.id],size=suggestedSize(x,n);
   if(x.closet.some(c=>c.i===n&&fitInfo(x,c).ok)){
    money(x,clothingCost(n),'已有合身款式 · 原价退回');log.notes.push('这件'+clothes[n]+'已经有合适尺码，店员把钱退回了。')
   }else{
    x.closet.push(wardrobeItem(n,size,d));log.notes.push(clothes[n]+' · '+size+' 码已放入衣柜。')
   }
  }
  if(['go75Cake','go75Taste','go75Taster'].includes(p.id)){
   log.snacks.push(({go75Cake:'当日甜点',go75Taste:'试菜小碗',go75Taster:'隐藏甜点'})[p.id]);x.month.extra++;x.month.meal+=acts[p.id][2]
  }
  // A visit booked before noon can cover lunch. A spontaneous visit after
  // lunch is afternoon tea. The shared action has already paid the shop.
  if(p.id==='cafe'&&i===3&&log.meals?.length===2){
   log.snacks.push('和可可的下午茶');x.month.extra++;fx(x,{full:snackFullness(x,12)})
  }
  if(benefit(x,place)){fx(x,{mood:1});log.notes.push(a.name+' · 穿搭合适，心情好了一点。')}
  for(const k of crew){
   if(!known(x,k)||mandatory[p.id]===guest)continue;
   fx(x,{[k]:guest==='dorm'?.55:1,...(k==='zhou'?{trust:.23}:{} )})
  }
  const together=crew.length?({
   ke:place==='cake'?'可可把两只小勺排在一起。「第一口你先挑，最后一口归我。」':'可可悄悄把今天的路线改了个名，叫「下次还来」。',
   mian:['oldtown','lake','studio'].includes(place)?'雨眠把相机递给她。「你拍景，我替你把今天录下来。」':'雨眠转过录音笔，耳机里传来她们走路时一前一后的脚步声。',
   ruo:place==='field'?'若曦倒着走了两步。「今天不掐表，咱俩边走边聊。」':'若曦看了一眼手表，按灭了屏幕。「今天不用赶时间。」',
   zhou:x.flags.dating?'予安偷偷比了比两个人的步幅。走到路口时，已经踩着一样的节奏。':'予安翻开菜单背面的空白页，记下她随口提到的一句话。',
   dorm:'合照里四个人全都笑糊了。最后，大家一致决定留下这张。'
  })[guest]:'';
  if(guest==='dorm'&&['park','street','beach'].includes(place)){
   fx(x,{photo:.08,mood:1});log.notes.push('306 出游合影 · '+a.name+'，这次四个人都在照片里。')
   x.mobile.album.unshift({date:d,label:'306 出游合影 · '+a.name,caption:together+'　'+wearText(x),key:'trip',spot:place});
   if(place==='park'){log.park75=true;x.mobile.park75??=d;log.notes.push('摩天轮下的合影已存入手机相册。')}
   x.mobile.album.length=Math.min(24,x.mobile.album.length)
  }
  // A brief follow-up belongs to this completed outing, never to the map preview.
  if(guest&&together&&x.chat&&(!x.mobile.lastMeet?.[guest]||d>=shift(x.mobile.lastMeet[guest],7))){
   const line={dorm:'刚把合影存进相册了。可可，你笑得眼睛都找不到了！',ke:'刚把'+a.name+'记在我的清单里了，下次还一起去！',mian:'从'+a.name+'回来的时候，我又听了一遍那段录音。我们俩走路的节奏居然差半拍。',ruo:'下次去'+a.name+'还叫上我啊。今天跟你一起，手表都少看了好几次。',zhou:'刚刚翻到今天的小票。我在背面写了「'+a.name+'」，怕以后忘了。'}[guest];
   chatPush(x,guest,line,guest==='dorm'?'mian':guest,d);
   (x.mobile.lastMeet??={})[guest]=d
  }
  if(!crew.length&&!solo.has(p.id)&&present.length&&p.id!=='club'){
   const k=present[0];fx(x,{[k]:.35});
   const encounter='碰见了'+people[k]+'，说好下次再一起来。';log.notes.push(a.name+' · '+encounter);if(!caption)caption=encounter
  }
  if(!caption)caption=together||scLines[p.id]?.[(dayHash(d,place)+count)%scLines[p.id].length]||
   (wet(d)?'檐下的雨水排成一串，知晴给这趟出门留了一张雨天的照片。':i===4?'路灯刚刚亮起来，知晴给今天的行程画了一颗小星星。':'她在手帐上写下日期，把今天想记住的那一刻圈了起来。');
  else if(together&&count!==3)log.notes.push(together);
  return {caption,place:a.name}
 }
 return {weather,settle,allowedTrip,spots}
})();
function outingWeather(d){return outing75.weather(d)}
function outingAllowed(x,k,i){return outing75.allowedTrip(x,k,i)}
function outingSettle(x,p,i,log){return outing75.settle(x,p,i,log)}
;
// An evening occupies the existing 20:00 slot. The optional after-hours
// activity shares that day's inventory, post limit and diary.
const nightActs75={
 night75Prep:['温习功课','住处',0,null,'study',2,{study:.21,major:.04},'熟悉教材，等上过第一堂课后就能整理笔记。'],
 night75Cut:['剪辑练习','住处',0,null,'career',3,{edit:.09,major:.04},'剪一段练习素材，暂不发布。'],
 night75Snack:['吃点夜宵','住处',0,null,'enjoy',-3,{mood:1},'从背包里取一份零食。'],
 night75Porridge:['点一碗热粥','住处',12,null,'enjoy',-3,{full:15,mood:2},'夜宵单独记入账本。'],
 night75Care:['护肤保养','住处',0,null,'fit',-5,{looks:.15,mood:1},'做完简单的睡前护理，再收拾一下梳妆台。'],
 night75Call:['打电话','住处',0,null,'friends',-4,{},'选一位联系人，聊聊今天发生的事。'],
 night75Early:['提前睡觉','住处',0,null,'fit',-9,{mood:1,discipline:.2},'放下手机，今晚不再熬夜。']
};
Object.assign(acts,nightActs75);
Object.assign(weekNames,{night75Prep:'温习',night75Cut:'剪辑',night75Snack:'夜宵',night75Porridge:'热粥',night75Care:'护肤',night75Call:'通话',night75Early:'早睡'});
Object.assign(scLines,{
 night75Prep:['台灯底下，她把明天想问的两个问题写进书页的空白处。','看了半天才发现，老师说的那篇文章就印在书的扉页上。'],
 night75Cut:['知晴把走廊上的脚步声剪进了片头。再看一遍，空镜头里好像也有了人。','删掉开头的三秒钟，她忽然懂了老师说的「从中间开始」。'],
 night75Snack:['窗外最后一班校车开过去了。门边的纸袋跟着风轻轻响了一声。','知晴把台灯调暗一格，靠在椅背上，听风吹过晾衣架。'],
 night75Porridge:['粥碗热乎乎的，知晴把手心贴在纸碗外面暖了一会儿。','勺子划过碗底，最后一粒花生终于被捞了上来。'],
 night75Care:['把袖子卷到手肘，她在有点起雾的镜子上画了张笑脸。','一支快用完的乳液，倒过来放了半天，刚好够今晚用。'],
 night75Call:['通话刚接通，可可就让大家评理。她和若曦已经为最后一块饼干争了十分钟。','雨眠把摄像头对着窗外。原来从两个阳台，都能看到同一盏红灯。'],
 night75Early:['闹钟定好，手机倒扣在桌面上。今天的事，就到这里吧。','台灯按灭后，知晴听了一会儿窗外的树叶声，慢慢睡着了。']
});
Object.assign(paths,{
 n75Moon:'M20.9 14a9.2 9.2 0 1 1-11-11 8 8 0 0 0 11 11ZM17 3v5m-2.5-2.5h5',
 n75Leaf:'M3 21C6 15 10 11 16 8M6 17C2 6 12 6 21 3C20 10 20 22 6 17Z',
 n75Run:'M13 6a2 2 0 1 1 4 0 2 2 0 1 1-4 0ZM4 13l4-4 4 1 4 4 4-1M12 10l-3 6 5 1 2 5M9 16l-3 4H2'
});
function nightAllowed(s,k,i){
 return i===5&&Object.hasOwn(nightActs75,k)
}
function nightFood75(s){
 return [1,2,4,5,6,7,8,9,10,11].some(i=>s.stock[i]>0)
}
function nightCanStay(s,log=s.flow?.log){
 return !!log?.keys?.[5]&&!pendingDuet906(log)&&!log.late75&&!['spa','night75Early'].includes(log.keys[5])&&s.stress<85
}
function nightSettle(s,p,log){
 if(p.id==='night75Snack'){
  const food=snack(s);
  if(food){
   log.snacks.push(food);log.notes.push('夜宵 · 从背包取出一份'+food+'。')
  }else log.notes.push('零食已经吃完了，今晚倒了一杯温水。')
 }else if(p.id==='night75Porridge'){
  log.snacks.push('热粥');s.month.extra++;s.month.meal+=acts[p.id][2]
 }
}
// Late activities stay indoors, cannot duplicate the main choice, and
// cannot trigger an extra outing, meal or appearance at an event.
function nightCategory75(k){
 return ({review:'notes',night75Prep:'notes',edit:'cut',night75Cut:'cut',night75Snack:'snack',night75Porridge:'snack',friends:'chat',night75Call:'phone',talk:'chat'})[k]||k
}
function nightLateOK75(s,k,log){
 return nightCanStay(s,log)&&
  ['friends','night75Call','night75Prep','review','night75Cut','edit','home','night75Care','night75Snack','night75Porridge','stretch','journalLove','quiet','letter','proof','transcribe'].includes(k)&&
  nightCategory75(k)!==nightCategory75(log.keys[5])&&allowed(s,k,5)&&
  (k!=='night75Snack'||nightFood75(s))&&(!acts[k][2]||s.cash>=acts[k][2])
}
function nightExtra(s,k,log,who78,interactive=false){
 if(kind76(k)===0){
  const people=talkPeople78(s,k==='friends'?'in':'call',true);
  if(!people.length||who78&&!people.includes(who78))return false
 }
 if(kind76(k)===2&&isFull(s))return false;
 if(!nightLateOK75(s,k,log))return false;
 const before=beforeAction79(s);
 // action() appends to actions, while the schedule owns keys and intent.
 // Keep the six ordinary cells aligned and record the extra work in notes.
 const attempt=startProject9(s,log,5,{id:k},false,true);
 const extra={...log,actions:[]};
 const actual=action(s,{id:k,manual:true},5,extra);
 if(extra.posted)log.posted=true;
 if(extra.practice813)log.practice813=extra.practice813;
 log.preFood76=log.snacks.length;
 nightSettle(s,{id:actual},log);
 story76(s,actual,log,before,true,who78,interactive);
 delete log.preFood76;
 log.late75=actual;
 endProject9(s,log,5,{id:k},actual,pendingDuet906(log)?null:attempt,true);
 delete log.bedtimeFood827;discomfort827(s,log,before,s);
 const effects=changesSince(before,s).filter(e=>!['full','mood','stress'].includes(e.key)).map(e=>e.label+' '+deltaText(e));
 if(!pendingDuet906(log))log.notes.push('熬夜 · '+(log.late76?.mode78?log.late76.title:acts[actual][0])+(effects.length?'（'+effects.join('，')+'）':'')+'。熬夜后会更累。');
 return true
}
// Night actions reuse 7.5 activity ids for saves, attendance and the four routes.
const nightKinds76={friends:0,night75Call:0,review:1,night75Prep:1,night75Snack:2,night75Porridge:2,stretch:3};
const nightTitles76=['当面聊天','复习功课','吃点夜宵','睡前拉伸'];
const kind76=k=>Object.hasOwn(nightKinds76,k)?nightKinds76[k]:-1;
function keys76(x){
 return [x.flags.together||x.flags.newHome?'night75Call':'friends',allowed(x,'review',5)?'review':'night75Prep',nightFood75(x)?'night75Snack':'night75Porridge','stretch']
}
function nightAction76(x,p){
 const group=kind76(p.id);
 if(group<0||p.fixed||p.meet||p.text&&!p.n76)return p;
 if(group===0)return resolveChat78(x,p);
 // Recheck inventory at 20:00. A prepaid plan never silently turns a free snack into a purchase.
 const key=keys76(x)[group];
 if(group===2&&key==='night75Porridge'&&p.id==='night75Snack')return {...p,id:'night75Snack'};
 if(group===2&&p.id==='night75Porridge')return p;
 return {...p,id:key}
}
function dice76(x,rows,previous){
 let pool=rows.filter(row=>row[1]>0);
 if(pool.length>1&&previous)pool=pool.filter(row=>row[0]!==previous);
 let v=random(x)*total(pool.map(row=>row[1]));
 for(const r of pool)if((v-=r[1])<=0)return r;
 return pool.at(-1)
}
// Story odds use the state before the action. No preview or render consumes random numbers.
const talkLines78={
 ke:{
  in:[
   ['最后一块','这块饼干咱俩怎么分才公平？','你掰我挑！哎，掉的那一小块归裁判，也就是我。','掰开吧，我拿小的就行。','你拿走吧。我说了好几遍，今晚真吃不下了。'],
   ['表情包','可可，我刚学会你那个瞪眼的表情了。','再来一遍！等我把前置打开，咱俩拍个双人版。','有点像。嘴再圆一点。','原来我生气的时候，你都在看这个啊。'],
   ['小卖部','要是咱俩开个小卖部，你管什么？','进货！你管收钱，顺便管住我别拆包装。','算账吧，我找零还挺快的。','今天一对账，我连小卖部这三个字都不想听了。'],
   ['绕口令','刚才那句绕口令，你敢不敢再说一遍？','葡萄皮不吐葡萄……等下，给我一次复活的机会！','我就记得头两个字了。','不说了，刚才你笑得我脸都烫了。'],
   ['枕边电台','要是现在能点歌，你想听我唱哪首？','就你洗头时哼的那首！我终于能听到副歌了。','随便哼两句吧，轻一点。','我头疼了一下午，今晚能不能安静点？'],
   ['手心里的字','手伸过来，猜猜我写了个什么字。','是糖！你写错一笔我都认得。换我给你写。','好像是个名字？没猜出来。','好痒呀，别挠了。我真的不喜欢这个。']
  ],
  call:[
   ['神秘脆响','听得见吗？猜猜我在吃什么。','第一口像薯片，第二口像苹果。你不会左右手各拿了一样吧？','有点脆，米饼？','你先嚼完再说，耳机里这声儿也太响了。'],
   ['取餐名字','你点单时给自己取过什么名字？','本来叫漂亮姐姐。店员喊了三遍，站起来七个人。','就留个唐字，省事。','别提了，上回那张小票被人拍下来传了一圈。'],
   ['来电铃声','我想把你的笑声设成来电铃声，行吗？','行！别用上次那个，我现在给你笑个立体声的。','只给我这个号码用就行。','不行。那段录音你还留着啊？'],
   ['梦里开席','昨晚梦见你请客，我还没点菜就醒了。','怪不得我也没吃上！快说店名，咱俩今晚接着梦。','估计是你睡前看吃播看饿了。','怎么连做梦都要我请呀，我这月快见底了。'],
   ['第一句话','你拿起电话怎么知道是我？我都没出声。','你开口前会先偷偷笑一声。喏，又来了！','屏幕上写着你的名字嘛。','我都喂了好几声了，还以为耳机又坏了。'],
   ['没讲完的事','你白天说的那件好笑的事，后来呢？','后来我才发现，跟我挥手的是橱窗里的我自己。','后来就各走各的了，没什么啦。','我那会儿正想讲，你打断我两回。现在忘光了。']
  ]
 },
 ruo:{
  in:[
   ['单脚挑战','咱俩单脚站，先晃的人去关灯？','行。你可以扶我一下，就一下啊。','关个灯而已，我去吧。','今天腿已经够酸了，别什么都拿来比。'],
   ['松掉的鞋带','你看，我这样系是不是就不会散了？','就差一下。来，最后绕两圈。好了，明早咱俩试试？','差不多。多出来的塞到两边。','你踩着我的鞋了，先抬一下脚。'],
   ['五分钟','你手表怎么每隔五分钟就响一下？','提醒我抬头。正好，你也歇一下，一起去窗边看看。','我设错了，本来想定五十分钟。','我知道响了。哪儿关啊，越按越响。'],
   ['比赛前夜','比赛前紧张的时候，你都怎么睡着的？','跟人说一声我害怕。挺管用。你今晚也有事？','闭眼数呼吸，数到哪儿算哪儿。','今晚不想聊比赛，刚把那点事忘了。'],
   ['反方向','你散步也习惯逆时针走吗？','你发现了？下次你带路，我试试反着来。','大概吧，跑道上走惯了。','随便走走也要被人盯着看啊？'],
   ['红笔画圈','这几天怎么都让你用红笔圈起来了？','我休息的日子。以前总忘，得跟训练一样认真排。','是我的私人安排。','先把本子合上吧，这页我不想给别人看。']
  ],
  call:[
   ['听脚步','你在走路吧？我好像听到脚步声了。','对。等会儿，我把耳机戴上，陪你走到路口。','刚上完楼，已经到门口了。','正赶车，气都喘不匀，先挂了。'],
   ['第一公里','我一开始跑得挺快，后面就跑不动了。','下回试试看，跑着还能跟我拌嘴，就差不多了。','第一公里放慢点，别急。','你每次都跟着最快的人冲出去，我说了也没用。'],
   ['奖牌背面','你的第一块奖牌还留着吗？','在我妈那儿。背面歪歪扭扭刻着她给我写的名字。','留着，在一个旧鞋盒里。','搬家时弄丢了。算了，想起来就心烦。'],
   ['不用计时','给你一个完全不用看表的早上，你会干嘛？','睡到自然醒，去买两份豆浆。另一份给你。','可能还是那个点就醒了。','我今天就想早点睡，明早的事明早再说吧。'],
   ['终点那边','要是我去给你加油，站在哪儿你能看见？','最后一个弯道。你一喊，我就知道快到了。','看台哪儿都行，我跑的时候不抬头。','千万别喊我的名字。上次一分神，节奏全乱了。'],
   ['慢下来的歌','你跑步的歌单，最后怎么有首慢歌？','提醒我该走回去了。你还真从头听到尾了啊。','随机放进去的，懒得删了。','你也觉得不搭？我都听人念叨一整天了。']
  ]
 },
 mian:{
  in:[
   ['窗上的倒影','你看玻璃里，咱俩好像坐在云上。','别动。等那朵云过来，给你拍一张靠着月亮的。','把灯关一盏，能看得更清楚。','先别拉窗帘，对面看得见这边。'],
   ['借一只耳朵','耳机分我一边？我听听你在剪什么。','左边给你。听到那声笑了吗？你笑到一半，还打了个嗝。','还在对声音，你听到的都是风。','这段还没问过人家能不能给别人听。'],
   ['不许眨眼','我模仿你拍照时的样子，像不像？','像。尤其是拍完假装很满意，偷偷又补一张。','拿相机那只手反了。','别学了。我也知道自己眯眼睛不好看。'],
   ['静音片段','这一段怎么突然没声音了？','我想让人看她的手。你看，她把票攥皱了。','还没配好，先空着。','啊，轨道被我关了。刚才那一遍白导了。'],
   ['画里的猫','你在纸角画的这只猫，怎么只有半截？','你把下一页翻过来。嗯，尾巴在你手里。','画到这儿就没地方了。','那是只狐狸。我擦了三次，还是像猫。'],
   ['三秒钟','刚才我说完话，你怎么一直没接？','想记住你刚才的表情。好了，你接着说。','我以为你还没说完。','你已经替我把答案说完了，我还能说什么呢？']
  ],
  call:[
   ['电话里的海','你听，我这边像不像海浪？','像。先别告诉我是什么，让我再听一会儿。','像风，也有点像水。','有点刺耳。把手机拿远一点好吗？'],
   ['留一张','如果相册只能留一张照片，你会选哪张？','一张拍糊的全家福。那天连拍照的人都跑进来了。','先按日期排一下吧，太多了。','今晚别问这个。刚弄丢一张存储卡。'],
   ['片尾字幕','你看电影为什么总等字幕走完才起身？','我在找跟我同名的人。昨天找到了，管烟火的。','听完最后那支曲子。','一个人坐会儿。我不太想一散场就聊感想。'],
   ['口袋误拨','刚才我打过去那通电话，你听见什么了？','你跟自动门说了声谢谢。放心，我没录。','一阵布料摩擦的声音。','我喊了你半天，还以为你出什么事了。'],
   ['声音的颜色','闭上眼，你觉得我的声音是什么颜色？','橘子剥开的那一下。比橙色浅一点。','得看你在说什么。','我今天听了一天人声，耳朵想休息了。'],
   ['消失的月亮','我刚要拍月亮，它就被云挡住了。','那先别挂。等它出来，咱俩一起按快门。','我这边也阴了。','你刚刚有在听我说话吗？']
  ]
 },
 zhou:{
  in:[
   ['两只杯子','咱俩的杯子又弄混了，怎么办？','你看底下。我画了两张脸，笑得特别开心的那只是你的。','明天在杯底写个字吧。','我刚洗完一对，你怎么又拿了两只出来？'],
   ['冰箱留言','冰箱上这张空白便签，是留给我的吗？','嗯。上半张写你想吃的，下半张我给你回信。','买东西用的，缺什么就记上。','本来写了几行，想想还是撕了。今晚先不说了。'],
   ['厨房伴奏','你切菜的时候是不是偷偷跟着歌打拍子？','听出来了？你敲两下碗，咱俩把这段接上。','嗯，这首听习惯了。','先别逗我，手里还拿着刀呢。'],
   ['沙发中间','我把靠垫挪走一点，给你腾个位置？','我坐这儿正好。毯子一人一半，脚伸过来吧。','你坐吧，我还有点东西要收。','我想一个人安静会儿，今天店里太吵了。'],
   ['谁来洗碗','我洗碗你擦干，比猜拳快吧？','成交。你洗多久，我就在这儿陪你聊多久。','行，抹布在水池边。','昨天也是我擦的。说好轮着来，你忘啦？'],
   ['钥匙的声音','我在屋里一听开门声就知道是你。','我也能听出来。你每次都得在包里翻半天。','这把锁确实有点响。','又吵到你了？我已经很小心了。']
  ],
  call:[
   ['小馆的门铃','刚才那声叮，是有人进店了吗？','是我拿勺子敲的。你在电话那头也听得出来啊。','嗯，刚来一桌。','一下来了好几桌，我得去帮忙了。'],
   ['夜里的菜单','如果只能留一道家常菜，你选哪道？','番茄炒蛋。小时候我妈忙，就把锅铲递给我。你呢？','蛋炒饭吧，做得快。','今天报了一天菜名，咱们换个话题好吗？'],
   ['没响的闹钟','你早起开店，靠几个闹钟？','一个。我妈在楼下喊我全名，比什么都管用。','两个，隔五分钟。','今天一个都没听见。被念了一早上，别笑我了。'],
   ['甜还是咸','豆花要甜的还是咸的？想听听你的理由。','先咸后甜。这样我就有理由点两碗，分你一半。','看哪口锅先开吧。','我刚劝完两个争这个的客人，饶了我吧。'],
   ['这口锅','电话里怎么咣当一声，没事吧？','没事，锅盖掉了。它比我着急接你电话。','我在收拾灶台，碰了一下。','先挂一下，东西撒了一地，我得收拾。'],
   ['打烊以后','一天忙完，你最喜欢哪一会儿？','灯关了一半，坐在门口吹风。要是还有人打来电话，就像现在。','换下围裙的那一下。','今天还没忙完，账对了三次都不对。']
  ]
 },
 su:{
  call:[
   ['校服口袋','你还记得高中校服里那个小暗袋吗？','记得！我替你藏过刘海夹，毕业那天才翻出来。','缝在左边的，大小刚好放饭卡。','我那件没缝好，饭卡掉进夹层，拆了半天。'],
   ['蓝色的名字','灰里透点蓝的颜色，你会给它起什么名？','快下雨。够直白吧？咱俩以前一看这颜色就往家跑。','先发张自然光下的照片我看看。','我刚给八种白色起完名字，脑子已经空了。'],
   ['衣架在响','你那边叮叮当当的，又在整理衣服呀？','给衣架排队呢。天哪，这件衬衫还是你陪我挑的！','嗯，在按颜色分。','整排衣架倒了。先不聊了，我得把它们扶起来。'],
   ['毕业照','我翻到毕业照了，你猜我先看见了谁？','我！你偷偷在我头顶比了个兔耳朵，别以为我不知道。','咱俩班主任吧，站在正中间。','千万别发群里。那天的刘海我到现在都不想看。'],
   ['一颗纽扣','衬衫少了颗扣子，找不到一样的怎么办？','把最上面那颗也换了。挑两颗你喜欢的，看着就像特意配的。','先翻翻洗标后面，常有备用的。','电话里我看不到呀。你把照片发来，等我忙完再看。'],
   ['换个角色','要是咱俩互相搭一身衣服，你敢穿出门吗？','敢。你负责挑，我负责找一面能拍下两个人的镜子。','鞋得我自己选，别的都行。','先说好，别拿我试你那些奇怪的搭配。']
  ]
 },
 wang:{
  call:[
   ['采访的开头','老师，我一拿出录音笔，对方就不说话了。','你观察到了，这就很好。先收起来，问问他愿不愿意只聊聊天。','先问对方，做笔记方不方便。','他不愿意就停。别为了填满提纲一直追问。'],
   ['迟到的快门','老师，总是人走了，我才想起按快门。','那就看看他留下了什么。椅子还在晃吗？','下回先把相机拿在手里。','你总盯着屏幕看上一张，当然赶不上下一张。'],
   ['改了五遍的开头','老师，我的开头改了五遍，总觉得太长。','给我念一遍。你第一次想换气的地方，咱们停一停。','先放一晚，明早再读。','我今晚没法逐句帮你改。先把事情讲明白。'],
   ['空镜头','老师，拍了半天，最喜欢的镜头里一个人也没有。','有意思。那你告诉我，谁刚刚离开了画面？','空镜头也可以用，看前后怎么接。','先别急着挑好看的。你原本想拍的事呢？'],
   ['笔记本的边角','老师，您采访时为什么只写半页纸？','留半页给回来的路上。好问题常常在公交车上才想起来。','右边要补时间和地名。','我在赶稿。这个问题，咱们找个白天聊吧。'],
   ['一张旧照片','老师，没有拍摄日期的老照片还能用吗？','可以从店招和街名查起。查清楚的过程也值得写。','先找照片的主人核实一下。','别凭印象填日期。没核实的东西，先别往外发。']
  ]
 }
};
// The eligibility list is shared by the planner, live choices and late actions.
function talkPeople78(x,mode,late=false){
 if(!['in','call'].includes(mode))return [];
 const past=late?x.flow?.log?.night76:null;
 const home=x.flags.together||x.flags.newHome;
 const candidates=mode==='call'?['ke','ruo','mian','zhou','su','wang']:home?['zhou']:['ke','ruo','mian'];
 return candidates.filter(k=>chatAllowed(x,k)&&past?.who!==k)
}
function resolveChat78(x,p){
 const target=p.who78;
 if(!target){
  // A 7.7 save could ask for a group chat without identifying the person.
  return {...p,id:p.id==='night75Call'||x.flags.together||x.flags.newHome?'night75Call':'friends'}
 }
 if(p.id==='friends'&&talkPeople78(x,'in').includes(target))return p;
 if(talkPeople78(x,'call').includes(target))return {...p,id:'night75Call'};
 return {id:'idle75',fallback:true}
}
function talkRecent78(x,who){
 let n=0;
 for(const day of (x.logs||[]).slice(-3)){
  if(day.night76?.who===who||day.late76?.who===who)n++
 }
 return n
}
function talkOdds78(x,who,mode,late=false){
 const closeness=clamp((x[who]-30)/60,-.5,1);
 const strain=clamp((x.stress-35)/55,0,1);
 const weary=clamp((50-x.mood)/45,0,1);
 const pressure=Math.round(strain*17+weary*8)+(late?9:0)+(mode==='call'?5:0);
 const recent=talkRecent78(x,who);
 const bad=clamp(Math.round(15+pressure+recent*3-closeness*7),5,55);
 const good=clamp(Math.round(50-pressure+closeness*12-recent*5),10,Math.min(72,80-bad));
 return [good,100-good-bad,bad]
}
function talkStory78(x,k,log,before,late,target,interactive=false){
 const slot=late?'late76':'night76',mode=k==='night75Call'?'call':'in';
 const list=talkPeople78(x,mode,late);
 const room=list.filter(w=>wxRoommates.includes(w));
 const who=target||pick(x,room.length?room:list);
 if(!list.includes(who))return null;
 const odds=talkOdds78(x,who,mode,late),roll=random(x)*100;
 const outcome=Number.isInteger(x._grade9)?(x._grade9>=3?0:x._grade9===2?1:2):roll<odds[0]?0:roll<100-odds[2]?1:2;
 const topics=talkLines78[who][mode];
 if(!x.chatTopics78||typeof x.chatTopics78!=='object'||Array.isArray(x.chatTopics78))x.chatTopics78={};
 const recent=x.chatTopics78[who+mode],last=Array.isArray(recent)?recent.slice(-3):[];
 const index=pick(x,topics.map((_,i)=>i).filter(i=>!last.includes(i)));
 if(interactive&&mode==='in'&&duetScripts906[who]?.[index]){
  x.chatTopics78[who+mode]=[...last,index].slice(-3);
  return beginDuet906(x,log,slot,who,index,late,roll)
 }
 const [topic,me,...replies]=topics[index],reply=replies[outcome];
 const person=people[who],title=(mode==='call'?'通话':'夜聊')+' · '+person;
 const line='我「'+me+'」 '+person+'「'+reply+'」';
 const scale=1-.15*talkRecent78(x,who);
 const delta=precise(outcome===2?-(.55+.5*random(x)):scale*(outcome===0?1.2+random(x)*.6:.35+random(x)*.3));
 const changes=[
  {mood:2,stress:-4},
  {mood:1,stress:-1},
  {mood:-2,stress:3}
 ][outcome];
 fx(x,applyGrade(x,{...changes,[who]:delta},k));
 accrueTrait(x,'communication',talkPractice19(mode,outcome));
 const invite=outcome===0&&room.includes(who)&&random(x)<.18;
 if(invite)chatPush(x,who,'有空碰个面吧？点「约见面」，挑个咱们都方便的时间。',who,x.date);
 const hint=invite?'收到了'+person.slice(1)+'的微信邀约':['聊得投缘','聊了几句','气氛有点僵'][outcome];
 const id=invite?'invite':['chatter','quiet','misread'][outcome];
 x.chatTopics78[who+mode]=[...last,index].slice(-3);
 (x.lastNight76??={})[0]=id;
 if(!late)log.actions[5]=title;
 return log[slot]={id,family:0,mode78:mode,who,outcome78:outcome,topic78:index,title,line,hint,work79:'交流↑',
  delta:Object.fromEntries(changesSince(before,x).map(c=>[c.key,c.delta]))}
}
function talkBubble78(rec){
 const topic=talkLines78[rec.who]?.[rec.mode78]?.[rec.topic78];
 if(!topic||!Number.isInteger(rec.outcome78)||rec.outcome78<0||rec.outcome78>2)return '<p>'+esc(rec.line)+'</p>';
 return `<div class="t78Conversation">
  <div class="t78Mine">${esc(topic[1])}</div>
  <div class="t78Other">${phFace(rec.who)}<span>${esc(topic[2+rec.outcome78])}</span></div>
 </div>`
}
function story76(x,k,log,before,late=false,who78,interactive=false){
 const family=kind76(k); if(family<0)return null;
 const slot=late?'late76':'night76';if(log[slot])return log[slot];
 if(family===0)return talkStory78(x,k,log,before,late,who78,interactive);
 const {stress,discipline,lazy,greed,full,mood,ke,mian,ruo}=before;
 const tired=clamp((stress-40)/75+(50-mood)/160,0,1),strain=clamp(stress/75,0,1),focus=discipline/100;
 const close=(ke+mian+ruo)/300,hungry=1-full/100;
 const distant=!!(x.flags.together||x.flags.newHome);
 const prior=x.lastNight76?.[family];
 let rows=[],food='';
 const option=(id,w,title,lines,change,note='')=>rows.push([id,w,title,lines,change,note]);
 if(family===1){
  const classToday=log.keys.includes('class'),tried=log.keys.includes('review')||log.keys.includes('night75Prep');
  const focused=focus*(1-.67*tired)*(1-.48*strain);
  option('tidy',30,'给这一页折个角',['我用一张便签把今晚的内容压缩成三行。明天翻开书，第一眼就能看见。','把两页笔记对齐，才发现自己把同一个日期写错了两次。还好今晚翻了书。','我把最难记的那个词写在书签上，夹在明天第一节课要用的那页。'],{study:.02,major:.01});
  option('click',5+focused*34+(classToday?13:0),'原来是这个意思',[classToday?'老师白天那句「先找谁在说话」，终于和书上的例子对上了。我一口气改完了整段导语。':'把课本里的例子换成校门口那家店，卡了半天的问题忽然就通了。','试着把整段讲给一个没听过课的人，我终于发现自己漏掉了哪一步。'],{study:.13,major:.08,discipline:.09,stress:-3,mood:2},classToday?'白天的课派上了用场':'专心读完了难点');
  option('doodle',6+strain*15+(1-focus)*20+(tried?9:0),'页边多了一只猫',['再低头时，我在书页边上画完了猫的一家。题目还停在第一行。','楼下打球的声音停了。原来我已经盯着窗外发了十分钟的呆。'],{study:-.055,major:-.025,stress:2},tried?'今天已经复习过了':'注意力跑远了');
  option('doze',1+tired*40+(late?12:0),'脸上印着半行字',['再睁眼时，笔尖已经在纸上洇出一个黑点。我揉揉脸，决定明天再看这一节。','纸页被压出一道褶子。低头一看，最后一个字拖着好长一条尾巴。'],{study:-.08,major:-.04,stress:-2,discipline:-.08},stress>=60?'压力偏高，趴着睡了一小会儿':'困意来得太快了');
  option('share',!distant?7+close*12:0,'两个人的错题本',['雨眠把本子推过来，「你看这两道题像不像？」我们交换了错题，竟然一人会一道。','雨眠听我讲完，把最后一句圈了起来。「这句放在最前面，读起来是不是更顺？」'],{study:.07,major:.035,mian:.65,stress:-2});
 }else if(family===2){
  food=k==='night75Porridge'?'热粥':log.snacks.at(-1);
  if(!food||k==='night75Snack'&&log.snacks.length===(log.preFood76||0)){
   option('empty',1,'只剩一杯温水',['翻了翻抽屉，才想起来最后一份零食已经吃掉了。我接了杯温水。'],{mood:-1},'没有消耗零食，也没有扣款')
  }else{
   const snackName=food==='热粥'?'一碗热粥':food;
   option('bite',32,'给今天收个尾',['窗外最后一班校车拐过路口。我慢慢吃完了'+snackName+'，收好桌上的书。','等一首歌听完，眼前的'+food+'也刚好见了底。今晚的分量正合适。'],{stress:-1});
   option('flavour',8+hungry*24,'记住这个味道',['今晚的'+food+'格外合心意。我在手帐上给它画了颗小星星。','第一口就觉得选对了。下次写美食稿，我要把今晚的'+food+'写进去。'],{taste:.06,mood:2,stress:-2},hungry>.5?'正好有点饿':'想到了一个选题');
   option('shareFood',!distant&&!isFull(x)?6+close*22:0,'枕边的小纸包',['「你吃你的，我这个也分你一半。」可可把两块小饼干放在我手边，顺便要走了今晚的歌单。','可可从柜子里摸出一包小饼干，「来，尝尝我老家寄来的。」袋子绕了寝室一圈。'],{full:snackFullness(x,6),ke:.7,mood:1},'可可分来了小饼干');
   option('delivery',x.mobile?.ordered!==x.date&&x.cash>=16&&x.full<95&&!late?3+greed*.21+hungry*8:0,'夜宵群还亮着',['刚吃完'+food+'，外卖群就弹出一张焦糖布丁的照片。店家还在接单，要再点一份吗？'],{mood:1},'要不要加点，由你决定');
   option('full',fullnessLevel(x)>85?2+clamp((full-50)/40,0,1)*42+greed*.04:0,'好像有点撑',['晚饭还没消化完，'+food+'又下了肚。我靠在椅背上坐了好一会儿。','刚吃完还想再来一点，过了一会儿才觉得撑。还是把剩下的留给明天吧。'],{},'今晚吃得有点多');
  }
 }else{
  const busy=log.keys.some(h=>['workout','swim','danceFit','go75Gym','go75Arcade','go75Rivers'].includes(h));
  option('ease',30,'松开肩膀',['我跟着窗外路灯亮起的节奏慢慢呼吸，听见肩膀轻轻响了一声。','从脖子慢慢伸展到脚踝，才发现自己坐了一整天，肩膀一直耸着。','把椅子往桌下一推，刚好空出一张瑜伽垫的位置。今天的最后一组，慢慢做完。'],{stress:-1});
  option('flow',5+focus*18+before.sport*.14,'刚好一首歌',['一首歌结束的时候，我居然把上次没完成的动作稳稳做完了。','这次没有急着数完十下。吸气，停一下，再慢慢呼出来。窗上的倒影比上周稳了些。'],{sport:.09,stress:-3,mood:1,discipline:.05},'动作比平时更稳了');
  option('half',3+lazy*.2+tired*24,'垫子变成了床',['做完一边，我告诉自己躺十秒就换另一边。等我摸到手机，已经过去了十分钟。','抬手，放下，再抬手。第三次没能抬起来，索性躺在垫子上看了一会儿天花板。'],{sport:-.08,stress:1,lazy:.06},'只做完了半组');
  option('together',!distant?4+ruo*.25:0,'两张垫子并在一起',['若曦挪开椅子，在我旁边铺开垫子。「你数前半，我数后半。」最后两下，我们都笑得数不清了。','若曦跟着音乐带我做完一组，最后一起趴在垫子上，谁也不愿意先起来收拾。'],{sport:.05,ruo:.85,mood:2,stress:-2});
  option('recovery',busy?33:4,'把白天的疲惫放下',[busy?'小腿还有点酸。我把动作放慢，白天运动留下的紧绷感一点点散开了。':'我把动作放得很慢。远处的窗户一扇扇暗下去，白天那些事也终于安静了。'],{stress:-4,sport:-.025},busy?'白天运动后，今晚多缓了一会儿':'留了一点安静给自己');
 }
 const g=x._grade9;
 if(Number.isInteger(g)){
  const good=g>2,bad=g<2;
  const sets=family===1?good?['click','share']:bad?['doodle','doze']:['tidy']:
   family===2?good?['flavour','shareFood','delivery','bite']:bad?['full','empty','bite']:['bite','empty']:
   good?['flow','together','recovery','ease']:bad?['half']:['ease'];
  const choices=rows.filter(r=>sets.includes(r[0])&&r[1]>0);if(choices.length)rows=choices
 }
 const [id,,title,lines,adjust,hint]=dice76(x,rows,prior);
 const changes={...adjust};
 if(family===3&&changes.sport>0)changes.sport=precise(changes.sport*clamp((88-x.sport)/20,.12,1));
 if(family===1&&changes.major>0)changes.major=precise(changes.major*learningRate(x,'major'));
 if(family===1&&changes.stress<0)delete changes.stress;
 if(family===1||family===3){
  for(const key of family===1?['study','major']:['sport']){
   const gain=precise(isSlow(key)?slotGain79(x,before,key):x[key]-before[key]);
   if(gain>0)changes[key]=precise(clamp(gain*(.9+random(x)*.2)+(changes[key]||0),.01,2)-gain)
  }
 }
 if(id==='shareFood'){log.snacks.push('可可的小饼干');x.month.extra++}
 fx(x,changes);
 (x.lastNight76??={})[family]=id;
 const line=heroLine(x,pick(x,lines));
 const rec={id,family,title,line,hint,delta:Object.fromEntries(changesSince(before,x).map(c=>[c.key,c.delta]))};
 const practice=progress79(x,before);
 if(practice)rec.work79=practice;
 if(family===2&&id!=='empty')rec.food=food;
 if(id==='delivery')rec.offer=0;
 log[slot]=rec;
 if(!late)log.actions[5]=nightTitles76[family];
 return rec
}
;
// Both the planner and the actual game share the stage. Only a waiting game
// may settle an action. Browsing the planner must stay read-only.
function liveNight76(x=s){
 const f=x.flow;
 if(!f||x.pending||f.offer||f.end75||x.journey?.batch75)return false;
 return f.i===5&&f.wait75===5||f.i===6&&(f.wait75===6||!!f.log.night76)
}
function nightPicker(d,late=false){
 if(d<s.date||d>weekLimit())return;
 if(d===s.date&&liveNight76()){closeModal();page=0;draw();return}
 if(late||lockedStory(s,d,5)||d===s.date&&!canEditSlot(s,5))return;
 modal(md(d)+' · 夜间安排',nightScreen76(d,false));
 dlg.classList.add('n76Dialog');
 dlg.setAttribute('aria-label','夜间安排');
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#101733');
 wardrobeMirror.sync();
 if(!dlg.n76Bound){
  dlg.n76Bound=true;
  dlg.addEventListener('close',()=>{if(!dlg.open){
   if(!document.body.classList.contains('inNight76'))document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#f5f6fc');
   wardrobeMirror.sync()
  }})
 }
}
function nightPick76(el,key){
 const node=el.closest('.n76Stage');
 if(!node||!node.isConnected||s.date!==node.dataset.origin)return;
 const d=node.dataset.day,active=node.dataset.mode==='play';
 if(active&&(!liveNight76()||s.flow.i!==5||page!==0||d!==s.date))return;
 if(!active&&(!dlg.open||d===s.date&&liveNight76()))return;
 const ctx=pickerState(d);
 if(key==='idle75'&&!active)return save75(d,5,{id:key});
 if(!keys76(ctx).includes(key)||!allowed(ctx,key,5))return;
 if(active&&(acts[key][2]>0&&s.cash<acts[key][2]))return;
 if(active&&kind76(key)===2&&isFull(s))return rejectFood827();
 save75(d,5,{id:key,manual:true,n76:true})
}
function nightDo76(k,who78){
 const f=s.flow;
 if(!liveNight76()||f.i!==6||!nightCanStay(s,f.log)||(kind76(k)!==0&&!keys76(s).includes(k))||!nightLateOK75(s,k,f.log))return;
 if(kind76(k)===2&&isFull(s))return rejectFood827();
 if(nightExtra(s,k,f.log,who78,true)===false||!f.log.late75)return;
 f.wait75=6;draw()
}
function nightOrder76(){
 const f=s.flow,rec=f?.log.night76;
 if(!liveNight76()||f.i!==6||rec?.id!=='delivery'||rec.ordered||f.log.late75)return;
 if(isFull(s))return rejectFood827();
 const before=beforeAction79(s);
 if(!orderSnack(s,0))return toast('今晚已下过单、余额不足或已经吃饱了');
 rec.ordered=true;
 for(const c of changesSince(before,s)){
  rec.delta[c.key]=precise((rec.delta[c.key]||0)+c.delta);
  const m=f.log.changes?.[5];if(m)m[c.key]=precise((m[c.key]||0)+c.delta)
 }
 rec.hint='焦糖布丁送到了 · 已记入外卖订单';
 rec.line='揭开小陶盅的盖子，焦糖在灯光下闪了一下。勺尖一碰，脆壳就裂成了小岛。';
 draw()
}
function nightMenu76(ctx,mode){
 const late=mode==='late',live=mode!=='plan',log=ctx.flow?.log;
 const current=live?null:weekPlan(ctx.date)?.[5];
 const notes=['选择聊天对象',(live?log?.keys:ctx.projectedKeys)?.includes('class')?'课后巩固':'温习笔记',nightFood75(ctx)?'背包零食 × 1':'热粥 · ¥12',ctx.stress>=60?'缓解压力':'放松身心','选择联系人'];
 const buttons=['friends',...keys76(ctx).slice(1),'night75Call'].map((k,j)=>{
  const chat=j===0||j===4,how=j===0?'in':'call',available=chat?talkPeople78(ctx,how,late):[];
  const picked=current&&(chat?current.id===k:kind76(current.id)===j);
  const reason=late&&nightCategory75(k)===nightCategory75(log.keys[5])?'今晚已做过':chat&&!available.length?'暂无对象':live&&acts[k][2]>0&&ctx.cash<acts[k][2]?'余额不足':!allowed(ctx,k,5)||late&&!nightLateOK75(ctx,k,log)?'暂不可用':'';
  if(late&&reason)return '';
  const click=chat?`openTalk78(this,'${how}',${late})`:late?`nightDo76('${k}')`:`nightPick76(this,'${k}')`;
  const label=j===4?'打电话':j===0?'当面聊天':nightTitles76[j];
  const sub=chat&&picked&&Object.hasOwn(people,current.who78)?people[current.who78]:notes[j];
  return `<button class="n76Act n76A${j}" type="button" ${reason?'disabled':''} ${picked?'aria-pressed="true"':''} onclick="${click}">
  ${j===4?'<i>'+icon('call78',23)+'</i>':'<i aria-hidden="true"></i>'}<span><b>${label}</b><small>${reason||sub}</small></span>${picked?icon('check',15):''}</button>`
 });
 return `<div class="n76Choices">${buttons.join('')}</div>`
}
function context78(el,mode,late){
 const node=el.closest('.n76Stage');
 if(!node?.isConnected||node.dataset.origin!==s.date||!['in','call'].includes(mode))return null;
 const live=node.dataset.mode==='play',d=node.dataset.day,k=mode==='in'?'friends':'night75Call';
 if(live&&(!liveNight76()||page!==0||d!==s.date||s.flow.i!==(late?6:5)))return null;
 if(!live&&(late||!dlg.open||d<s.date||d>weekLimit()||d===s.date&&liveNight76()))return null;
 const x=live?s:pickerState(d);
 if(!allowed(x,k,5)||late&&!nightLateOK75(s,k,s.flow.log))return null;
 return {node,x,live,d,k,people78:talkPeople78(x,mode,late)}
}
function openTalk78(el,mode,late){
 const info=context78(el,mode,late);
 if(!info||!info.people78.length)return;
 const {node,live,x,people78}=info;
 const deck=node.querySelector('.n76Deck');
 if(node.classList.contains('choosing78'))return;
 deck.talkMenu78=Array.from(deck.childNodes);
 node.classList.add('choosing78');
 const title=mode==='in'?'想和谁聊聊？':'打给谁？';
 const desc=live?'点名字开始':'点名字预排，到时结算';
 deck.innerHTML=`<div class="t78Head"><button class="n76Back" onclick="closeTalk78(this)">${icon('left',18)} 返回</button><h2>${title}</h2><span></span></div>
 <div class="t78Sub"><b>${desc}</b><span>${late?'23:00 · 熬夜':'20:00 · 占用一次夜间行动'}</span></div>
 <div class="t78List">${people78.map(who=>{
  const pass=outcomeChance(x,info.k),warm=precise(pass+(100-pass)*clamp(.4+pass*.005,.38,.84));
  return `<button type="button" class="t78Person" onclick="pickTalk78(this,'${mode}',${late},'${who}')">
   ${phFace(who)}<span><b>${people[who]}</b><small>${icon('heart',12)} ${precise(x[who])}</small></span>
   <span>${mode==='in'?'<strong>当面聊</strong><small>两次选择</small>':`<strong>${warm}%</strong><small>${precise(x[who])>=100?'维持满值':'好感上升'}</small>`}</span>${icon('right',15)}</button>`
 }).join('')}</div>
 <div class="t78Info">${mode==='in'?'两次回答会改变对话和好感。聊得投缘会更亲近，冷场也可能掉好感。':'聊得投缘加得多，冷场会降低好感。'}最近常聊天的人，好感增长会放慢。</div>`;
 node.scrollTop=0;deck.querySelector('button')?.focus({preventScroll:true})
}
function closeTalk78(el){
 const node=el.closest('.n76Stage'),deck=node?.querySelector('.n76Deck');
 if(!node?.isConnected||!deck?.talkMenu78)return;
 deck.replaceChildren(...deck.talkMenu78);delete deck.talkMenu78;
 node.classList.remove('choosing78');node.scrollTop=0
}
function pickTalk78(el,mode,late,who){
 const info=context78(el,mode,late);
 if(!info||!info.node.classList.contains('choosing78')||!info.people78.includes(who))return;
 const {d,k}=info;
 if(late)return nightDo76(k,who);
 save75(d,5,{id:k,who78:who,manual:true,n76:true})
}
function nightDeltas76(rec){
 return `<div class="n76Delta">${Object.entries(rec.delta||{}).filter(([key,n])=>n&&!vitals9.includes(key)&&!isSlow(key)&&Object.hasOwn(statLabels,key)).map(([key,n])=>`<span class="${(key==='stress'?n>0:n<0)?'down':'up'}">${statLabels[key]} <b>${esc(deltaText({key,delta:n}))}</b></span>`).join('')}</div>`
}
// v1 scripts are immutable. A saved path contains just the topic and two reply indexes.
const duetScripts906={"ke":[["最后一块","可可，最后一块饼干了，你说怎么分？","先说好，中间那颗巧克力豆不能拿来猜拳。你老赢。",[["你掰吧，我闭眼拿。",0,"好，手伸过来。哎呀。","怎么掉了我一手的渣？","它自己裂成三块了。多出来的那块给谁？",[["给咱们寝室第五个人。",1,"谁？你大晚上的别吓我啊。","你枕头底下那只熊，嘴都张好了。","它说谢谢，还说请你常来我们床上做客。"],["就放袋里，谁想吃谁拿。",-1,"上回你也这么说。","上回怎么了？","放到软了，最后还得我收拾。"]]],
["咱俩一人捏一边，同时掰！",1,"三、二……你怎么还闭眼了？","怕你瞧见我偷偷使劲儿。哎，豆子滚了！","别动别动，在你袖口。按规矩这算谁的？",[["算我赢，明天换你先挑。",-1,"刚说好不分输赢的。","那我把它放回中间？","算啦，豆子都捏化了。纸给你。"],["先采访一下当事豆。",1,"咳，本豆要求住到冰箱里。还有个条件。","您说，我们尽量办到。","明天请二位一起接我回家。噗，你怎么真拿笔记！"]]],
["你最近老说撑，都给我吧。",-1,"我是说晚饭撑，怎么还把宵夜给我免了？","我看你半天没动那包饼干。","我等你洗完澡回来呢。",[["啊，我还以为你不想要。",1,"你看，我连牛奶都拿了两盒。","那块大的给你，吸管我来拆。","行，别把吸管纸又掉我床缝里了。"],["那你直接拿不就好了？",0,"本来想跟你一块儿分嘛。","我给你留一半，放这边？","嗯，搁桌上吧。我先去刷牙。"]]]]],
["表情包","可可，你看我这个瞪眼像不像你？","像得有点过分了。等会儿，你学的是哪回？",[["就你跟班长争座位那回。",-1,"那次我真急了，我给雨眠占的座让人坐了。","啊，我只看见你站起来那一下。","后来我还躲到楼梯间哭了会儿。没看出来吧？",[["班长后来也挺尴尬的。",0,"我知道，他道歉了。","那最后座位找着了吗？","找着了。这段先别学了。"],["没看出来。对不起啊，可可。",1,"没事，你又不知道。","我把刚才拍的那张删了。","嗯。手机给我看看时间，我该去洗脸了。"]]],
["你发现炸鸡少了个翅根那回。",1,"冤枉！是少了俩。快，咱俩拍个双人版。","你往我这边靠一点，三、二、一。","哈哈，你瞪的是谁啊？给这张配句什么？",[["「说好的组员呢？」",1,"绝了，后面还有两把空椅子。","那你当组长，我当唯一来开会的组员。","组长决定散会！走，咱俩先把庆功照拍了。"],["「唐可可又饿了」怎么样？",-1,"又是我呀？照片里明明有两个人。","那改成「咱俩又饿了」？","嗯，先存着吧，别往群里发。"]]],
["记不清了。你教我个标准的？",0,"嘴再圆一点，眉毛一高一低。","我左边这条怎么抬不起来？","我有个笨办法，怕你嫌丢人。",[["快说，我窗帘都拉好了。",1,"拿食指顶住！你看，我每回都这么拍。","怪不得你的照片全裁到眉毛这儿！","嘘，这门手艺我就传给你了。"],["等我开个录像，你示范。",-1,"别录别录，刚卸了妆。","我自己看着学，行吗？","下回吧，镜头一对着我就做不出来了。"]]]]],
["小卖部","要是咱俩在寝室开个小卖部，你管什么？","进货！不过上次我买了一箱汽水，自己喝掉半箱。",[["那我专门给你留个试吃位。",1,"好耶，就摆窗边。第一位客人来啦，你怎么招呼？","同学，来找零食还是来找唐老板？","她说都不找，来借个吹风机。",[["租一次两块，咱们能回本。",-1,"啊，隔壁上回借咱俩都没要钱。","哦，那记她是老顾客，免单。","行，先把吹风机借她吧。"],["请她坐下，唐老板亲自吹。",1,"那我得先问问，您要八二分还是大背头？","客人跑了！唐老板，今儿这账怎么算？","算咱俩包场。把汽水拿来，我请你看夜景。"]]],
["你守店，我去批发市场看看。",0,"你一个人扛得动吗？汽水可沉了。","有楼下阿姨的折叠小推车嘛。","那车左边轮子一转就吱吱叫，整栋楼都知道你回来了。",[["那你听见了就下来搭把手。",1,"我带两杯冰水下去，在门口接你。","有老板亲自接，待遇这么好？","当然，咱店就你一个员工，我得留住你呀。"],["我早点去，六点就能回来。",-1,"清早六点？那轮子吱一声我就醒了。","我抬着车进门？","算了，咱们先卖点轻的吧。"]]],
["要不你只管记账？",-1,"放过我吧，今天社团的账刚对完。","还差上次那笔钱吗？","差五毛。我把收据从头翻到尾，翻了三遍。",[["五毛我给你补上。",0,"不行呀，还得查出来花哪儿了。","这么晚还要继续翻吗？","嗯，你先睡吧，我开小灯。"],["你念，我按计算器，再试一遍？",1,"好。两卷胶带，四块五。","等等，这张写的是四块整，后头是个勾。","还真是！我改一下，明天总算能交了。"]]]]],
["绕口令","可可，刚才那句「粉饭盒」后头是什么来着？","粉饭盒放房饭盒旁……啊，我又念成房子那个房了。",[["你说慢点，我给你打拍子。",0,"你那支笔敲得像考试倒计时。","换个软和的，我拍枕头行不行？","行，不过一会儿说错了，能不能让我赖一次？",[["行，我也想留一次机会。",1,"你也有念不顺的？快，先来一遍。","粉饭房……坏了，我的机会没了。","哈哈，咱俩把剩下这次掰成两半用吧。"],["那可不行，咱们说好计时的。",-1,"好吧。粉饭盒放方饭盒旁。","过了！再快点儿试试？","不了，我一听你敲就紧张。"]]],
["这段放迎新晚会上准有人笑。",-1,"可我报的是主持人呀。","你在练主持人面试？","嗯。上回一着急，连自己的名字都报了两遍。",[["那我当评委，陪你走一遍？",1,"行，你坐对面。先问我叫什么。","同学你好，怎么称呼？","唐可可。好，这回第三个「可」憋住了。"],["报两遍也好，大家记得牢。",0,"我可不想让人这么记住。","那你准备换个开场吗？","嗯，我先自己写会儿。"]]],
["你管粉的，我管方的，接着念。",1,"粉饭盒放……到你了，快！","方饭盒旁。方饭盒放……","粉饭盒旁！哎，咱俩挺合拍。要不要再加个颜色？",[["加个白的，让若曦也来。",-1,"她早戴上眼罩了。","那我一人念两个颜色？","明天再凑三个人吧，咱们小点声。"],["加个黄的，谁先笑谁输。",1,"黄饭盒放房……你别捂嘴，我看见你抖了！","那是床在晃，你自己还笑出声了呢。","平局！明天我打饭就拿个黄的，看你能忍多久。"]]]]],
["枕边电台","这里是三〇六枕边电台，唯一的听众睡了吗？","还没。主播，能把音量再拧小两格吗？",[["好，今晚改成悄悄话专场。",1,"我想投个稿。能匿名吗？","当然。请这位不愿透露姓名的上铺同学发言。","今天路过校门口，看见有人抱着妈妈，我有点想家了。",[["我把床帘拉开点，陪你聊会儿。",1,"好。你看得见我手里的小灯吗？","看见了，一闪一闪的。","我小时候跟我妈也这么玩。你再闪一下，我就回你。"],["你现在给家里打个电话吧。",-1,"这个点她睡熟啦，电话一响又以为我出事了。","那等到明早？","嗯，我定个闹钟。今晚就播到这儿吧。"]]],
["今天的节目单你来定。",0,"想听天气预报。明天洗床单能干吗？","等我把手伸出窗户，现场测一下。","主播，你手都没伸出纱窗呢。准不准啊？",[["大概能干，反正我不洗。",-1,"行，我还是自己看一眼天气吧。","你要占阳台那根长杆子吗？","嗯，等我看完再说。"],["不准，但我能帮你收床单。",1,"那我就敢洗了！你明天有要晒的吗？","有条怎么拧都拧不干的牛仔裤。","给我，明天咱俩一人拧一头。听众回礼。"]]],
["已经最小了，你是不是还没困？",-1,"困啊，刚闭眼就听见你在报台号。","哎，我以为你还在刷手机。","手机亮着是因为我在听雨声，定了十分钟。",[["要不换成我给你学下雨？",0,"你那回学的跟油锅似的。","这回不一样，我拿指尖敲。","改天吧，我这十分钟都快听完了。"],["抱歉，我把小灯也关了吧？",1,"嗯，留窗帘一条缝就好。","这样？还有点路灯照进来。","刚好。晚安，主播。"]]]]],
["手心里的字","可可，手借我一下，猜猜我写了个什么字。","等会儿！你指甲蹭得我痒。能换个写法吗？",[["就剩一笔了，忍一下？",-1,"不行，手一痒我就想缩。","好好好，松开了。你刚猜到哪儿了？","有个口吧。反正你说就剩一笔，我也猜不出来。",[["太可惜了，差点就猜到了。",0,"那你告诉我答案吧。","是「可」呀，你名字里的。","哦。那我把手缩回被窝了。"],["怪我写太慢。换你出题吧。",1,"那你看我手指，在空中写。","两个「口」……「回」？","嗯，猜对了。这么写也能玩嘛。"]]],
["好，你看墙上我的手影。",1,"啊，这个竖钩我认识！是我的「可」！","答对。你也写一个，我来猜。","我写完了。提示一下，这是我给你起的外号。",[["我看着像个「困」字？",1,"是「团」！你睡着总把被子裹成个饭团。","那你就是我的饭团馅，天天往我被子里塞脚。","凉脚丫味的！好啦好啦，今晚先把脚焐热。"],["你又给我乱起外号啦？",-1,"我只在心里叫过，没跟别人说。","那你写的到底是什么？","「团」。你要不喜欢，我以后就叫你名字。"]]],
["那我写纸上，你听笔画猜。",0,"嚓，嚓嚓，嚓……这我上哪儿猜去？","给你个提示，抬头就能看见。","灯？床？还是你那只快掉下来的袜子？",[["袜子怎么了？晾那儿干得快。",-1,"它刚掉过一回，正好盖我书上。","那我挪窗边去。字还猜吗？","先挪吧，我得看看书页湿没湿。"],["是「灯」。奖你今晚不用下床！",1,"我还以为你要奖我一只袜子。","想得美，另一只我还没找着呢。","先别关灯。噗，就挂你睡衣背上！"]]]]]],"ruo":[["单脚挑战","若曦，单脚站，谁先晃谁去关灯？","你看看我这条腿。刚下楼拿个快递都在抖。",[["那我单脚，你坐着当裁判。",1,"行。先声明啊，手扶床梯算犯规。","那我揪着你的袖子算什么？","算……裁判被收买了。你打算拿什么收买我？",[["把今晚关灯的荣誉让给你。",-1,"绕了一圈还得我去啊？","好啦，我自己去。","等一下，晾衣杆靠在门后，别碰倒了。"],["明早帮你占个靠窗的座。",1,"二食堂？那儿晒得人睁不开眼。","你上次还说那桌好。","那桌坐的是你啊。换哪桌都行。"]]],
["站十秒就行，我都不一定赢。",-1,"你每次说十秒，最后都要三局两胜。","我上回有这么赖皮吗？","你上回连地板斜了两度都说出来了。",[["行，今天算我输。你歇着。",1,"行，灯在你右手边。","对了，门要反锁吗？","要。雨眠刚回来了。"],["那咱俩换边再试试嘛。",-1,"我今天连站都不想站。","噢，我以为你是在逗我。","我是真累了。关灯吧。"]]],
["那猜拳吧，一把定输赢。",0,"出吧。诶，你这个手势什么意思？","本来要出布，临时想换成剪刀。","那你这两根半手指，我算赢了没？",[["没出完呢，重来。",-1,"算了，我去关。","你别起来，我也能去。","都到门口了。下回别猜了。"],["赢了，冠军要不要来段感言？",1,"感谢对手在最后一秒放弃思考。","林选手，你有点得意忘形啊。","嗯。今天就赢了这么一场，让我乐一会儿。"]]]]],
["松掉的鞋带","我今天光在楼梯上就系了三回鞋带。","给我看看。你这蝴蝶结怎么一只耳朵朝上啊？",[["你慢点系，我拿另一只跟着学。",1,"看我左手。第一下往反方向绕，后面照旧。","哎，这次两边耳朵都躺平了。","还剩一只鞋。敢不敢不看我的手？",[["你把手背过去。好，看我的！",1,"成了！你是我教过学得最快的。","你还教过谁？","我爸。他把鞋带打成了绑螃蟹的结。"],["先别考我，我一紧张就忘。",0,"好，不考。那只我也慢慢系一遍。","我发现你教人的时候说话特别轻。","怕一大声，你手里的兔子跑了。"]]],
["我想干脆换成不用系的那种。",0,"松紧的？我有一副闲着，蓝的。","亮蓝还是藏蓝？","特别亮。隔着半个操场都能看见我来了。",[["那算了，我想要黑的。",0,"黑的学校超市有。","和鞋油放一块儿吗？","嗯，收银台边上最底下那格。"],["借我比一下，配我的白鞋试试。",1,"拿去。哎，你这双穿上居然挺好看。","还剩一根，咱俩一人穿一根？","右脚啊。以后拍合照都往前迈右脚。"]]],
["你顺手把两只都替我系了呗。",-1,"这双明天要穿的，可是你啊。","就今晚，明早我赶着出门。","要是半路又开了呢？再打个电话叫我去？",[["有道理，还是我来。哪边先绕？",1,"左边压右边。对，接着打个结。","这样拉就行了？","行。明天出门前再检查一下。"],["那就等我回来再找你。",0,"我可不保证每次都在。","嗯，明天你也得早起。","鞋先收一下，我要开下面那个抽屉。"]]]]],
["五分钟","若曦，你手表怎么每隔五分钟就响一下？","刚才趴桌上想眯会儿，一直在按稍后提醒。",[["还要睡吗？我帮你盯着时间。",0,"不了。就差把训练记录最后一栏填完。","哪一栏这么难写？","今天最满意的地方。我已经对着它发了半小时呆。",[["照昨天那栏抄一遍呢？",-1,"昨天写的是弯道超了两个人。","今天没跑弯道？","今天我在计时。算了，我自己想。"],["你跑完还回头去接最后一名了。",1,"你看见了？她快哭了，我不敢喊她加油。","所以你假装鞋里进了沙子？","嗯。她陪我倒了两回沙子，最后跟我一起跑完了。"]]],
["能先把声音关了吗？我在看书。",-1,"抱歉。我摸黑按了半天，越按越亮。","亮得我都能看见天花板了。","你也用过这款吧？静音在哪儿来着？",[["盒子里应该有说明书。",-1,"盒子在老家。","那你上网搜一下吧。","嗯。我去走廊弄。"],["手给我，按住旁边这颗就行。",1,"好了。这个小月亮就是静音？","对，闹钟也一起关掉了。","那我再用手机定个闹钟，调成震动。"]]],
["刚才那五分钟，你做了个梦吧？",1,"你怎么知道？我梦见发令员拿着个饭勺。","他喊各就各位了吗？","他喊要不要加辣。你猜我怎么答的？",[["加！再来勺脆萝卜。",1,"一字没差！你也在我梦里排队啊？","我排你后面，还没轮到就被你按掉了。","明早赔你一碗。东门那家，别睡过了。"],["你肯定急着问终点在哪儿。",0,"终点就在锅边上，挤得我都没地儿冲刺了。","难怪你睡着了还皱眉。","下次我去梦个宽敞点的地方。给你也留个位置。"]]]]],
["比赛前夜","比赛前一晚脑子停不下来，你一般怎么办？","以前就闭眼硬躺。怎么，你也有睡不着的时候？",[["给我支个招呗，你经验多。",0,"数呼吸。数到一半忘了就重来。","我试过，数着数着想起了没交的作业。","我也会。有时候干脆就起来收拾包。",[["所以你包里总有两套号码布？",1,"还有三卷胶布。上次整队的人都来找我借。","那咱们寝室得给你发个后勤奖。","奖品能是今晚你陪我把包里那团别针解开吗？"],["那我先把明天的东西理出来。",0,"拉链轻点，可可已经睡了。","我把小台灯转过来行吗？","行，照着桌面就好。"]]],
["怕明天一上台，背过的词全忘了。",1,"你现在看到我，第一句话想说什么？","若曦，你睡裤穿反了。","……还真是。行，听众现在醒透了。要试一遍吗？",[["今晚先不背了，借我笑一会儿。",0,"笑吧。等我把裤子换过来就没这机会了。","奇怪，刚才还心跳得厉害。","明天上台也想想这事。可别说出我名字啊。"],["你坐第一排，等我卡壳就点头。",1,"好。你要是忘了词，就看我这边。","你怎么把椅子搬这么近？","我怕你明天在台上想不起我点头的样子。"]]],
["我以为你每次都睡得特别香。",-1,"那是怕翻身吵到你们。上次我睁眼到四点。","四点？我怎么一点动静都没听见？","连口水都没敢喝。床梯一踩就吱呀响。",[["下次叫我，我给你递水。",1,"不用叫你，睡前装一杯放床头就行。","我那儿还有个带盖的杯子。","好，我明天洗一下再用。"],["睡不着干脆起来多跑两圈呢？",-1,"第二天还得比赛，我得留点力气。","也是，我想得太简单了。","嗯。今晚先别聊比赛了。"]]]]],
["反方向","你发现没？咱俩每次绕湖都逆时针走。","是吗？我只记得走到卖烤梨的地方就能歇一会儿。",[["原来你每回都在等那口梨。",0,"头两次是。后来我在等你。","我走得有那么慢吗？","你走到那棵歪树底下，十回有九回要停。",[["那下回咱俩分头走吧。",-1,"我没催你啊。","我怕耽误你训练。","散步又不用交成绩。算了，到时候再说。"],["树杈上有个鸟窝。下回指给你看。",1,"怪不得你一直仰着头。我还以为你在找角度。","我踮着脚也只能看到一点点。","我知道对面有级台阶。下回咱俩站那儿看。"]]],
["敢不敢跟我反着走一回？",1,"行啊。先吃烤梨，然后呢？","然后去看看桥那头，平时走到那儿天都黑了。","桥上有个吹口琴的爷爷。你听过没？",[["听过。他一停，旁边的狗就唱。",1,"对！那只小黄狗还专挑人多的时候唱。","你笑这么开心，明天还去不去？","去，早点。这回我要坐第一排。"],["没听过。我们在桥上多待会儿吧。",0,"那带件外套，桥上的风比这儿大。","上回你跟我说不冷，把外套都给我了。","上回是嘴硬。这回咱俩一人带一件。"]]],
["下回按我的路线走，能省十分钟。",-1,"我还嫌一圈太短了呢。","你平时跑那么多，散步也不嫌累？","跑完要复盘，回寝得写作业。湖边能慢一点。",[["可我还是想早点回来。",0,"那你走小路，我自己绕一圈。","要帮你留门吗？","不用了，我带钥匙。"],["那还是走原路。我把作业先写完。",1,"好。要是来不及就跟我说。","那咱们几点碰头？","吃过晚饭吧，我在楼下等你。"]]]]],
["红笔画圈","你桌上滚下来一支红笔。日历上这些圈也是它画的？","嗯，圈起来的那几天我不训练。好不容易才空出来的。",[["那正好，帮我搬趟东西行吗？",-1,"有多少？上次你说一点点，搬了三趟。","两箱书，还有一把椅子。","我那天想睡到自然醒，实在起不来。",[["你睡你的，我去借辆小推车。",1,"宿管阿姨那儿有一辆，拿学生证去借。","好，我得先把箱底封牢。","胶带在我桌上，自己拿吧。"],["那我等你醒了再搬？",-1,"我想把那天留给自己。","哦，我再找个人。","嗯。红笔帮我搁回去吧。"]]],
["你连休息都要排进日历啊？",0,"不画圈就会忍不住去操场。","那上星期怎么有个圈又被划掉了？","路过的时候看见她们在接力，没忍住。",[["划掉也好，多练一天赚一天。",-1,"可那天加练，第二天热身都没劲。","那教练怎么说？","让我把圈画粗一点。笔给我吧。"],["下次路过，咱俩拐进小吃街。",1,"你得在岔路口拉住我。听见哨声我就想过去。","用烤红薯拉得住吗？","小的拉不住。买个大的，我跟你分。"]]],
["我也想圈一天，什么都不赶。",1,"给你笔。挑一天，不许拿来补作业啊。","那我先圈个周日。你周日想干嘛？","想坐公交车一直坐到终点。就怕坐过头。",[["我陪你坐。到站了我叫你。",1,"那你坐靠窗吧，我要是睡着了借你肩膀靠一下。","万一咱俩都睡着了呢？","那就拜托司机师傅叫醒最后那两个姑娘。"],["我想窝在床上，跟你换张照片吧。",0,"行，我拍终点站。你拍什么？","阳光晒到枕头的时候，枕头上有一小块彩虹。","那我得早点出门。想在车上收到你那道彩虹。"]]]]]],"mian":[["窗上的倒影","雨眠，你看玻璃里，咱俩好像坐在云上。","你往左坐一点。现在你头上还顶了个月亮。",[["快拍，我能顶几秒？",0,"两秒。恭喜，月亮掉进你杯子了。","给我看看，怎么只剩我一个人了？","我一举手机，脸就被挡住了。",[["我来倒计时，你靠过来。",1,"等一下，我得把这绺头发压下去。","来不及啦，三、二……哎呀。","算了。头发翘起来，刚好把月亮勾住了。"],["那就这张吧，帮我修一下？",-1,"你想修哪儿？","玻璃边上那半只手，能去掉吗？","嗯。那是我。明天给你。"]]],
["把灯关了，拍对面那扇窗吧。",-1,"对面还住着人呢。","我想拍那一排星星灯。","拉近了能看清屋里，我不太想拍。",[["那拍咱们桌上的小灯？",1,"你把灯罩转一下，别晃到眼睛。","照在墙上也有一颗星。","嗯，灯罩上有个小孔。这样就能拍了。"],["拍完把人裁掉就行吧？",-1,"我不拍。","好吧，那手机还你。","你那边的窗帘也拉一下吧。"]]],
["我给你挪个位置，一人一半。",1,"你那半朵云有点薄。要掉下去了。","那你拉我一把呀。","手给我。看，玻璃里咱俩的小指也勾上了。",[["这张能发出去吗？",-1,"我穿着睡衣呢……","那我把脸挡住？","就咱俩留着看吧。"],["别松，我想把这张洗出来。",1,"你打算贴哪儿？","床头，睡前还能看一眼云。","洗两张吧。我那边的墙也空着。"]]]]],
["借一只耳朵","耳机借我一边？你刚才笑什么呢？","戴左边这只。听见没？有人笑到一半打了个嗝。",[["等下，后面笑岔气的是你吧？",1,"……被发现了。我以为水声盖住了。","原来你也会笑出这种声音啊。","我剪了六遍，剪掉我的，你那个嗝就不好笑了。",[["留着。咱俩谁也别想跑。",1,"那我给咱俩打个字幕。","写什么？","左声道打嗝，右声道抢救无效。"],["把我那声剪了，留你的。",-1,"单留我笑？","挺难得嘛。","那还是整段都剪掉吧。"]]],
["这声音怎么听着有点耳熟？",0,"你摸摸自己的喉咙，试着还原一下。","啊！我那天喝太急了。","我还录到你小声问可可，有没有人听见。",[["后面那句帮我删了吧。",0,"好，我把后半段切掉。","发之前再给我听一遍啊。","行，明天导出来给你。"],["可可肯定说没有。再放一遍！",1,"听。她说，放心，就咱们四个。","然后呢？我听见你在嘀咕。","我说，五个。还有台录音机。"]]],
["你又偷偷录我！",-1,"那天是你来帮我试麦的。","试麦那段你还没删啊？","我想问问你能不能留。你介意的话我现在删。",[["抱歉，刚才有点急。别外放就行。",1,"嗯。那我单独存，不放进作业。","耳机还你。","好，线从你袖口里绕出来就行。"],["删了吧，我可不想成笑话。",0,"删了。回收站也清了。","我没说你会往外发。","我知道。耳机给我吧。"]]]]],
["不许眨眼","来，陈摄影师，看镜头，三、二、一！","你学得还差一句。拍完我一般说什么？",[["再来一张，刚才有人眨眼。",-1,"你们都觉得我在找借口啊？","上次可可明明把眼睛瞪得那么大。","那次是我手抖了。人一多我就紧张。",[["所以害可可瞪了五分钟？",-1,"……我后来跟她说过了。","我就记得她一直在揉眼睛。","下次合照，换你拍吧。"],["那下次我来帮你喊口令。",1,"好，你喊。我顾着对焦就行。","那可可听谁的？","听你的吧。她一听我数三就开始瞪眼。"]]],
["好了。然后你偷偷又按一下。",1,"那一下才是我最想拍的。","大家都在收肚子、理头发呀。","嗯。你每次一放松，就会转头去看旁边的人。",[["那你拍完会看谁？",1,"看你们往我这边跑。","你都不低头检查照片的吗？","来不及。每次你第一个跑过来撞我。"],["糟了，那张能别放进相册吗？",0,"好，给你单独留着。","我怕笑起来有点傻。","我倒挺喜欢的。你想看的时候来找我。"]]],
["下一组，请往前站。",0,"这听着像拍证件照的。","那请陈同学把刘海拨一下。","拨好了。这次真的要拍吗？",[["你先看看镜头里的自己。",1,"咦，这边的光还挺好。","要不要试试不看镜头？看我就行。","你先别笑啊。你一笑我也忍不住。"],["嗯，拍完给寝室群换个头像。",-1,"啊？头像就算了吧。","大家都换过一轮了。","我还是喜欢原来那张。手机收起来吧。"]]]]],
["静音片段","雨眠，你这段是不是忘开声音了？","我故意关的。刚才那几秒，你在看哪儿？",[["看她的手。票都快被揉烂了。",1,"总算有人看见了。我拍的时候也一直盯着那张票。","她最后上车了吗？","你猜。要是能再放回一个声音，你想听什么？",[["报站吧，能听清她要去哪儿。",0,"我录到了，末班车去南站。","那她赶上了？","再往后看两秒。你看，靠窗那个就是她。"],["我想听她把票慢慢展平。",1,"真有那一声。把耳朵凑过来。","好轻，刚好在车门响之前。","我舍不得删，又怕没人听见。还好叫你来看了。"]]],
["我一直在找音量键。",0,"难怪你刚刚一直摸我的键盘。","没声音我就以为电脑坏了。","那我留一点车站的底噪？你再帮我试试。",[["好，我背过身。你从头放。",1,"现在呢？","听见拉杆箱的轮子了。地砖还缺了一块吧？","嗯，路过那儿都得颠一下。你耳朵真尖。"],["都行，反正就几秒。",-1,"嗯。那我自己听吧。","还要剪很久吗？","不知道。你先睡吧，我戴耳机。"]]],
["没看清，直接配段旁白吧。",-1,"我试过。一说话，大家都去看字幕了。","那你最想让人看见什么？","她手里的票。临上车又折了一次。",[["把那一句写成大字呢？",-1,"可我想让人自己发现。","怕大家漏掉嘛。","嗯。这段我想自己再剪剪。"],["刚才我看太快了，能倒回去吗？",1,"好，从她掏口袋这儿看。","她手里有两张，另一张塞回去了。","对。这一遍就看清楚了。"]]]]],
["画里的猫","你笔记本这只猫，怎么只画了半截？","尾巴在下一页。你捏着纸角慢慢翻。",[["它在拿尾巴扫你的错题！",1,"翻快一点，连题号都扫没了。","能借我用一晚吗？我那边也攒了不少。","行啊，出一趟门得收点路费。",[["那我送它一条纸折的小鱼。",1,"等下，借你支蓝笔，给鱼点个眼睛。","贴这儿行吗？","嗯。明天再翻，它就有东西追了。"],["用我上课记的重点抵吧。",0,"行，第三页借我补两行。","那页怎么空了？","忙着给它画尾巴。你不许告诉老师。"]]],
["你上课又没听讲啊？",-1,"课间画的。上课那页你再往前翻。","哇，字写得比我还密。","也就这几页。你是来借笔记的吗？",[["嗯，拍两张就还你。",0,"拍吧，重点我用蓝笔标了。","连猫一起拍可以吗？","只拍有字的地方吧。"],["没，我就想看看它跑去哪儿了。",1,"那你翻到最后一张。","咦，在书脊旁边睡着了。","嗯，后面没纸了，只好让它睡了。"]]],
["花纹有点像楼下那只。",0,"对，左耳缺一小块的那只。","我一直叫它芝麻，你叫它什么？","我没起名。每次见面，它都先跟我打招呼。",[["它见谁都叫，在讨吃的吧。",-1,"可能吧。","你包里常装着吃的吗？","没有。我就跟它说两句话。"],["它是不是先叫一声，再等你回？",1,"嗯。我不回，它就绕过来歪着头看我。","明早咱俩一起下楼试试？","好。你走慢点，我想画它歪头那一下。"]]]]],
["三秒钟","刚才我问你周末想不想出门，你怎么没接话？","我数了一下。才三秒，你已经替我说了句算了。",[["我以为你还在忙。",0,"我在想周末那家旧书店开不开。","桥底下那家？我路过好几次都关着。","老板在门上留了电话，可我不太想打。",[["号码给我，明天我来问。",1,"那我来查车。你想几点出发？","等你睡醒。","这句话我可要记下来。周六不许八点敲床板。"],["那就等哪天路过再说吧。",0,"也行，它周日一般开。","周六我先不定闹钟了。","嗯，要是去的话提前一晚再约。"]]],
["那我把刚才那句收回来，等你。",1,"……想去。还想请你陪我去个地方。","好啊。你刚才是在想去哪儿？","地方早想好了。我在想怎么开口请你给我拍张照。",[["就这事？随时找人拍都行呀。",-1,"我对着不熟的人笑不出来。","哦，怪不得。那周末我帮你拍。","嗯，到时候再商量地点吧。"],["好。你说好了，我才按。",1,"那你可能得等挺久。","我连充电宝都带上。","那我带两瓶水。咱俩就这么耗着吧。"]]],
["三秒够我把周末都安排完了。",-1,"嗯，我听见了。你连回程坐几路都定好了。","你不喜欢坐公交？","你看，你又猜了。",[["那你倒是快说呀。",-1,"我想自己待一天。","好，那我约可可了。","嗯。晚安。"],["好，我闭嘴。刚才你想说什么？",1,"我周六想睡个懒觉。下午再出门行吗？","行，那就吃过午饭再走。","嗯。车次明天再看吧。"]]]]]],"zhou":[["两只杯子","予安，这杯是我的吧？怎么有股茶味？","拿反了。你翻过来看看，杯底各画着一张脸。",[["这张笑得露八颗牙的是我？",1,"嗯。上次你来店里等我下班，就这么冲我笑。","你不是在后厨吗？怎么看见的？","出菜口那块玻璃能照见你。知道我还看见什么了？",[["我替你把那盘焦饺子吃了？",1,"我妈还夸呢，说我手艺见长，连底都没剩。","那我得收点保密费。","好，明早给你煎一盘。你在旁边盯着火。"],["你还挺闲，难怪等了那么久。",-1,"那天一直在等最后一桌结账。","我知道，坐得有点累了嘛。","下回我收完摊再去接你吧。"]]],
["杯底谁看得见啊，白画了。",-1,"我试过画外面，一洗就掉。","那咱俩当初就该买两个颜色。","你说喜欢这一对，我跑了两家店才凑齐。",[["我记得，有一只还是样品。",1,"嗯，标签泡了一晚上才揭掉。","要不我给杯把系根线？脸就留着。","可以。抽屉里有根蓝的，你找找看。"],["明天我自己再挑一只吧。",0,"行。你想换个大点的？","嗯，写东西的时候不用老起身倒水。","那这两个我拿一个去店里了。"]]],
["那我以后认准这道小磕痕。",0,"哪儿磕了？拿来我摸摸。","杯把下面一点。摸到了吗？","嗯，不刮手。你怎么连这儿都记住了？",[["上回你洗杯子，手一滑嘛。",-1,"上回滑的是汤勺，你还拿它捞过面。","我又记混了？","嗯。先喝水吧，温的那杯在你手边。"],["每天等你回来，我都抠这儿。",1,"等那么久啊。今晚我都赶着坐末班车了。","嗯，水热了两遍，你摸摸。","还暖着。手也给我，我给你捂会儿。"]]]]],
["冰箱留言","冰箱门上这张便签，怎么只写了个「明天」？","后半句想了三个版本，写一个划一个，纸都快用光了。",[["要买什么？我顺路带回来。",0,"本来想问你明晚有没有空。","有啊，你们店里缺人？","我妈说给我放半天假。你想出去还是待家里？",[["咱们去坐趟江边的轮渡吧。",1,"好。回来那班坐外面？","你又想看风把我刘海吹成中分？","我想跟你拍张合照。上回那张光顾着笑了。"],["那正好，冰箱该除霜了。",-1,"我还特地跟人调了班呢。","那弄完了再出去？","嗯，到时候看看还剩多少时间。"]]],
["你先写全，我明早起来看。",-1,"等到明早，你又跟人约好晚上的事了。","你要约我啊？","有点想。上回你说我约人跟发排班表似的。",[["那你把时间地点发过来吧。",0,"你看，绕一圈又成排班表了。","我好往日历里记嘛。","等我想好去哪儿再发你。"],["我收回那句。明晚我空着。",1,"那我六点到校门口。","北门吧，南门最近修路。","好，我写便签上，省得走错。"]]],
["给我半张，我接着往下写。",1,"笔给你。你写个「见」就把我打发了？","你读全了，明天见。上次这么说是什么时候？","搬过来以后，每天一睁眼就见了。你想听我说啊？",[["嗯，你以前送我回宿舍都说。",1,"有一回我走到车站，才想起来忘说了。","所以你又跑回来，在楼下给我打电话？","嗯。你探出脑袋那一下，我就觉得跑得挺值。"],["逗你的，快把买菜清单写了。",-1,"哦，我还以为你真想起以前的事了。","你刚才想写的是什么？","明天休息。清单我一会儿列。"]]]]],
["厨房伴奏","刚才在厨房，我怎么听见有人拿锅盖打拍子？","被你抓着了。店里收摊前老放那首歌，我到家还在哼。",[["楼下估计也听见了。",-1,"有那么响？我还垫了块毛巾。","刚才地板咚了一声，我以为有人敲暖气管。","那是我把土豆掉地上了。还要不要听后半段？",[["换小点声，敲我手背上吧。",1,"手摊平。刚才这儿是两下短的。","然后停一下，等你哼完？","对，就是这儿。你听得还挺仔细。"],["改天吧，晚上还是安静点。",0,"行。我把锅放回去。","那颗土豆捡了吗？","捡了，在水池里泡着呢。"]]],
["缺个敲碗的吧？我来试试。",1,"给你双筷子。等我点头你再进。","一下，两下……你怎么一直摇头？","我在跟着晃！算了，咱俩得商量个暗号。",[["你眨一下左眼，我就敲。",1,"我左眼闭不上，右眼行吗？","你刚才两只眼睛都闭上了。","因为你凑这么近，我以为你要亲我。"],["我给你数吧，你老抢拍。",-1,"我还以为你喜欢我刚才那段。","喜欢啊，就是快了点。","好，那就按你数的来。"]]],
["那首歌叫什么？我找找。",0,"店里那台旧音响只显示个零七。","连歌名都没有啊？","嗯。我哼给你，手机能认出来吗？",[["你哼得有点飘，找原版吧。",-1,"我还没起调呢，刚才在清嗓子。","那你接着哼，我举好了。","突然想不起来了。明天我问问店里的人。"],["试试，门关上了，就我能听见。",1,"认出来了吗？怎么一脸想笑的样子。","它认成了烧水的声音，壶开了！","先拔插头。回来咱俩一起哼，不能输给它。"]]]]],
["沙发中间","予安，怎么坐那么远？中间还能再塞下一个你。","今天在店里站久了，腿伸直一点舒服。你那边冷吗？",[["有点。毯子借我一半？",0,"给。脚往里收收，边上漏风。","你膝盖上怎么还贴着块胶布？","搬凳子蹭了一下，早不疼了。你要看啊？",[["我看看边儿翘没翘。",1,"翘了一小块，勾着裤子了。","我给你压好。好啦，腿放我这边吧。","那你靠过来，肩膀归你了。"],["不用，你老是磕这儿碰那儿。",-1,"今天那摞凳子太高，没看清。","我就是怕你下次还碰着。","知道了。遥控器在你那边吗？"]]],
["腿给我，今天我当一回靠垫。",1,"那我真放了啊。沉不沉？","挺沉的。你兜里装什么了，这么硌。","糟了，店里那把小勺。你猜我拿它干什么？",[["又把公家的东西带回来啦？",-1,"借的，跟我妈说过了。","我还以为你忙忘了呢。","嗯，明早就拿回去。"],["给我挖罐底那点果酱？",1,"还真让你猜着了。昨天看你拿筷子够了半天。","难怪你在旁边笑，一声都不吭。","怕你一回头，筷子上那点儿又掉下去了。"]]],
["我还当你在躲我呢。",-1,"我一进门就过来陪你了，怎么又躲你了？","你坐下以后都没看我一眼。","今天有桌客人吵了一个钟头，我脑袋里还嗡嗡的。",[["那先歇会儿，我把电视静音。",1,"谢谢。字幕能看清吗？","能。你困了就靠一会儿。","嗯，等这集播完叫我一声。"],["那你刚才怎么不早说？",0,"一回来就说店里的烦心事，你也听烦了吧。","我还以为是我惹你了。","跟你没关系。我去阳台透透气。"]]]]],
["谁来洗碗","洗碗还是擦碗？今晚让你先挑。","还有第三个选项吗？我在店里洗盘子洗得手都皱了。",[["你坐旁边，给我讲个店里的事。",1,"今天有个小孩，点了碗不要馄饨的馄饨汤。","那你端了碗清汤给他？","对。他喝完特别认真地问我，能不能单买馄饨。",[["他是不是想自己往里放？",1,"对！一个个放，还给每个都起了名字。","那他最后舍得吃吗？","舍得。叫小周的那个，第一个就被他吃了。"],["你们忙得过来？还给他分装。",-1,"那会儿店里就他和他奶奶一桌。","也是，难得有空。后来呢？","后来就吃完回去了。碗给我，我擦吧。"]]],
["那你擦吧，不用碰水。",0,"行。你洗慢点，我就这一块干布。","另一块呢？昨天还挂在这儿。","我拿去垫砂锅了，烫了个圈。还留着吗？",[["留着，专门给你垫锅。",1,"那我得想办法把这个圈补成个图案。","画两只耳朵？有点像你围裙上的熊。","行。你画耳朵，我来给它缝条小围裙。"],["换块新的吧，上次也烫坏了。",-1,"上次是我买的隔热垫，你嫌颜色丑收起来了。","啊，那个橘色的？我去找找。","嗯，找着就放灶边吧。"]]],
["说好轮流的，昨天我都洗了。",-1,"昨天你说手上有道口子，最后是我洗的。","咦，我记得我一直站在水池边。","你在给我举手机看球。还记得最后那个球吗？",[["想起来了，进球时你溅我一脸水。",1,"嗯，你还拿我袖子擦的。手好了没？","好了，今天我洗，你来举手机。","行，你想看哪集？"],["那前天呢？我记得连洗了两天。",0,"前天咱俩在外头吃的。","我都快把日子过糊涂了。","别算了，一人一半吧。"]]]]],
["钥匙的声音","刚才你还没开门，我就知道是你。","隔着门都能听出来？我还特地把钥匙串攥手里了。",[["嗯，那个小铃铛有点吵。",-1,"我以为攥着就不响了。要不我把它摘掉？","那是咱俩第一次逛夜市买的吧？","嗯，你挑了半天，非说这只声音最好听。",[["留着吧，我给它缝个小布套。",1,"店里有块做围裙剩的布，明天带给你。","蓝格子的那块？","对。我把针线也带回来。"],["先摘了吧，放抽屉里也一样。",0,"好。你那只也要一起摘吗？","我的挂在包上，平时不太响。","嗯，那我这只收起来了。"]]],
["你开门前总要先往上提一下。",0,"门有点沉，提起来锁就好拧了。","怪不得我每次都得拿肩膀撞。","你早说呀。过来，我教你一下？",[["明天再教吧，被窝刚捂暖。",-1,"好，那我也不起来了。","你刚才都把拖鞋穿好了？","嗯。还以为门又卡住了。"],["好，明早我试着自己开。",1,"手放这儿，轻轻一提。听见那声咔哒了吗？","这么轻！那你以后还听得见我回来吗？","听得见。你在楼梯上就开始翻包找钥匙了。"]]],
["铃铛没响，我听见你在门口笑。",1,"这么明显？我看见门把上挂了袋橘子。","这也值得高兴？店里不是有一筐吗？","袋子上有张纸条，写着「先尝最小的」。",[["最小的那个甜，我试过了。",1,"难怪缺了一瓣。你怎么知道我今晚想吃这个？","你昨晚说梦见我在剥橘子，醒来还找呢。","今晚给你留一半。省得梦里的我又白等一场。"],["那张是写给我自己的，别偷吃。",-1,"啊，我还以为是留给我的。","你可以挑个大的嘛。","没事，我明天去店里吃。"]]]]]]};
const nightCursor905=new WeakMap();
function interactiveScript906(rec){
 return rec?.mode78==='in'&&rec.talk906?.v===1&&Object.hasOwn(duetScripts906,rec.who)
  ?duetScripts906[rec.who][rec.topic78]:null
}
function beginDuet906(x,log,slot,who,index,late,roll){
 const topic=duetScripts906[who][index],title='夜聊 · '+people[who];
 if(!late)log.actions[5]=title;
 const scale=precise((1-.15*talkRecent78(x,who))*clamp(.85+(x.mood-x.stress)/400,.7,1.05)*(late?.9:1));
 return log[slot]={id:'chatting',family:0,mode78:'in',who,topic78:index,title,line:'聊起了「'+topic[0]+'」。',delta:{},
  talk906:{v:1,at:0,picks:[],scale,invite:roll<18,done:false}}
}
function nightPath906(rec){
 const story=interactiveScript906(rec);
 if(!story)return null;
 const picks=rec.talk906.picks,first=story[3][picks[0]],last=first?.[5][picks[1]];
 const lines=[story[1],story[2]];
 if(first)lines.push(first[0],first[2],first[3],first[4]);
 if(last)lines.push(last[0],last[2],last[3],last[4]);
 return {title:story[0],lines,choices:first?(last?null:first[5]):story[3],first,last,
  score:(first?.[1]||0)+(last?.[1]||0)}
}
function pendingDuet906(log){
 const rec=log?.late76||log?.night76;
 return interactiveScript906(rec)&&!rec.talk906.done?rec:null
}
function conclude906(x,log,rec){
 if(pendingDuet906(log)!==rec)return false;
 const path=nightPath906(rec);
 if(!path?.last)return false;
 const who=rec.who,state=rec.talk906,late=rec===log.late76;
 const grade=path.score+2,outcome=grade>2?0:grade===2?1:2;
 const before=statusBefore(x),prior=precise(x[who]);
 const delta=precise([-1.2,-.55,0,1.1,2][grade]*(grade>2?state.scale:1));
 fx(x,{[who]:delta,mood:[-4,-2,0,2,4][grade],stress:[3,1,0,-2,-4][grade]});
 const change=precise(precise(x[who])-prior);
 const invite=grade>2&&state.invite&&wxRoommates.includes(who);
 rec.id=invite?'invite':['chatter','quiet','misread'][outcome];
 rec.outcome78=outcome;
 accrueTrait(x,'communication',talkPractice19('in',outcome));
 rec.work79='交流↑';
 rec.hint=invite?'收到了'+people[who].slice(1)+'的微信邀约':grade===2?'好感不变':!change?(grade>2?'好感已满':'好感已到下限'):['聊得投缘','','气氛有点僵'][outcome];
 const thoughts=[
  '好像越解释越糟了。等我们都缓一缓再说吧。',
  '刚才那一句，我要是多想一会儿就好了。',
  path.first[1]<0?'还好，后面总算把话说开了。':path.first[1]>0?'开头聊得挺开心，后来好像没接上。':'两个人随便聊聊，也挺好。',
  '聊着聊着，今天那点烦心事都淡了。',
  '明明都困了，还是舍不得先说晚安。'
 ];
 rec.result9={grade,label:gradeLabels[grade],before,reaction:thoughts[grade]};
 (log.grades9??={})[late?8:5]=grade;
 (x.lastNight76??={})[0]=rec.id;
 const oldLine=rec.line;
 rec.line='我「'+path.lines[6]+'」 '+people[who]+'「'+path.lines[7]+'」';
 if(!late&&log.highlight===oldLine)log.highlight=rec.line;
 const changes={[who]:change,mood:precise(x.mood-before.mood),stress:precise(x.stress-before.stress)};
 for(const [key,d] of Object.entries(changes))if(d){
  rec.delta[key]=precise((rec.delta[key]||0)+d);
  if(!late&&log.changes?.[5])log.changes[5][key]=precise((log.changes[5][key]||0)+d)
 }
 if(late)log.notes.push('熬夜 · '+rec.title+(change?'（好感 '+deltaText({key:who,delta:change})+'）':'')+'。熬夜后会更累。');
 state.done=true;state.at=10;delete state.scale;delete state.invite;
 if(invite)chatPush(x,who,'有空碰个面吧？点「约见面」，挑个咱们都方便的时间。',who,x.date);
 return true
}
function nightMemory906(rec){
 const path=nightPath906(rec);
 if(!path?.last||!rec.talk906.done)return '<section class="n76Memory"><b>'+esc(rec.title)+'</b><p>'+esc(rec.line)+'</p></section>';
 return '<details class="n76Memory talkLog906"><summary>'+esc(rec.title)+' · '+esc(path.title)+'</summary>'+
 path.lines.map((line,i)=>'<p'+([2,6].includes(i)?' class="picked906"':'')+'><b>'+esc(i%2?people[rec.who]:'我')+'</b>'+esc(line)+'</p>').join('')+'</details>'
}
// An already settled 9.0.5 conversation is read-only. Never grant a second result.
function bedside905(rec){
 if(rec?.mode78!=='in'||!['ke','mian','ruo','zhou'].includes(rec.who))return null;
 const path=nightPath906(rec);
 if(path){
  const state=rec.talk906,at=state.done?(nightCursor905.get(rec)??10):state.at;
  const choices=!state.done&&at===path.lines.length-1?path.choices:null;
  const score=at<3?0:at<7?path.first[1]:path.score;
  return {...path,at,choices,score,replay:state.done&&at<10,count:10}
 }
 const topic=talkLines78[rec.who].in[rec.topic78];
 if(!topic||![0,1,2].includes(rec.outcome78))return null;
 const at=nightCursor905.get(rec)||0;
 return {title:topic[0],lines:[topic[1],topic[2+rec.outcome78]],at,score:at?1-rec.outcome78:0,count:2}
}
function nightContents906(x,rec,view,follow,foot,turn='nightTurn905'){
 const {at,count,choices,lines,replay}=view;
 const label=at%2?(rec.cityName||people[rec.who]):heroName(x);
 if(at===count){
  const reaction=rec.result9?.reaction||rec.hint||'窗外的灯渐渐暗了。';
  return `<div class="n76Result duetEnd905">
   <div class="duetName905"><strong>${esc(label)} <small>心声</small></strong>${gradeBadge9(rec.result9)}<button type="button" onclick="${turn}(this,'replay')">回看</button></div>
   <p>${esc(reaction)}</p>
   <div class="duetGain905">${rec.hint&&reaction!==rec.hint?'<span>'+esc(rec.hint)+'</span>':''}${nightDeltas76(rec)}${rec.work79?'<span>'+esc(rec.work79)+' · 月末结算</span>':''}${follow}</div>
  </div>${foot}`
 }
 const body=`<span class="duetName905"><strong>${esc(label)}</strong>${choices?'<span class="ask906">怎么回？</span>':replay?'<span class="ask906">回看</span>':''}</span>
  <span class="duetSays905">${esc(lines[at])}</span>`;
 if(choices)return `<div class="duetAsk906">${body}<div class="answers906" role="group" aria-label="选择回答">${choices.map((row,i)=>`<button type="button" onclick="${turn}(this,${i})"><span>${esc(row[0])}</span>${icon('right',15)}</button>`).join('')}</div></div>`;
 const marks=Array.from({length:count/2},(_,i)=>'<i'+(i<=Math.floor(at/2)?' class="seen906"':'')+'></i>').join('');
 return `<button type="button" class="duetLine905" onclick="${turn}(this)">${body}
  <span class="duetNext905">${marks}<span>${at===count-1?'听听心声':'继续'}</span>${icon('down',15)}</span></button>`
}
function nightPane905(x,rec,view,follow,foot){
 const {at,count,title}=view,who=rec.who;
 const guest=who==='zhou'?'art/vn/zhou.webp':'art/cast74/'+who+'0.webp';
 return `<section class="duet905" data-at="${at}" data-speaker="${at===count?'end':at%2?'guest':'me'}" aria-label="夜聊 · ${esc(people[who])}">
  <div class="duetPlace905"><span>${icon('n75Moon',15)} 23:00　${esc(homeLabel(x))}</span><span>${icon('star',13)} ${esc(title)}</span></div>
  <div class="duetCast905" aria-hidden="true">
   <div id="nightLead905"></div>
   <div id="nightGuest905" class="role905-${who}"><div><img alt="" src="${guest}" onerror="this.hidden=true"></div></div>
  </div>
  <div class="duetText905" aria-live="polite" aria-atomic="true">${nightContents906(x,rec,view,follow,foot)}</div>
 </section>`
}
function nightTurn905(el,choice){
 const scene=el.closest('.duet905');
 if(!scene?.isConnected||dlg.open||page!==0||!liveNight76()||s.flow.i!==6)return;
 const log=s.flow.log,rec=log.late76||log.night76;
 const view=bedside905(rec);
 if(!view||view.at!==+scene.dataset.at)return;
 const {at,count,choices}=view,keyboard=el.matches(':focus-visible');
 if(choice==='replay'){
  if(at!==count)return;
  nightCursor905.set(rec,0)
 }else if(rec.talk906&&!rec.talk906.done){
  const state=rec.talk906;
  if(choices){
   if(!Number.isInteger(choice)||!choices[choice])return;
   state.picks.push(choice);sfx908('choice')
  }else if(choice!==undefined)return;
  if(at===count-1){
   if(!conclude906(s,log,rec))return;
   $('top').innerHTML=navBar(true)
  }else state.at++;
  if(!put('auto',s)&&!inMemory){inMemory=true;toast('浏览器存储空间不足，请导出存档')}
 }else{
  if(choice!==undefined||at>=count)return;
  nightCursor905.set(rec,at+1)
 }
 // Replace only the text, keeping both live actors mounted.
 const template=document.createElement('template');
 template.innerHTML=nightResult76(s);
 const next=template.content.querySelector('.duet905'),pane=scene.querySelector('.duetText905');
 scene.dataset.at=next.dataset.at;scene.dataset.speaker=next.dataset.speaker;
 pane.replaceChildren(...next.querySelector('.duetText905').childNodes);
 lobbySync821();
 if(keyboard)pane.querySelector('button')?.focus({preventScroll:true})
}
function nightResult76(x){
 const f=x.flow,log=f.log,rec=log.late76||log.night76;
 const extra=nightCanStay(x,log);
 let follow='';
 if(rec?.id==='invite'&&['ruo','mian','ke'].includes(rec.who))follow=`<button class="n76Link" onclick="invite('${rec.who}')">${icon('calendar',15)}约${people[rec.who].slice(1)}出门 ${icon('right',14)}</button>`;
 if(rec?.id==='delivery'&&!rec.ordered&&x.mobile?.ordered!==x.date&&x.cash>=16)follow='<button class="n76Link" onclick="nightOrder76()">加点焦糖布丁 · ¥16 '+icon('right',14)+'</button>';
 const foot=`<div class="n76Foot">
 <button class="n76Sleep" onclick="end75('')">${icon('n75Moon',18)} 关灯睡觉</button>
 ${extra?`<button class="n76Later" onclick="latePanel76(true)">再做一件事 ${icon('right',14)}</button>`:''}
 </div>${log.late75?'<div class="n76Penalty">今晚熬夜，明早会更累。</div>':''}`;
 const lines=bedside905(rec);
 if(lines)return nightPane905(x,rec,lines,follow,foot);
 return `<div class="n76Result" aria-live="polite">
 <div class="n76Tag">${icon('star',14)} ${rec?.mode78?esc(talkLines78[rec.who]?.[rec.mode78]?.[rec.topic78]?.[0]||'夜谈'):log.late76?'夜深了':rec?nightTitles76[rec.family]:'睡前时光'}</div>
 <h2>${esc(rec?.title||'要关灯了吗？')}${gradeBadge9(rec?.result9)}</h2>
 ${rec?.mode78?talkBubble78(rec):'<p>'+esc(rec?.line||log.actions[5]||'窗外的灯渐渐暗了。')+'</p>'}
 ${thought9(rec?.result9)}
 ${rec?nightDeltas76(rec):''}${rec?.work79?'<div class="n76Hint">'+esc(rec.work79)+' · 月末结算</div>':''}
 ${rec?.hint||rec?.food?`<div class="n76Hint">${esc([rec?.food,rec?.id==='doze'?'趴着睡了一小会儿':rec?.hint].filter(Boolean).join(' · '))}</div>`:''}
 ${follow}</div>
 ${foot}`
}
function latePanel76(open){
 if(!liveNight76()||s.flow.i!==6||open&&!nightCanStay(s))return;
 const stage=document.querySelector('#root .n76Stage');
 if(!stage)return;
 stage.classList.toggle('n76Extra',open);
 const deck=stage.querySelector('.n76Deck');
 deck.innerHTML=open?`<div class="n76Question"><button class="n76Back" onclick="latePanel76(false)">${icon('left',17)} 返回</button><h2>再留一会儿</h2></div><div class="n76Penalty">熬夜会让压力累积，明早会更累。</div>${nightMenu76(s,'late')}`:nightResult76(s);
 lobbySync821();stage.scrollTop=0;deck.querySelector('button')?.focus({preventScroll:true})
}
function nightScreen76(d,live){
 const ctx=live?s:pickerState(d);
 const result=live&&s.flow.i===6;
 const hours=result?'23':'20';
 const prior=live?null:weekPlan(d)?.[5];
 const clear=prior&&prior.id!=='idle75'&&!prior.autoFill;
 const question=live?(ctx.stress>=60?'今晚，歇一会儿吧':'今晚，做点什么？'):d===s.date?'今晚，做点什么？':'那晚，做点什么？';
 const controls=`<div class="n76Nav">
 ${[['phone','手机',7],['shirt','衣柜',3],['calendar','日程',8]].map(([iconKey,word,idx])=>`<button onclick="gotoPage(${idx})" aria-label="${word}">${icon(iconKey,19)}<span>${word}</span></button>`).join('')}
 </div>`;
 const foot=result?'':nightMenu76(ctx,live?'play':'plan');
 const sky=Array.from({length:14},(_,i)=>`<i style="--x:${9+(i*37)%82}%;--y:${6+(i*17)%43}%;--t:${-.82*i}s"></i>`).join('');
 return `<section class="n76Stage ${live?'':'n76Plan'} ${result?'n76End':''}" data-day="${d}" data-origin="${s.date}" data-mode="${live?'play':'plan'}" aria-label="夜间安排">
 <div class="n76Sky" aria-hidden="true">${sky}</div>
 ${live?'':`<div class="n76Top"><div class="n76Day">${icon('n75Moon',19)} <b>${md(d)}</b><span>${week(d)}</span>${preview75?'<em>试玩</em>':''}</div>
 <button class="n76Tool" aria-label="关闭" onclick="closeModal()">${icon('x',21)}</button></div>`}
 <div class="n76Time"><div><b>${hours}</b><span>:</span>00</div><small>${icon('pin',15)} ${homeLabel(ctx)}</small>
 ${!live?'<em>预排 · 到时结算</em>':''}</div>
 ${live?vitals823(ctx):''}
 <div class="n76Dock">
 ${live?'':nightRing9(ctx,result,live)}
 <div class="n76Deck">${result?nightResult76(ctx):`<div class="n76Question"><h2>${question}</h2>${live?`<button type="button" class="nightOut21" onclick="cityOpen()">${icon('compass',18)}外出</button>`:'<span>预排夜间行动</span>'}</div>${foot}${clear?' <button class="n76Cancel" onclick="nightPick76(this,\'idle75\')">取消预排，晚上再选</button>':''}`}</div>
 ${!live&&s.date===d?controls:''}
 </div></section>`
}
// A playable, isolated preview. Advance the normal simulation to Thursday night.
function demo76(){
 s=init(false);
 simulate(s,'2026-09-02',true);
 s.moments={seen:{},mail:[],...s.moments,last:s.date};
 for(const i of [1,3,4])if(!s.plan[i].fixed)s.plan[i]={id:i===1?"class":i===3?"photo":"class",manual:true};
 for(let n=0;n<18;n++){
  const r=simulate(s,s.date,false,false,true);
  if(r.choose75===5)break;
  if(r.event)resolve(s,chooseAuto(s,byId(s.pending,s)),true);
  else if(r.offer)resolveMoment(s,sceneAuto(s,s.flow),true);
  else if(r.enroll){campusEnrollDefault(s);syncCampusPlan(s)}
  else if(r.choose75!=null)break
 }
 if(s.flow?.wait75===5){
  s.journey={start:s.date,until:s.date,fast:false};
  s.seed=(s.seed+Math.floor(Math.random()*4294967296))>>>0
 }
 onTitle=false;page=0;draw()
}
;
// Keep the original automatic save outside the localStorage used by all live slots.
// A single read/write transaction prevents a second tab from replacing the first copy.
let pre77=null,preState77='';
function preRow77(){
 const el=document.getElementById('pre77row');
 if(!el)return;
 el.hidden=!pre77;
 if(!pre77)return;
 const label=['saved','local'].includes(preState77)?'升级前备份':preState77==='pending'?'正在备份':'临时副本，请先导出';
 el.innerHTML=`<div class="row"><div><b>7.7 ${label}</b><small style="display:block">${esc(heroName(pre77))} · ${esc(yd(pre77.date))}</small></div><div class="line">
 <button class="btn" onclick="exportSave(pre77,'_7.7升级前')">导出</button>
 <button class="btn" onclick="restore(copy(pre77))">读取</button></div></div>`
}
let pre78=null,preState78='';
function preRow78(){
 const el=document.getElementById('pre78row');
 if(!el)return;
 el.hidden=!pre78;
 if(!pre78)return;
 const label=['saved','local'].includes(preState78)?'升级前备份':preState78==='pending'?'正在备份':'临时副本，请先导出';
 el.innerHTML=`<div class="row"><div><b>7.8 ${label}</b><small style="display:block">${esc(heroName(pre78))} · ${esc(yd(pre78.date))}</small></div><div class="line">
 <button class="btn" onclick="exportSave(pre78,'_7.8升级前')">导出</button>
 <button class="btn" onclick="restore(copy(pre78))">读取</button></div></div>`
}
function readLegacy78(profile,state){
 try{
  if(profile&&readable978(profile)){
   pre78=profile;preState78=state;preRow78()
  }
 }catch{}
}
let pre79=null,preState79='';
function preRow79(){
 const el=document.getElementById('pre79row');
 if(!el)return;
 el.hidden=!pre79;
 if(!pre79)return;
 const label=['saved','local'].includes(preState79)?'升级前备份':preState79==='pending'?'正在备份':'临时副本，请先导出';
 el.innerHTML=`<div class="row"><div><b>7.9 ${label}</b><small style="display:block">${esc(heroName(pre79))} · ${esc(yd(pre79.date))}</small></div><div class="line">
 <button class="btn" onclick="exportSave(pre79,'_7.9升级前')">导出</button>
 <button class="btn" onclick="restore(copy(pre79))">读取</button></div></div>`
}
function readLegacy79(profile,state){
 try{
  if(profile&&readable978(profile)){
   pre79=profile;preState79=state;preRow79()
  }
 }catch{}
}
let pre80=null,preState80='';
function preRow80(){
 const el=document.getElementById('pre80row');
 if(!el)return;
 el.hidden=!pre80;
 if(!pre80)return;
 const label=['saved','local'].includes(preState80)?'升级前备份':preState80==='pending'?'正在备份':'临时副本，请先导出';
 el.innerHTML=`<div class="row"><div><b>8.0 ${label}</b><small style="display:block">${esc(heroName(pre80))} · ${esc(yd(pre80.date))}</small></div><div class="line">
 <button class="btn" onclick="exportSave(pre80,'_8.0升级前')">导出</button>
 <button class="btn" onclick="restore(copy(pre80))">读取</button></div></div>`
}
// If the database is unavailable or an action arrives before its transaction
// commits, keep a recovery copy with room for subsequent autosaves.
let clearing802=false;
function fallback80(){
 if(clearing802)return;
 if(!pre80||preState80==='saved'||preState80==='local')return;
 preState80='memory';
 try{
  const raw=JSON.stringify(pre80),key=storageKey+'beforeUpdate80';
  if(!localStorage.getItem(key)){
   let used=0;
   for(let i=0;i<localStorage.length;i++){
    const name=localStorage.key(i);
    if(!name?.startsWith(storageKey))continue;
    used+=name.length+(localStorage.getItem(name)||'').length
   }
   if(used+raw.length<2000000)localStorage.setItem(key,raw)
  }
  if(localStorage.getItem(key)===raw)preState80='local'
 }catch{}
 preRow80()
}
function readLegacy77(profile,state){
 try{
  if(profile&&readable978(profile)){
   pre77=profile;preState77=state;preRow77()
  }
 }catch{}
}
let rollback905=null, archived905=false;
function backupRow905(){
 const node=document.getElementById('backup905');
 if(!node||!rollback905)return;
 node.hidden=false;
 node.innerHTML=`<div class="row"><div><b>9.0.5 ${archived905?'升级前备份':'临时副本，请先导出'}</b><small style="display:block">${esc(heroName(rollback905))} · ${esc(yd(rollback905.date))}</small></div>
 <div class="line"><button class="btn" onclick="exportSave(rollback905,'_9.0.5升级前')">导出</button><button class="btn" onclick="restore(copy(rollback905))">读取</button></div></div>`
}
function backup80(old){
 if(vnSample||preview75)return;
 const snapshot905=hasProgress&&Object.hasOwn(autoData,'social')?JSON.stringify(autoData):null;
 if(snapshot905)rollback905=JSON.parse(snapshot905);
 readLegacy77(get('beforeBalance77'),'local');
 readLegacy78(get('beforeUpdate78'),'local');
 readLegacy79(get('beforeUpdate79'),'local');
 const retained=get('beforeUpdate80');
 try{if(retained&&readable978(retained))old=retained}catch{}
 const original=old?JSON.stringify(old):null;
 if(original){pre80=JSON.parse(original);preState80='pending'}
 const fallback=fallback80;
 try{
  if(!window.indexedDB)return fallback();
  const open=window.indexedDB.open(storageKey+'rollback',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('archives');
  open.onerror=open.onblocked=fallback;
  open.onsuccess=()=>{
   const db=open.result;
   try{
    const tx=db.transaction('archives',original||snapshot905?'readwrite':'readonly');
    const records=tx.objectStore('archives'),query=records.get('before80');
    const old905=records.get('before905');
    let loaded905=null;
    old905.onsuccess=()=>{
     if(old905.result===undefined){
      if(snapshot905){records.add(snapshot905,'before905');loaded905=rollback905}
     }else{
      try{
       const archived=JSON.parse(old905.result);
       if(readable978(archived))loaded905=archived
      }catch{}
     }
    };
    // Never replace or migrate the earlier archive.
    const legacy=records.get('before77');
    legacy.onsuccess=()=>{
     if(legacy.result!==undefined){
      try{readLegacy77(JSON.parse(legacy.result),'saved')}catch{}
     }
    };
    const last=records.get('before78');
    last.onsuccess=()=>{
     if(last.result!==undefined){
      try{readLegacy78(JSON.parse(last.result),'saved')}catch{}
     }
    };
    const before=records.get('before79');
    before.onsuccess=()=>{
     if(before.result!==undefined){
      try{readLegacy79(JSON.parse(before.result),'saved')}catch{}
     }
    };
    tx.onabort=fallback;
    query.onsuccess=()=>{
     if(query.result===undefined){
      if(original)records.add(original,'before80')
     }else{
      const prior=JSON.parse(query.result);
      if(!readable978(prior))return tx.abort();
      pre80=prior
     }
    };
    tx.oncomplete=()=>{
     if(loaded905){rollback905=loaded905;archived905=true;backupRow905()}
     preState80='saved';
     try{
      const key=storageKey+'beforeUpdate80';
      if(pre80&&localStorage.getItem(key)===JSON.stringify(pre80))localStorage.removeItem(key)
     }catch{}
     preRow80()
    };
   }catch{fallback()}finally{db.close()}
  }
 }catch{fallback()}
}
;
// NanChuan is a real-time-of-day view over the same saved day as the planner.
// Looking around costs nothing. Only a completed journey or stop advances time.
const citySites=[
 ['temple','松风寺','寺庙'],['hospital','南川市立医院','医院'],['school','南川大学','学校'],
 ['burger','麦浪汉堡','快餐店'],['cars','远帆车行','车店'],['clothes','织夏衣舍','服饰店'],['beach','鹿港海滩','海滩'],
 ['mart','晴川便利店','便利店'],['bar','潮汐酒吧','酒吧']
].map(([id,name,type],index)=>({id,name,type,index}));
const citySite=id=>citySites.find(place=>place.id===id);
const cityRoads=[
 [],[65],[64,55],[78,38,30],[90,86,38,59],[99,75,45,30,41],[130,108,85,68,52,42],[107,95,58,53,23,36,27],[122,91,70,49,50,22,21,32]
];
function cityMinutes(a,b,driving=!!s.equipment?.car){
 if(a===b)return 0;
 const i=citySite(a).index,j=citySite(b).index,t=cityRoads[Math.max(i,j)][Math.min(i,j)];
 return driving?Math.ceil(t/4)+3:t
}
function cityFormat(m){return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
function cityTimeAt(i){
 const [h,m]=time821(i).split(':').map(Number);
 return h*60+m
}
function cityCursor(x){
 const f=x.flow;
 return !f?(x.noon?3:0):runExtra821(f)??(f.i===6?-1:f.i)
}
function cityClock(x){
 const i=cityCursor(x),c=x.city;
 if(c?.date===x.date&&c.cursor===i&&Number.isInteger(c.minute)&&c.minute>=420&&c.minute<=1380)return c.minute;
 return i===-1?1380:cityTimeAt(i)
}
function cityLocation(x){
 return x.city?.date===x.date&&citySite(x.city.here)?x.city.here:'school'
}
// Hours are local to the game's clock. Midnight-crossing times use a next-day close.
// The school is always reachable, even if a scheduled activity was missed.
const hours21={
 temple:[360,1080],hospital:[480,1050],school:[0,1440],burger:[420,1320],
 cars:[540,1080],clothes:[600,1260],beach:[360,1320],mart:[0,1440],bar:[1080,1560]
};
function venue21(id,minute=cityClock(s)){
 const [start,end]=hours21[id],all=start===0&&end===1440;
 const local=end>1440&&minute<end-1440?minute+1440:minute;
 const open=local>=start&&local<end,wait=Math.max(0,start-local);
 const hours=all?(id==='school'?'随时返校':'24 小时营业'):cityFormat(start)+' 至 '+(end>1440?'次日 ':'')+cityFormat(end%1440);
 return {open,wait,hours,all,start,remaining:Math.max(0,end-local)}
}
function venueInfo21(id,now,eta){
 const curr=venue21(id,now),dest=venue21(id,eta);
 const status=dest.wait?'抵达时尚未营业':!dest.open?(curr.open?'抵达时已打烊':'已打烊'):!curr.open?'抵达时已开门':dest.remaining<=30?'即将打烊':'营业中';
 return {hours:curr.hours,open:curr.open,wait:dest.wait,closed:!dest.open&&!dest.wait,status,all:curr.all}
}
function venueCard21(p){
 const lead=p.id==='hospital'?'门诊':p.id==='beach'?'服务站':p.all?'':'营业时间';
 let mart='';
 if(p.id==='mart'){
  const done=s.flags.martHired===true,visits=s.martVisits||0;
  mart='<div class="martTrack21">'+(done?'已入职 · 周一至周五可在「日程」里排班':
    '到店 '+visits+' 次 · 交流 '+precise(s.communication)+'<span>满 5 次且交流超过 60 可获邀</span>')+'</div>'
 }
 return '<div class="venue21 '+(p.closed?'shut21':p.wait?'soon21':'')+'">'+icon('clock',15)+
   '<span>'+lead+' '+p.hours+'</span>'+(p.all?'':'<strong>'+p.status+'</strong>')+'</div>'+mart
}
function martArrive21(){
 if(s.city.martCounted)return;
 s.city.martCounted=true;
 s.martVisits=(Number.isSafeInteger(s.martVisits)&&s.martVisits>0?s.martVisits:0)+1;
 if(s.flags.martHired!==true&&s.martVisits>=5&&s.communication>60)s.city.invite=true
}
function martHire21(yes){
 const c=citySceneView();
 if(cityView?.confirm||c?.kind!=='invite'||!s.city.invite||cityLocation(s)!=='mart')return;
 delete s.city.invite;
 const log=s.flow?.log;
 if(yes){
  s.flags.martHired=true;
  log?.notes.push('晴川便利店 · 答应了乔店长的兼职邀请。周一到周五可以排班了。')
 }
 s.city.receipt={id:yes?'martYes':'martLater',at:1,line:yes?'已入职':'下次再聊',
  result:{title:yes?'晴川便利店 · 已入职':'暂缓入职',noPrice:true,
  fact:yes?'周一至周五，打开「日程」选「工作」里的便利店兼职。每班基础工资 ¥80。':'下次再到店时，可以重新答复乔店长。',changes:[]}};
 cityPersist();cityRenderVenue()
}
function martHello21(){
 if(s.flags.martHired)return '今天来买点什么？下回上班，围裙还放老地方。';
 if(s.martVisits>=5)return '又见面啦。你们学校最近有活动吗？这几天饭团总是卖得特别快。';
 if(s.martVisits>1)return '又来啦！饼干换到第二排了，别的都还在老地方。';
 return '欢迎光临！想带点什么回去？'
}
function barRide21(x){return x.flags.barDrink===x.date&&!!x.equipment?.car}
function barAction21(x,action){
 const drank=x.flags.barDrink===x.date,danced=x.flags.barDance===x.date;
 const sip=(alcohol,key,label,price)=>action(key,label,20,price,y=>{
  if(alcohol)y.flags.barDrink=y.date;
  const gain=snackFullness(y,alcohol?4:6);
  y.month.meal+=alcohol?38:price;y.month.extra++;
  (y.wardSnacks??=[]).push(alcohol?'海盐梅酒':'青柠苏打');
  fx(y,{full:gain,mood:alcohol?3:2});
  manualFood827(y);
  return alcohol?'第一次喝到杯口沾着海盐的梅酒。':'苏打水冒着细泡，青柠片抵在杯沿。'
 },isFull(x)||alcohol&&drank);
 const ride=x.equipment?.car;
 return [
  sip(true,'cocktail',drank?'梅酒 · 今晚已喝过':isFull(x)?'海盐梅酒 · 太饱了':ride?'海盐梅酒 · 含代驾':'海盐梅酒',ride?66:38),
  sip(false,'limeSoda',isFull(x)?'青柠苏打 · 太饱了':'青柠苏打 · 无酒精',18),
  action('danceBar',danced?'跳舞 · 今晚已跳过':'去舞池跳舞',35,0,y=>{
   y.flags.barDance=y.date;
   fx(y,{stress:-4,mood:3,full:-6,sport:skillGain(y,'sport',.08),communication:.12});
   return '和邻桌的女生学会了一个新舞步。'
  },danced)
 ]
}
const coastLines21={
 mart1:['巧克力装好了。外头热，别在包里放太久。','上次忘了拿出来，最后只能拿勺子吃。','那这回放在最上面，一打开包就能看见。'],
 mart2:['这包薯片刚补上，你挑得真巧。','我们寝室上回为最后一片还猜了拳。','那你可得护好了，我给你单独装。'],
 mart4:['曲奇盒里有四个小袋，正好分着吃。','那可太巧了，我们寝室正好四个人。','下次有新口味，我给你们留一盒尝尝。'],
 martYes:['那我就把你加进排班表啦，课多的时候少排点。','好！我先把课表对一遍，再挑空着的那几限。','行，第一班我带你。围裙就挂在收银台后面。'],
 martLater:['怕跟上课撞在一起吗？','有点。我想先看看这学期的课表。','那就先忙学校的事。下次来，咱们再聊。'],
 cocktail:['小口尝尝，先碰到杯沿那一圈盐。','诶，先是咸的，然后才尝出梅子味。','这是我们这儿的招牌。今晚就喝这一杯吧，给你倒点水。'],
 limeSoda:['小心，气泡都快冒出来了。','好酸！可我还想再喝一口。','下回给你换成香橙，你帮我比比哪杯好喝。'],
 danceBar:['刚刚教你转圈的那位，是我们这儿的常客。','我跟她跳了半首才发现，我俩一直是反的。','我还以为你们是故意的，像在照镜子。']
};

function cityAgenda(){
 const a=[];
 for(const i of [...dayPeriods821(s.date),5]){
  if(slotDone(s,i))continue;
  const p=s.plan[i],lock=lockedStory(s,s.date,i)||(vnIsTrial(s,i)?'体验预约':'');
  if(!p||!lock&&!p.fixed&&!p.meet&&!p.trip&&!p.text&&p.id==='idle75'&&i!==5)continue;
  const name=lock||(p.fixed&&p.mode==='leave'&&p.id==='idle75'?'':planName(p,i));
  if(name)a.push({i,at:cityTimeAt(i),name,hard:!!lock})
 }
 // Keep the one-off tutorial, clinic visit and enrolment choices interactive.
 const protect=(i,name)=>{if(!slotDone(s,i))a.push({at:cityTimeAt(i),name,hard:true})};
 if(s.date===nextVisit80(s)&&!s.seen['check80-'+s.date])protect(2,'定期体检');
 if(s.date===springJobs813.date&&springJobs813.when(s)&&!s.seen.springJobs813)protect(springJobs813.slot,'求职选择');
 if(s.vn&&s.date==='2026-09-01'){
  if(!s.seen.firstTable)protect(3,'寝室合照');
  if(!s.seen.common03)protect(5,'新生故事')
 }
 const birthday=calendarBirthday(s,s.date);
 if(birthday&&!s.seen[birthday.id])protect(5,'生日');
 a.push({at:1380,name:'准备入睡',hard:true});
 return a.sort((u,v)=>u.at-v.at||Number(v.hard)-Number(u.hard))
}
function cityBeforeTrip(){
 if(guidePhase(s)||wxWaiting(s))return '我得先办完入学手续，跟室友打个招呼。';
 if(campusNeeds(s))return '先把这学期的课选好，再决定什么时候出门吧。';
 if(s.pending||s.flow?.offer||pendingDuet906(s.flow?.log)||dadDue825(s))return '先把眼前的事情处理完再出门吧。';
 if(s.flow?.i===6&&cityLocation(s)==='school'||cityClock(s)>=1380)return '已经很晚了，明天再去吧。';
 return ''
}
let cityView=null;
function cityForecast(place,minutes=0,car=!!s.equipment?.car){
 const here=cityLocation(s),now=cityClock(s),eta=now+cityMinutes(here,place);
 const slot=venue21(place,eta),wait=here===place?0:slot.wait;
 const arrival=eta+wait;
 const back=arrival+minutes+cityMinutes(place,'school',car);
 const agenda=cityAgenda(),next=agenda[0],cut=agenda.find(e=>e.hard&&back>e.at);
 const late=agenda.filter(e=>!e.hard&&back>e.at);
 const direct=now+cityMinutes(here,'school');
 const newRisk=late.filter(e=>direct<=e.at);
 const block=here==='school'?cityBeforeTrip():'';
 let message=block;
 if(!message&&cut)message=cut.at===1380?'太晚了，我得在 23:00 前回去睡觉。':'我得赶上 '+cityFormat(cut.at)+' 的「'+cut.name+'」，这趟来不及了。';
 if(!message&&late.length){
  const missed=late.slice(0,2).map(e=>cityFormat(e.at)+' 的「'+e.name+'」').join('、');
  message=(place==='school'&&here==='school'?'这样就要到 '+cityFormat(back)+' 了，':'我最快 '+cityFormat(back)+' 才能回校，')+missed+(late.length>2?'等 '+late.length+' 项安排':'')+'就赶不上了。'
 }
 if(!message&&place!=='school'&&next.at-back<=15){
  const leave=next.at-cityMinutes(place,'school',car);
  message=(leave-arrival-minutes<=15?'得抓紧了，':'')+'最晚 '+cityFormat(leave)+' 得出发回校，才能赶上'+(next.at===1380?'睡觉时间。':'「'+next.name+'」。')
 }
 if(!message)message=here==='school'?'想去哪儿？先看看要走多久。':'现在出发，'+cityFormat(back)+' 能到学校。';
 if(late.length===1&&late[0].name==='夜间安排'&&!cut&&!block){
  message='这趟最快 '+cityFormat(back)+' 回校，今晚就不在宿舍安排活动了。'
 }
 const consequence=late.length===1&&late[0].name==='夜间安排'?'记得 23:00 前回校。':late.some(e=>s.plan[e.i]?.fixed&&s.plan[e.i].mode!=='leave'&&s.plan[e.i].fixed.kind!=='club')?'错过的安排会跳过，未请假的课程记缺勤。':'错过的安排会自动跳过。';
 return {now,arrival,back,wait,next,late,newRisk,consequence,blocked:!!(block||cut),message,warn:!!(block||cut||late.length||next.at-back<=15)}
}
function cityModel(){
 const here=cityLocation(s),selected=cityView.selected,now=cityClock(s),f=cityForecast(selected||here);
 const places=citySites.map(p=>{
  const minutes=cityMinutes(here,p.id),arrival=now+minutes;
  return {...p,...venueInfo21(p.id,now,arrival),minutes,arrival:cityFormat(arrival),back:cityFormat(arrival+cityMinutes(p.id,'school'))}
 });
 const actions=selected===here?cityActivities(s,here).map(a=>({
  id:a.id,label:a.label,cost:a.price?yuan(a.price):'免费',
  disabled:!!a.disabled||s.cash<a.price&&a.price>0
 })):[];
 return {date:md(s.date)+' '+week(s.date),clock:cityFormat(now),cash:yuan(s.cash),mode:barRide21(s)?'代驾':s.equipment?.car?'驾车':'步行',
   here,name:heroName(s),selected,places,actions,next:cityFormat(f.next.at)+' · '+f.next.name,
   warn:f.warn||!!cityView.blocked,message:cityView.blocked||f.message,notice:cityView.notice,confirm:cityView.confirm}
}
function citySelect(id){
 if(!cityView||cityView.scene||cityView.confirm||id!=null&&!citySite(id))return;
 cityView.selected=id;cityView.blocked='';cityView.notice='';cityRender()
}
function cityConfirm(ok){
 if(!cityView?.confirm)return;
 const run=cityView.accept;
 cityView.confirm=null;cityView.accept=null;
 if(ok)return run();
 cityRender()
}
function cityAsk(title,text,label,run){
 cityView.confirm={title,text,label};cityView.accept=run;cityRender()
}
function cityWarn(text){cityView.blocked=text;cityRender()}
function cityBegin(){
 if(s.flow)return s.flow;
 const event=selectStory(s);
 s.pending=null;
 const f=openScheduleDay(s);
 if(event)f.storyId=event.id;
 if(s.campus?.current&&!s.campus.current.work9)homeworkLedger9(s);
 return f
}
// Consume only start times actually passed while away. Equality means on time.
// Calling the normal frame preserves meals, digestion, attendance and slot order.
function cityAdvance(f,to,minute,description,activity=null){
 const log=f.log,missed=[],atSchool=cityLocation(s)==='school'&&to==='school';
 log.notes.push(cityFormat(minute)+' · '+description);
 while(f.i<6){
  const i=runExtra821(f)??f.i;
  if(cityTimeAt(i)>=minute)break;
  const p=s.plan[i],automatic=i===0||i===2;
  if(!automatic&&p&&(p.fixed||p.id!=='idle75'||p.text||p.trip||p.meet||i===5)){
   const name=planName(p,i);
   if(i===5&&name==='夜间安排'&&!p.fixed&&!p.meet&&!p.text){
    log.nightOut21=citySite(to==='school'?cityLocation(s):to).name
   }else if(!(p.fixed&&p.mode==='leave'&&p.id==='idle75')){
    missed.push(name);
    (log.missedCity??={})[i]=name;
    log.notes.push(cityFormat(cityTimeAt(i))+(atSchool?' · 没赶上「':' · 外出未归，错过了「')+name+'」。')
   }
  }
  scheduleFrame(s,f,i,false,automatic?false:atSchool?'campus':'away'); 
  if(i===5&&log.nightOut21)log.actions[5]='今晚去了'+log.nightOut21+'。'
 }
 if(f.wait75!=null&&f.wait75!==f.i)delete f.wait75;
 const sameStore=to==='mart'&&cityLocation(s)==='mart';
 const stay=sameStore?{martCounted:!!s.city.martCounted,invite:!!s.city.invite}:{};
 s.city={date:s.date,minute,here:to,cursor:cityCursor(s),...stay};
 const note=missed.length?'已错过 '+missed.join('、'):'';
 cityView.notice=description+(note?' · '+note:'');
 cityView.blocked=note?'糟了，我没赶上「'+missed.join('、')+'」。':'';
 cityView.selected=to;
 if(activity){
  s.city.inside=true;
  if(activity.talk){
   cityBeginChat(to,activity.id==='meet');
   s.city.chat.result=activity.result
  }else s.city.receipt={id:activity.id,line:activity.line,at:1,result:activity.result}
 }
 inMemory=!put('auto',s);
 return note
}
function cityMove(id,accepted=false,exitAfter=false){
 if(!cityView||cityView.scene||cityView.confirm||!citySite(id))return;
 const from=cityLocation(s);
 if(id===from)return cityEnter();
 const f=cityForecast(id),home=id==='school';
 if(!venue21(id,f.arrival).open)return cityWarn(citySite(id).name+'到那时已经打烊了，明天再去吧。');
 if(!home&&f.blocked)return cityWarn(f.message);
 if(f.wait&&!accepted){
  const note='现在出发，到店后还要等到 '+cityFormat(f.arrival)+' 才开门。';
  const risk=f.newRisk.length?'\n'+f.message+'\n'+f.consequence:'';
  return cityAsk(citySite(id).name+' · 等到开门？',note+risk,'出发并等候',()=>cityMove(id,true,exitAfter))
 }
 // Going straight back is always possible, even after missing a class.
 if(!home&&!accepted&&f.newRisk.length){
  return cityAsk(heroName(s)+' · 等一下',f.message+'\n'+f.consequence,'仍然出发',()=>cityMove(id,true,exitAfter))
 }
 const day=cityBegin(),mode=barRide21(s)?'代驾':s.equipment?.car?'驾车':'步行';
 const desc=mode+'到达'+citySite(id).name+(f.wait?'，等到开门':'');
 // Arrival may include waiting for the doors to open. Only the road counts.
 if(mode==='步行')day.log.walk78=cityMinutes78(day.log,'walk78')+cityMinutes(from,id,false);
 const missed=cityAdvance(day,id,f.arrival,desc);
 if(home&&exitAfter)return cityClose((missed||desc)+' · '+cityFormat(f.arrival)+' 返校');
 cityEnter()
}
function cityAct(id,accepted=false){
 if(!cityView?.scene||cityView.confirm||cityView.intro||cityTalkView()||s.city?.receipt||s.city?.encounter&&id!=='meet')return;
 const here=cityLocation(s);
 if(here!==cityView.selected||s.city.invite&&id!=='meet')return;
 const a=id==='meet'&&s.city?.encounter?cityMeeting(here):cityActivities(s,here).find(item=>item.id===id);
 if(!a||a.disabled||a.price>0&&a.price>s.cash)return;
 const slot=venue21(here);
 if(!slot.open||a.minutes>slot.remaining)return cityAsk('快打烊了','这项服务今天已经来不及了，改天再来吧。','知道了',cityRender);
 const f=cityForecast(here,a.minutes,!!s.equipment?.car||here==='cars'&&a.price>0);
 if(f.blocked)return cityAsk(heroName(s)+' · 等一下',f.message,'知道了',cityRender);
 if(!accepted&&(f.newRisk.length||a.price>=100)){
  const price=a.price?' · '+yuan(a.price):'';
  return cityAsk(a.label+price,(f.warn?f.message+(f.newRisk.length?'\n'+f.consequence:''):a.price?'确认支付 '+yuan(a.price)+' 吗？':'确认继续吗？'),f.newRisk.length?'仍然继续':'确认',()=>cityAct(id,true))
 }
 const day=cityBegin(),before=beforeAction79(s);
 if(a.price)money(s,-a.price,a.label);
 const line=a.run?.(s);
 if(id==='courtyard'||id==='tideWalk')day.log.walk78=cityMinutes78(day.log,'walk78')+a.minutes;
 if(id==='danceBar')day.log.dance78=cityMinutes78(day.log,'dance78')+a.minutes;
 cityAdvance(day,here,f.now+a.minutes,citySite(here).name+' · '+a.label,{...a,line:line||a.label,result:cityOutcome15(a,before)});
 cityView.notice=line||a.label;
 cityRender()
}
function cityExit(){
 if(!cityView)return;
 if(cityView.confirm)return cityConfirm(false);
 if(cityView.scene&&s.city?.receipt&&s.city.receipt.at<3){s.city.receipt.at=3;cityPersist();return cityRenderVenue()}
 if(cityView.scene)return !cityView.intro&&(s.city.encounter||s.city.chat)?cityToService():cityReturnMap();
 if(cityLocation(s)!=='school')return cityMove('school',false,true);
 cityClose()
}
function cityKey(e){
 if(e.key==='Escape'&&cityView&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();cityExit()}
}
function cityOpen(){
 if(cityView||onTitle)return;
 closeModal();widen821(s);skillBadge79?.remove();skillBadge79=null;
 const here=cityLocation(s);
 cityView={selected:here==='school'?null:here,notice:'',blocked:'',confirm:null};
 const root=document.createElement('div');root.id='cityRoot';
 document.body.classList.add('cityOpen');document.body.append(root);
 $('root').inert=true;$('top').inert=true;
 document.addEventListener('keydown',cityKey,true);
 if(cityResumeScene()){cityView.selected=here;cityView.scene=true}
 cityRender()
}
function cityClose(note=''){
 cityDestroy();cityView=null;$('cityRoot')?.remove();
 document.body.classList.remove('cityOpen');$('root').inert=false;$('top').inert=false;
 document.removeEventListener('keydown',cityKey,true);
 draw();if(note)toast(note)
}

;
// Match the snack and energy reports after reloading a mid-day save.
Object.assign(serving80,{'麦浪牛肉堡':1.55,'麦浪鸡腿堡套餐':2.15});
Object.assign(snackCaloriesByName,{'麦浪牛肉堡':460,'麦浪鸡腿堡套餐':740});
Object.assign(serving80,{'海盐梅酒':.55,'青柠苏打':.46});
Object.assign(snackCaloriesByName,{'海盐梅酒':125,'青柠苏打':85});

// The map controller checks the clock and wallet, and posts one ledger entry.
// Only serializable purchases and their effects belong in the game state.
function cityActivities(x,id){
 const list=cityLocalActions(x,id);
 if(id==='cars'||id==='hospital')list.push(cityTalkAction(x,id));
 const slot=venue21(id,cityClock(x));
 for(const a of list)if(!slot.open||slot.remaining<a.minutes){a.disabled=true;a.tooLate=true}
 return list
}
function cityLocalActions(x,id){
 const action=(id,label,minutes,price,run,disabled=false)=>({id,label,minutes,price,disabled,run});
 const food=(key,name,minutes,price,fill,line)=>action(key,name,minutes,price,state=>{
  const gain=snackFullness(state,fill);
  state.month.meal+=price;
  state.month.extra++;
  (state.wardSnacks??=[]).push(name);
  fx(state,{full:gain,mood:Math.round(2*comfortBonus827(state,gain))});
  manualFood827(state);
  return line
 },isFull(x));
 switch(id){
  case 'mart':return [1,2,4].map(i=>action('mart'+i,items[i],5,prices[i],state=>{
   state.stock[i]++;
   return items[i]+' × 1 已放入背包'
  }));
  case 'bar':return barAction21(x,action);
  case 'school':return [
   action('libraryNews','在图书馆翻旧报纸',30,0,state=>{
    fx(state,{major:skillGain(state,'major',.12),stress:1});
    return '我把两家报纸的头版并排摊开。同一件事，标题居然差这么多。'
   }),
   action('courtyard','去操场走一圈',10,0,state=>{
    fx(state,{stress:-1,sport:skillGain(state,'sport',.02)});
    return '跑道旁的草坪刚修剪过，空气里都是青草味。'
   })
  ];
  case 'temple':return [
   action('pineRest','坐在廊下听松涛',25,0,state=>{
    fx(state,{stress:-3});
    return '把手机扣在膝盖上，才听见松枝的声音像下雨。'
   }),
   action('pineWish','写一张祈愿牌',15,10,state=>{
    fx(state,{mood:2,stress:-1});
    return '想了半天，我写下「希望下次来时，能带上想见的人」。'
   })
  ];
  case 'hospital':return [
   action('measureHeight','测身高和体重',10,0,state=>
    '站直，别踮脚……今天量出来是 '+height979(state)+' 厘米，'+state.weight.toFixed(1)+' 公斤。'),
   action('talkToCounselor','心理咨询',50,80,state=>{
    fx(state,{stress:-6});
    return '聊到最后，我终于说出了最近最放心不下的那件事。'
   })
  ];
  case 'burger':return [
   food('beefBurger','麦浪牛肉堡',15,18,22,'第一口就咬到了酸黄瓜，还好我没让店员去掉。'),
   food('chickenCombo','麦浪鸡腿堡套餐',25,29,34,'薯条得趁热吃，最后一根刚好蘸完了番茄酱。'),
   food('coldCola','可乐',5,5,6,'杯子外面全是水珠，我拿纸巾垫了一圈。')
  ];
  case 'cars':return [
   action('inspectCar','看车况和保养记录',20,0,()=>
    '这辆二手小车换过两次轮胎，保养记录倒是记得很细。'),
   action('buyCar',x.equipment?.car?'已购入代步车':'买二手代步车',60,12800,state=>{
    (state.equipment??={}).car=true;
    return '把车钥匙扣上钥匙圈，以后出门就能自己开车了。'
   },!!x.equipment?.car)
  ];
  case 'clothes':{
   // Three coordinated looks rotate weekly. Use the same item IDs, prices,
   // measured sizes and ownership test as the main wardrobe.
   const week=Math.floor((utc(x.date)/DAY+3)/7);
   const rack=[[26,16,1],[38,30,37],[27,7,29],[18,14,1]][week%4];
   return rack.map(i=>{
    const size=suggestedSize(x,i),item=wardrobeItem(i,size,x.date);
    const owned=x.closet.some(a=>a.i===i&&a.size===size);
    const blocked=owned?'已拥有':fitInfo(x,item).ok?'':'暂无合适尺码';
    return action('buyWear'+i,clothes[i]+' · '+size+(blocked?' · '+blocked:''),15,clothingCost(i),state=>{
     state.closet.push(wardrobeItem(i,size,state.date));
     return '试过了，'+size+' 码的'+clothes[i]+'已经放进衣柜。'
    },!!blocked)
   })
  }
  case 'beach':return [
   action('tideWalk','沿潮线散步',35,0,state=>{
    fx(state,{stress:-3,mood:1,sport:skillGain(state,'sport',.06)});
    return '我一路踩着湿沙走回来，刚才那串脚印已经被浪抹平了。'
   }),
   action('surfPhoto','练习拍浪花',30,0,state=>{
    fx(state,{photo:skillGain(state,'photo',.08),mood:1});
    return '总算按准了快门，浪花在礁石上炸开，像一小簇烟火。'
   })
  ];
  default:return []
 }
}

;
const cityStories={
 school:[
  {
   title:'反着走的近路',
   lines:['若曦，去图书馆怎么还往操场走？','穿过看台底下那条道，能少爬两层楼。'],
   choices:[
    ['你带路，我给寝室画张图。','看见那排水龙头没？在最后一个那儿拐。','我标个星，旁边写「若曦发现的」。','写大一点，免得可可又拐进器材室。','地图发出去，可可秒回了一个捂脸。',{ruo:.6,mood:1}],
    ['我想绕远点，脑子里还全是课件。','那走外圈吧，顺道看看跳高队。','刚才那个背越式，你也会吗？','会啊。就是杆子得放低一点，再低一点。','走过半圈，课件总算从脑海里翻篇了。',{stress:-2,ruo:.2}]
   ]
  },
  {
   title:'差一个人的接力',
   lines:['你盯着报名表看了好久。','接力还差个人。我怕一开口，大家不好意思拒绝。'],
   choices:[
    ['我陪你去问，先说清楚要练几次。','一周两次，每次半小时。这样说行吗？','再加一句，想先来试跑也行。','行，走，先去问问隔壁班那两个。','若曦把报名表往我这边挪了挪。',{ruo:.7,stress:-1}],
    ['你先教我交接棒吧，我试试。','手往后伸，掌心朝上。别回头看我。','可我老觉得你追不上来。','你倒是先跑啊，我快踩着你鞋了！','试了三回，最后一回真接住了。',{sport:.06,ruo:.3}]
   ]
  }
 ],
 burger:[
  {
   title:'菜单上的一颗星',
   lines:['可可，菜单上那颗小星星是招牌吗？','我也以为是，凑近一看，写着「含芥末」。'],
   choices:[
    ['你怕芥末？上次怎么都没说？','大家都说好吃，我就跟着点了点头。','以后你冲我眨两下眼，我替你问。','两下是换酱，三下是赶紧给我水。','可可认真排练了一遍，差点把隐形眼镜眨掉。',{ke:.7,mood:1}],
    ['我倒想知道，芥末配什么才好吃。','你闻闻出餐口，是不是有点甜？','蜂蜜？难怪招牌上画了只小蜜蜂。','你等等，我去问问。还真是蜂蜜芥末！','以前只记得辣，原来还有这层甜味。',{taste:.06,ke:.2}]
   ]
  },
  {
   title:'靠窗的双人桌',
   lines:['靠窗那桌空了，你怎么还站着？','椅子挨着玻璃，外面路过的人总跟我对视。'],
   choices:[
    ['你坐里边，我来负责跟人对视。','好，左边过来一个，准备。','……那是咱们班长。','快坐下！她已经开始朝你挥手了。','隔着一层玻璃，我俩笑得直往桌下缩。',{mood:2,ke:.3}],
    ['那去角落吧，刚才你说到哪儿了？','你还记得我在说话啊？店里这么吵。','记得，你妈妈又把你的名字绣错了。','对！你看照片，她把可可绣成了呵呵。','可可把照片放大，我才看清多出来的两个口。',{ke:.7,stress:-1}]
   ]
  }
 ],
 beach:[
  {
   title:'画面边上的人',
   lines:['雨眠，你镜头怎么一直对着那排空椅子？','等风把遮阳伞吹起来一点。你想入镜吗？'],
   choices:[
    ['我从边上跑过去，你抓拍。','跑到第三把伞那儿，回头看我。','现在吗？风把头发全糊脸上了！','就这张。你自己看，笑得眼睛都没了。','我最喜欢的，居然是来不及摆姿势的那张。',{camera:.07,mian:.3}],
    ['我想试试构图，你站这边教我。','先把地平线扶正，再看椅子腿。','往左挪一点，就跟海面那艘船对上了。','嗯，留点空，让它有地方往前开。','雨眠没碰我的手，让我自己按下了快门。',{photo:.06,mian:.4}]
   ]
  },
  {
   title:'海浪之间',
   lines:['你举着手机，怎么屏幕一片黑？','在录海浪。可每次刚要录好，就有人说话。'],
   choices:[
    ['我帮你看着，给我个手势就行。','好，我竖起手指，你就先别动。','这回行吗？我连呼吸都放轻了。','录进来一声肚子叫。别看我，是我的。','雨眠给这段录音起名叫「退潮以后」。',{mian:.7,mood:1}],
    ['把说话声也留下来呢？','刚才有人一直喊「鞋！鞋！」。','接在浪声后面，听得出鞋被卷走了。','我剪一下……还真有点像广播剧。','只换了两个片段的顺序，故事就出来了。',{edit:.07,mian:.3}]
   ]
  }
 ],
 temple:[
  {
   title:'数不清的石阶',
   lines:['若曦，你一路都在小声念什么？','数台阶。数到六十多，被你一问，忘了。'],
   choices:[
    ['我错了，剩下的咱俩一人一半？','我报单数，你接双数。重新从一开始。','二，四，六……你怎么一次跨两级！','习惯了。行行行，按你的步子来。','最后几级，我们的脚步声刚好叠在一起。',{ruo:.6,sport:.04}],
    ['要不先歇会儿，听听树上的声音？','啄木鸟吧。刚才还在左边。','你看，是松鼠在敲松果。','还真是。咱俩在这儿看它，它也看咱俩。','等它抱着松果跑远，我才想起还没数完。',{stress:-2,mood:1}]
   ]
  },
  {
   title:'能说出口的愿望',
   lines:['要是只能许一个愿，你会许什么？','想让队里那个总坐替补席的姑娘上场一回。'],
   choices:[
    ['你有没有当面跟她说过？','怕她觉得我可怜她。','那就说，你想和她搭一次档。','这句好。我本来也最喜欢接她的球。','若曦低头打字，这回一句都没删。',{ruo:.7,mood:1}],
    ['那你自己呢？有没有想要的？','我啊？想有一天谁都别来问我排班。','那我也先不问了，陪你坐坐。','嗯。再坐一会儿，等那片叶子落下来。','叶子一直没掉，若曦倒是慢慢松开了眉头。',{ruo:.4,stress:-2}]
   ]
  }
 ],
 clothes:[
  {
   title:'试衣镜前的考题',
   lines:['可可，你手里这两件有区别吗？','一个叫燕麦，一个叫奶杏。你再仔细看看。'],
   choices:[
    ['拿到窗边看，店里的灯太黄了。','咦，左边这件到了窗边有点发灰。','配你常穿的蓝牛仔裤，左边更清爽。','懂了，下次试衣服我就把那条裤子穿来。','同一块布换个光线，颜色差得还真多。',{style:.07,ke:.3}],
    ['先挡住色名，我猜你会选哪件。','那我闭眼摸一下。好了，你猜。','右边。你一直拿袖口蹭手背。','被发现了！这个软得跟咱寝室那条毯子似的。','她把袖口递过来，我也没忍住摸了两下。',{ke:.6,mood:1}]
   ]
  },
  {
   title:'藏起来的口袋',
   lines:['你怎么沿着裙子侧面摸了一整圈？','找口袋。上回那件只缝了个边，骗得我好惨。'],
   choices:[
    ['你看这儿，拉链藏在褶子里。','还真有！这么小，能装什么呀？','钥匙、发圈，再塞一张公交卡。','够了，剩下的零食你替我拿。','可可连我背包里哪个夹层空着都记得。',{ke:.6,mood:1}],
    ['我们看看样衣是怎么把口袋藏住的。','你翻过来看，里面多缝了一层布。','原来是顺着这条线折进去的。','怪不得正面看不出来，转个身才看得见。','以前看裙子只看花色，今天连缝线都看了。',{style:.08,ke:.2}]
   ]
  }
 ],
 hospital:[
  {
   title:'闹钟响了几次',
   lines:['许医生，您上大学也会设一排闹钟吗？','会啊。最后一个叫「再不起就要跑了」。你呢？'],
   choices:[
    ['我最早那个，常常是室友替我关的。','她睡你隔壁床？','对，她伸手就够着，我还得探半个身子。','难怪她比你熟悉那段铃声。','想起室友闭着眼找手机的样子，我笑出了声。',{mood:2}],
    ['我有时醒得很早，就是不想下床。','醒了以后，一般在想什么？','想课表，想作业，越想越不想动。','听上去，你躺在那里已经忙了好一阵了。','有人听我把这段话说完，心里松快了一点。',{stress:-2}]
   ]
  },
  {
   title:'课表里的空白',
   lines:['许医生，我课表上明明有空，怎么总觉得忙？','拿最近的一次空课来说，你当时在做什么？'],
   choices:[
    ['去了趟打印店，回来又帮同学送了份材料。','路上花的时间，你也算进去了吗？','没算，光排队好像就排了二十分钟。','这么一听，那段时间倒是排得挺满。','原来我一直把跑腿的时间算成了休息。',{stress:-2,discipline:.04}],
    ['跟室友坐在台阶上，看了一会儿蚂蚁搬家。','搬的什么？','一小块饼干。搬到一半还掉进了砖缝。','你连这个都记得，我也有点想知道后来呢。','我第一次在医院里，认真讲完了一群蚂蚁的故事。',{mood:1,stress:-1}]
   ]
  }
 ],
 cars:[
  {
   title:'车窗上的小字',
   lines:['林店长，您看车怎么先看玻璃角落？','这儿有生产标记。你看，左右两块长得一样吗？'],
   choices:[
    ['右边多了几个点，是换过玻璃吗？','光看这个还说不准。你还想看什么？','维修记录里，有没有写换过哪一块？','问到点上了。来，咱们对着这份记录看。','这回我没急着下结论，先把记录翻了一遍。',{biz:.07}],
    ['字太小了，我能拍下来放大看吗？','可以，往旁边站一点，避开头顶那排灯。','这样清楚多了，刚才全是我的脸。','我头一次拍这东西，照片里只有鼻孔。','林店长一本正经地比画起了当时的角度。',{photo:.04,mood:1}]
   ]
  },
  {
   title:'后备厢里的纸箱',
   lines:['展示车里怎么都放着几个空纸箱？','给客人试空间的。你平时最想装什么？'],
   choices:[
    ['四个人的行李，最好还能塞把伞。','那你来排一排，这四个箱子就当行李。','大的横着放，伞卡在旁边……关得上吗？','差一点。把最上面那个转个方向，再试试。','盖子轻轻一扣就合上了，还真像玩拼图。',{mood:2}],
    ['我更想知道，车价之外还要花哪些钱。','想算每月的，还是先看提车那笔？','分开列吧，停车费也单独留一格。','行。你问得细，我这张纸得翻面写了。','原本只盯着标价看，算下来才知道要留多少余地。',{biz:.08,discipline:.03}]
   ]
  }
 ]
};

;
// Each greeting leads directly into the corresponding story’s first exchange.
const citySurprise={
 school:[
  ['诶，若曦！隔老远就认出你那双荧光鞋了！','巧了，我正要去图书馆呢。一起走？'],
  ['咦，若曦？你还在公告栏这儿啊！','你都回来了？我在这儿站了多久啊？']
 ],
 burger:[
  ['诶，可可？你也在啊！','来得正好，帮我看看吃哪个好。'],
  ['咦，可可！你刚发的照片就是在这儿拍的？','对呀！你看我妈又把我名字绣错了。咱找个座儿细说。']
 ],
 beach:[
  ['呀，雨眠！我刚才没挡着你拍照吧？','没事，倒是你，差点让我拍了个大特写。'],
  ['诶？雨眠！你怎么在这儿……','嘘，等这阵浪过去。好啦，现在可以说话了。']
 ],
 temple:[
  ['哎，若曦！真是你呀，追了你好几十级台阶！','早说呀，我等你。六十三，六十四……'],
  ['咦，若曦！你也来写祈愿牌呀？','嗯，我刚拿了笔。给，你先写，我再想想。']
 ],
 clothes:[
  ['诶，可可？镜子里那个真是你呀！','别对着镜子招手啦，我在你背后！快帮我选一件。'],
  ['呀，是你！可可，我俩挑中同一条裙子了？','等一下，先别拿去试，我还得确认一件大事。']
 ],
 hospital:[
  ['诶，雨眠？你怎么在医院，哪儿不舒服吗？','我没事，陪同学来的。刚才还想叫你听听呢。'],
  ['咦，雨眠！穿上这件红马甲我差点没认出来。','今天轮到我做志愿者。你来得正好，帮我看个东西。']
 ],
 cars:[
  ['诶，若曦？你也来看车啊！','来替队里问问租车的事。你猜我刚在愁什么？'],
  ['咦，车窗里冲我招手的是你啊，若曦！','我都挥了半天了，你还绕着车找我。快上来试试！']
 ]
};

// The doctor and dealership manager keep their own service conversations.
const cityExtraMeet={
 hospital:[
  {
   title:'大厅里的钢琴',
   lines:['大厅里有人弹钢琴？','嗯，刚才有个小朋友跑过来，专挑最高的那个音按。'],
   choices:[
    ['弹琴的人没生气呀？','没，还把曲子停了，等他按完再接。','那小朋友听出来了吗？','听出来了。你看，他又踮起脚了。','最后那声叮，连我都跟着等了好久。',{mian:.5,mood:1}],
    ['咱们坐这儿听完这首吧。','好。你坐我这边，这儿看得见琴键。','原来你刚才一直在跟着动手指。','被你发现了。我只会开头这几小节。','雨眠在我手背上，把开头那几小节又弹了一遍。',{mian:.6,stress:-1}]
   ]
  },
  {
   title:'画反的箭头',
   lines:['这些小卡片是你画的？','嗯，给问路的人看。可我画了三遍，大家还是往回走。'],
   choices:[
    ['你站到我这边，跟我一起看。','啊，咱俩面对面，你的左边是我的右边！','把纸转过来，咱们从大门走一遍。','走，顺便把拐角那盆大叶子也画上。','走到第三个路口，我一眼就认出了画里的那盆绿萝。',{mian:.4,stress:-1}],
    ['试试把这条线画到电梯口？','那得把我画的小猫擦掉了。','留着，让它坐电梯上楼吧。','好，那二楼也得有只猫等它。','她给二楼那只猫添了条翘得老高的尾巴。',{mood:2,mian:.3}]
   ]
  }
 ],
 cars:[
  {
   title:'多出来的一个座位',
   lines:['队里又有人临时要去？','有个学妹听说车坐不下，偷偷把自己从名单里划了。'],
   choices:[
    ['先给她留个座，咱们再数一遍。','一、二……哎，我把带队老师算了两次！','快告诉她，靠窗的座位还空着。','她秒回了！问我能不能带一大袋橘子。','若曦把那个名字写了回去，还在旁边画了颗橘子。',{ruo:.7,mood:1}],
    ['把座位画出来，每个座上填个人名。','好，前排是司机和老师，后面……等等。','老师怎么又在最后一排？','难怪多出一个人！这张图我要发到队群里。','小小一张座位图，省了好几轮来回确认。',{ruo:.4,biz:.05}]
   ]
  },
  {
   title:'副驾的规矩',
   lines:['怎么一坐进来就递给我一瓶水？','假装咱们去海边玩。你坐副驾，得负责拧瓶盖。'],
   choices:[
    ['收到。林师傅，接下来往哪儿开？','先去接可可。她刚发消息说已经下楼了。','那还早呢，她说的下楼一般是指下床。','太准了！再等五分钟，她该问咱们穿几件了。','车还停在展厅里，我倒真有点想去兜风了。',{ruo:.5,mood:2}],
    ['那我还要负责放歌，手机借我。','先说好，别点我跑步用的那个歌单。','怎么第一首就叫「最后四百米」？','你听开头，教练亲自录的倒计时。','倒计时一响，我俩同时在座位上坐直了。',{ruo:.6,stress:-1}]
   ]
  }
 ]
};

;
const cityService={
 school:{
  name:'沈老师',
  greet:['同学，来查资料，还是想在校园里走走？','这会儿有空？图书馆和操场都挺清静的。'],
  replies:{
   libraryNews:'旧报纸按日期排好了，靠窗那张大桌子正好空着。',
   courtyard:'从这边穿过去就是操场，割草机刚收走。'
  }
 },
 burger:{
  name:'小满',
  greet:['欢迎来麦浪！想吃点什么？','嗨，今天来个汉堡，还是只喝点儿东西？'],
  replies:{
   beefBurger:'你的牛肉堡好了，酸黄瓜也给你留着啦！',
   chickenCombo:'鸡腿堡套餐来啦，薯条刚出锅，番茄酱在这儿。',
   coldCola:'可乐给你，杯子有点滑，纸巾在手边。'
  }
 },
 clothes:{
  name:'叶店长',
  greet:['进来看看呀，这周我挑了三套，你喜欢哪套？','慢慢挑，看中哪套我帮你找尺码。'],
  replies:{
   buyWear:'就这套啦？我把小票放在袋子里了，拿好呀。'
  }
 },
 temple:{
  name:'明远师父',
  greet:['一路上来辛苦了，进来歇歇脚吧。','风正从松林那边吹过来，想坐坐，还是写张祈愿牌？'],
  replies:{
   pineRest:'往廊里再走几步，坐那儿听得最清楚。',
   pineWish:'笔在这儿，想写给谁都好，慢慢想。'
  }
 },
 beach:{
  name:'小岚',
  greet:['嗨，欢迎来鹿港！想去散步，还是找个地方拍照？','第一次来吗？想看哪儿，我给你指路。'],
  replies:{
   tideWalk:'沿着沙滩往前走，回头就能看见咱们服务站。',
   surfPhoto:'站在观景台上，正好能拍到浪打上礁石的瞬间。'
  }
 },
 cars:{
  name:'林店长',
  greet:['欢迎，想看车的话，我把保养记录拿给你。','来，咱们坐下聊，车况和手续都可以问我。'],
  replies:{
   inspectCar:'这本是保养记录，换过什么、哪天换的，都记着呢。',
   buyCar:'手续办好了，钥匙交给你，一路顺风！'
  }
 },
 hospital:{
  name:'许医生',
  greet:['你好，今天想量一下身高体重，还是坐下来聊聊？','请进，今天有什么想让我帮忙的？'],
  replies:{
   measureHeight:'把包放在椅子上就好，等数字停了我帮你记下来。',
   talkToCounselor:'我们有五十分钟，你想从哪件事说起？'
  }
 }
};

;
// Only the script number and the player's choices are saved. The map remains
// behind the conversation. Its own clock, travel rules and wallet stay live.
const cityHosts={
 school:['ruo','和若曦逛校园',15],burger:['ke','和可可看菜单',10],
 beach:['mian','陪雨眠取景',20],temple:['ruo','和若曦走走',15],
 clothes:['ke','和可可挑衣服',15],hospital:['doctor','和许医生聊近况',15],
 cars:['dealer','请教林店长',15]
};
cityHosts.mart=['ke','和可可聊零食',10];
cityHosts.bar=['ruo','和若曦聊几句',15];
cityService.mart={name:'乔店长',greet:['欢迎光临！']};
cityService.bar={name:'阿澈',greet:['晚上好。想喝点什么，还是先去跳支舞？','今天靠窗的位置还空着，坐下正好能看见海。']};
citySurprise.mart=[
 ['诶，可可？我还以为你已经回寝室了！','嘘，帮我看看这两包的口味是不是一样。'],
 ['咦，这么巧？你也来买夜宵啊？','我在给寝室挑明天的早饭。就差你那份啦！']
];
citySurprise.bar=[
 ['诶，若曦？刚才在舞池里转圈的是你啊！','你还真看见了？我差点踩到自己的鞋带。'],
 ['咦，若曦，你怎么也在这儿？','快过来！这个位置正好能看见海上的船。']
];
cityStories.mart=[
 {title:'包装背面的小字',lines:['你拿的两包，正面看起来一模一样啊。','上回买回去辣得我直找水，这回可得看仔细。'],choices:[
 ['给我一包，咱俩对着念。','原味、微辣……哎，字印在封口里了！','找到啦，有小红点的才是辣的。','记住了，今晚吃没点的！','我们把辨认方法发进了寝室群。',{ke:.6,mood:1}],
 ['要不换成曲奇？','你是不是又想吃焦糖味了？','被你猜到了，咱俩一人一半？','那最上面那块得归我。','可可说到最上面那块时，一脸认真。',{ke:.4,stress:-1}]]},
 {title:'早餐的选择',lines:['你怎么知道我明早没空买早饭？','谁刚刚在群里说，要睡到上课前十分钟？'],choices:[
 ['你真记得啊，那我明早负责叫你。','好呀，要是我不起来呢？','把面包放你枕头边，你闻到就醒了。','这个办法对我可能真有用。','我们约好明早一起出门。',{ke:.6,mood:1}],
 ['那我帮你拿些东西吧。','这袋牛奶好重，给你一半。','你居然买了四盒！','每个人都有份呀。','我们把袋子重新分了分。',{ke:.4,stress:-1}]]}
];
cityStories.bar=[
 {title:'反方向',lines:['刚才那个转身，能教我吗？','可以。你先面朝我，跟着我数。'],choices:[
 ['咱俩并排吧，我怕又搞反。','对哦，怪不得你刚才要撞上我。','左、右、转……这回对啦！','再来一次，这次我不喊拍子了。','我终于跟上了若曦的节拍。',{ruo:.6,sport:.04}],
 ['我给你打拍子，你慢慢来。','那你可别越拍越快。','好，最后一拍留给你转圈。','刚好转回来！咱们配合得不错嘛。','若曦转回来时，我们击了个掌。',{ruo:.4,mood:1}]]},
 {title:'窗外的灯',lines:['远处那盏灯怎么一闪一闪的？','是渡船。你看，后面还拖着一道白线。'],choices:[
 ['改天一起坐到对岸看看？','好啊，我们从第一班船坐起。','那你负责叫我起床。','行，早饭你买。','若曦把码头的位置发给了我。',{ruo:.6,mood:1}],
 ['再坐一会儿吧，我喜欢这个位置。','你也觉得从这儿看出去像电影吗？','嗯，连玻璃上的倒影都刚好。','那我往旁边挪挪，让你看全景。','我们坐到渡船驶出了窗框。',{ruo:.4,stress:-2}]]}
];

function cityTalkAction(x,place){
 const [who,label,minutes]=cityHosts[place];
 const seen=x.cityVisits?.[place]?.date===x.date;
 return {id:'chat',label:seen?'今天已聊过':label,minutes,price:0,disabled:seen,talk:true}
}
function cityBeginChat(place,meet=false){
 if(meet){
  const row=s.cityMeetDay.seen[place];
  s.city.chat={topic:row.topic,at:0,meet:true};
  (s.cityMeetCount??={})[place]=(s.cityMeetCount[place]||0)+1;
  return
 }
 const t=(s.cityVisits??={})[place],n=t?.n||0;
 s.cityVisits[place]={n:n+1,date:s.date};
 s.city.chat={topic:n%cityStories[place].length,at:0}
}
function cityTalkView(){
 const state=s.city?.chat,place=cityLocation(s);
 if(!state||s.city.date!==s.date||!s.flow)return null;
 const story=(state.meet?cityExtraMeet[place]||cityStories[place]:cityStories[place])?.[state.topic];
 if(!story)return null;
 const who=state.meet?cityFriend(place):cityHosts[place][0],cityName=people[who]||({doctor:'许医生',dealer:'林店长'})[who];
 const picked=story.choices[state.reply],lines=story.lines.concat(picked?picked.slice(0,4):[]);
 return {place,who,cityName,story,lines,at:state.at,count:6,choices:state.at===1?story.choices:null,
  score:picked?1:0,picked,state}
}
function cityTalkExit(){
 const c=cityTalkView();if(!c)return;
 delete s.city.chat;

 cityView.selected=c.place;
 cityView.notice='';s.city.inside=true;
 inMemory=!put('auto',s);cityRender()
}
function cityTurn(el,choice){
 const c=cityTalkView();
 if(cityView?.confirm||!c||!el.isConnected||c.at!==Number(el.closest('.duet905')?.dataset.at))return;
 if(c.at>=6)return cityTalkExit();
 if(c.choices){
  if(!Number.isInteger(choice)||!c.choices[choice])return;
  c.state.reply=choice;sfx908('choice')
 }else if(choice!==undefined)return;
 c.state.at++;
 if(c.state.at===6){
  const stamp=beforeAction79(s),gain=c.picked[5],before=Object.fromEntries(Object.keys(gain).map(k=>[k,s[k]]));
  fx(s,Object.fromEntries(Object.entries(gain).map(([k,v])=>[k,skillGain(s,k,v)])));
  c.state.delta=Object.entries(gain).map(([k])=>{
   const delta=precise(s[k]-before[k]);if(!delta||!Number.isFinite(delta))return '';
   return (people[k]?people[k]+'好感':statLabels[k]||k)+' '+deltaText({key:k,delta})
  }).filter(Boolean);
  c.state.result??={title:'和'+c.cityName+'聊天',price:0};
  accrueTrait(s,'communication',outingTalk19);
  c.state.result.changes=cityEffects15(stamp);
  const log=s.flow.log;
  (log.cityTalk??=[]).push({place:c.place,topic:c.state.topic,reply:c.state.reply,meet:!!c.state.meet});
  log.notes.push(citySite(c.place).name+' · '+c.picked[4])
 }
 inMemory=!put('auto',s);cityRenderVenue()
}
function cityTalkMemory(log){
 return (log.cityTalk||[]).map(({place,topic,reply,meet})=>{
  const story=(meet?cityExtraMeet[place]||cityStories[place]:cityStories[place])?.[topic],picked=story?.choices[reply];
  if(!picked)return '';
  const who=meet?cityFriend(place):cityHosts[place][0],name=people[who]||(who==='doctor'?'许医生':'林店长');
  return '<details class="n76Memory talkLog906"><summary>'+esc(citySite(place).name)+' · '+esc(story.title)+'</summary>'+
   (meet?citySurprise[place][topic]:[]).concat(story.lines,picked.slice(0,4)).map((v,i)=>'<p'+(i===(meet?4:2)?' class="picked906"':'')+'><b>'+esc(i%2?name:'我')+'</b>'+esc(v)+'</p>').join('')+'</details>'
 }).join('')
}

;
// A visit has an arrival, optional encounter, and a counter. Greetings cost
// nothing. A decision to stay still passes through cityForecast and cityAct.
// A receipt is a snapshot. Reading it, reloading or choosing to leave never
// re-runs a purchase, a time step, food digestion, or relationship changes.
const serviceLines15={
 ...coastLines21,
 libraryNews:['两家报纸都看完啦？找到有意思的地方了吗？','同一场比赛，一家写比分，另一家写了守门员。','下回再翻翻前一天的预告，比在一起看更有意思。'],
 courtyard:['回来啦，操场那边还有人在跑步吗？','有啊，我走了一圈，他们都超过我好几回了。','那几个是田径队的。按自己的步子走就好。'],
 pineRest:['刚才在廊下，可听见什么了？','还以为下雨了，伸出手才知道是风吹松针的声音。','这里叫听雨廊，晴天也听得到。'],
 pineWish:['写好了？可以把木牌挂在那棵树下。','我想把有字的这面朝里，可以吗？','当然。把绳结系紧些，山上的风大。'],
 measureHeight:['量好了，数字已经记在这张单子上了。','谢谢许医生。刚才我还差点踮起脚呢。','我看见啦。等你站稳了，我才记的数。'],
 talkToCounselor:['刚才你停了一会儿，后来还是把那件事说完了。','嗯，一直憋在心里，真讲出来好像没那么难。','那今天就聊到这儿。下次想接着说，我在这儿听。'],
 beefBurger:['牛肉堡的酱汁还合口味吗？','酸黄瓜配这个酱刚刚好，幸亏我没让你去掉。','那就好！刚才看你把面包掀开，我还以为放错了。'],
 chickenCombo:['番茄酱还够吗？','够，最后一根薯条正好把小碟子擦干净。','难怪我来收托盘，差点以为忘记给你配了。'],
 coldCola:['杯子外面都是水，给你张纸巾。','谢谢！差一点就滴到我包上了。','再拿一张裹在杯子上吧。'],
 inspectCar:['保养记录看完了，还有哪儿想问问？','这里换过两次轮胎，两次的单子都在吗？','在，夹在最后一页，里程也写在上面了。'],
 buyCar:['手续都办好了，这两把钥匙都交给你。','终于不用走那么远了。我先把备用的那把收好。','车停在门口左手边。路上慢点儿。'],
 buyWear:['给你装好了，小票在袋子里。','谢谢！刚在镜子前转了一圈，我就决定买它了。','我看出来了，你都照了第三遍了。'],
 tideWalk:['回来啦！刚才走到哪儿了？','一直走到那块大礁石。回来的时候脚印全没了。','潮水已经漫上来啦，回去就走木栈道吧。'],
 surfPhoto:['拍到浪花了吗？','拍到了！等了好久，总算按对了一次快门。','给我看看。哇，连溅起来的水珠都能看清。']
};
const continue15={mart:'继续选购',bar:'再坐一会儿',hospital:'继续咨询',burger:'继续点餐',clothes:'继续挑选',cars:'继续看车',school:'继续逛逛',temple:'再待一会儿',beach:'再逛逛'};
const again15={mart:'还需要带点什么回去吗？',bar:'要再坐一会儿吗？',hospital:'还有什么想问我的？',burger:'还要再加点什么吗？',clothes:'还有哪件想试试？',cars:'还想了解点什么？',school:'还打算去哪儿？',temple:'还想在哪儿坐坐？',beach:'还想去哪里看看？'};
function cityEffects15(before){
 const changes=changesSince(before,s).filter(t=>t.key!=='cash').map(t=>(people[t.key]?people[t.key]+'好感':t.label)+' '+deltaText(t));
 for(const k of slowKeys){
  const gain=slotGain79(s,before,k);
  if(Math.abs(gain)>=.001)changes.push(statLabels[k]+'积累 '+deltaText({key:k,delta:gain}))
 }
 return changes
}
function cityOutcome15(a,before){
 const result={title:a.label,price:a.price,changes:cityEffects15(before)};
 if(a.id.startsWith('mart'))result.fact='背包 +1 · 现有 '+s.stock[Number(a.id.slice(4))]+' 份';
 if(a.id==='cocktail')result.fact=barRide21(s)?'今晚由代驾接送 · 已含代驾费 ¥28':'今晚只喝一杯';
 if(a.id==='measureHeight')result.fact=height979(s)+' 厘米 · '+s.weight.toFixed(1)+' 公斤';
 if(a.id==='buyCar')result.fact='代步车已购入 · 今后自动驾车';
 if(a.id.startsWith('buyWear'))result.fact='已放入衣柜';
 if(a.id==='inspectCar')result.fact='已查阅保养记录 · 更换轮胎 2 次';
 return result
}
function cityResult15(result,oldLine=''){
 if(!result)return '<div class="ncOutcome"><strong>服务结果</strong><span>'+esc(oldLine||'已完成')+'</span></div>';
 const changes=result.changes.length?result.changes:result.fact?[]:['属性无变化'];
 return '<div class="ncOutcome" role="status"><div><strong>'+esc(result.title)+'</strong><span>'+esc(result.noPrice?'':result.price?'花费 '+yuan(result.price):'免费')+'</span></div>'+
  (result.fact?'<b>'+esc(result.fact)+'</b>':'')+
  (changes.length?'<div class="ncDeltas">'+changes.map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>':'')+'</div>'
}
function cityMeters15(){
 const hud=document.querySelector('#cityRoot .ncHud');
 if(!hud)return;
 const old=hud.querySelector('.rings9'),prior=cityView.readings;
 const values=statusBefore(s);
 if(old&&prior&&vitals9.every(k=>values[k]===prior[k]))return;
 const template=document.createElement('template');
 template.innerHTML=ringPanel9(s,'outing',prior);
 const rings=template.content.firstElementChild;
 for(const btn of rings.querySelectorAll('[data-vital]')){
  const k=btn.dataset.vital;
  const value=Math.round(clamp(values[k]));
  btn.querySelector('.ringLabel9').insertAdjacentHTML('beforeend',' <b>'+value+'</b>');
  btn.setAttribute('aria-label',scales9[k].name+' '+value+'，'+symName901(k,values[k])+'，查看规则')
 }
 if(old)old.replaceWith(rings);else hud.appendChild(rings);
 cityView.readings=values
}

function cityFriend(place){return ({hospital:'mian',cars:'ruo'})[place]||cityHosts[place][0]}
function cityMeeting(place){
 const who=cityFriend(place);
 return {id:'meet',minutes:cityHosts[place][2],price:0,label:'和'+people[who]+'聊几句',talk:true}
}
function cityResumeScene(){
 return !!(s.city?.date===s.date&&(s.city.inside||s.city.chat||s.city.encounter||s.city.receipt)&&cityCursor(s)===s.city.cursor)
}
function cityPersist(){inMemory=!put('auto',s)}
function cityEnter(){
 if(!cityView||cityView.scene||cityView.confirm)return;
 const p=cityLocation(s);
 if(!venue21(p).open)return cityWarn(citySite(p).name+'现在没有营业。');
 if(!s.city||s.city.date!==s.date||cityCursor(s)!==s.city.cursor){
  s.city={date:s.date,here:p,minute:cityClock(s),cursor:cityCursor(s)}
 }
 s.city.inside=true;
 cityView.selected=p;if(p==='mart')martArrive21();cityView.scene=true;cityView.intro=true;cityView.more=false;
 cityView.notice='';
 const who=cityFriend(p);
 if(s.cityMeetDay?.date!==s.date)s.cityMeetDay={date:s.date,seen:{}};
 const seen=s.cityMeetDay.seen;
 if(!seen[p]&&!cityBeforeTrip()&&venue21(p).remaining>=cityHosts[p][2]){
  const topic=(s.cityMeetCount?.[p]||0)%2;
  // A first visit introduces the feature. From then on, at most two
  // different friends can turn up, once each, on a given day.
  const peopleSeen=Object.values(seen).map(a=>a.who).filter(Boolean);
  const hit=peopleSeen.length<2&&!peopleSeen.includes(who)&&s.cityVisits?.[p]?.date!==s.date&&
   (!s.cityMetOnce||scHash(s.date+'@'+p+heroName(s))%100<35);
  seen[p]={topic,who:hit?who:null};
  if(hit){
   s.city.encounter={at:0,topic};
   s.cityMetOnce=true
  }
 }
 cityPersist();cityRender()
}
function cityShowVisit(){
 if(!cityView?.intro)return;
 clearTimeout(cityView.timer);cityView.intro=false;cityRenderVenue()
}
function cityReturnMap(){
 if(!cityView?.scene||cityView.confirm)return;
 clearTimeout(cityView.timer);
 cityView.intro=false;cityView.scene=false;
 if(s.city){
  delete s.city.chat;delete s.city.encounter;delete s.city.receipt;delete s.city.inside
 }
 cityView.selected=null;cityView.notice='';cityView.blocked='';
 $('cityScene')?.remove();lobbySync821();cityPersist();cityRender()
}
function cityToService(){
 if(!cityView?.scene||cityView.confirm)return;
 cityView.more=!!s.city.receipt||!!s.city.chat&&!s.city.chat.meet;
 if(cityTalkView())return cityTalkExit();
 delete s.city.encounter;delete s.city.receipt;cityPersist();cityRender()
}
function citySceneView(){
 if(!cityView?.scene||cityView.intro)return null;
 const c=cityTalkView();
 if(c)return {...c,kind:'talk'};
 const place=cityLocation(s),enc=s.city?.encounter,receipt=s.city?.receipt;
 const staff=cityService[place];
 if(enc){
  const who=cityFriend(place);
  return {place,who,cityName:people[who],lines:citySurprise[place][enc.topic],score:1,count:2,at:enc.at,kind:'meet'}
 }
 if(place==='mart'&&s.city.invite&&!receipt){
  return {place,who:'staff',cityName:staff.name,at:1,score:1,count:2,kind:'invite',
   lines:['','你常来，和人说话也挺有耐心。店里周一到周五缺个帮手，每班底薪 80 元。愿意来试试吗？']}
 }
 const script=receipt&&serviceLines15[receipt.id.startsWith('buyWear')?'buyWear':receipt.id];
 const greeting=!venue21(place).open?'今天打烊了，下次再来吧。':cityView.more?again15[place]:place==='mart'?martHello21():place==='bar'&&s.flags.barDrink===s.date?'今晚喝过一杯了。要不要来杯无酒精的？':staff.greet[scHash(s.date+place)%staff.greet.length];
 return {place,who:place==='hospital'?'doctor':place==='cars'?'dealer':'staff',cityName:staff.name,
   lines:receipt?['',...(script||['已经办好了。','谢谢！','不客气。'])]:['',greeting],score:1,count:4,at:receipt?.at||1,kind:receipt?'receipt':'menu'}
}
function cityStep(el){
 if(!el.isConnected||cityView?.confirm)return;
 const c=citySceneView();if(!c)return;
 if(c.kind==='meet'&&c.at===0)s.city.encounter.at=1;
 else if(c.kind==='receipt'&&c.at<3)s.city.receipt.at++;
 else return cityToService();
 cityPersist();cityRenderVenue()
}
function cityGuest(c){
 if(c.who==='staff')return '<div class="ncClerk ncClerk-'+c.place+'"></div>';
 if(c.who==='doctor'||c.who==='dealer')return '<div class="ncLocal '+c.who+'"></div>';
 return '<div id="nightGuest905" class="role905-'+c.who+'"><div><img alt="" src="art/cast74/'+c.who+'0.webp" onerror="this.hidden=true"></div></div>'
}
function cityDialogue(c){
 const {kind,place,at,cityName,lines}=c;
 const go={burger:'去点餐',mart:s.city.invite?'去见乔店长':'去买零食',bar:'去吧台',school:'去问沈老师',cars:'去看车',temple:'去见师父',clothes:'去挑衣服',hospital:'去见许医生',beach:'去服务站'}[place];
 const name=at%2?cityName:heroName(s);
 const speech=(line,aside='')=>'<span class="duetName905"><strong>'+esc(name)+(aside?' <small>'+aside+'</small>':'')+'</strong></span><span class="duetSays905">'+esc(line)+'</span>';
 const line=(body,cb,next)=>'<button type="button" class="duetLine905" onclick="'+cb+'">'+body+'<span class="duetNext905"><span>'+next+'</span>'+icon('down',15)+'</span></button>';
 const leave='<button type="button" class="ncLeave" onclick="cityReturnMap()"><span>离开</span>'+icon('right',15)+'</button>';
 const after=(body,label)=>'<div class="duetAsk906 ncAfter">'+body+'<div class="answers906">'+(venue21(place).open?'<button type="button" onclick="cityToService()"><span>'+label+'</span>'+icon('right',15)+'</button>':'')+leave+'</div></div>';
 if(kind==='talk'){
  if(at<6)return nightContents906(s,c,c,'','','cityTurn');
  const summary=cityResult15(c.state.result,c.state.delta?.join(' · ')||'已聊完');
  return after(speech(c.picked[4],'心声')+summary,c.state.meet?go:continue15[place])
 }
 if(kind==='meet'&&at===1){
  return '<div class="duetAsk906 ncMeet">'+speech(lines[at])+'<div class="answers906"><button type="button" data-act="meet">聊几句'+icon('right',15)+'</button><button type="button" onclick="cityToService()">下次再聊，'+go+icon('right',15)+'</button>'+leave+'</div></div>'
 }
 if(kind==='invite'){
  return '<div class="duetAsk906 ncService ncHire21">'+speech(lines[1])+'<div class="answers906"><button type="button" data-hire="yes">好，我来试试！'+icon('right',15)+'</button><button type="button" data-hire="later">我想再考虑一下'+icon('right',15)+'</button>'+leave+'</div></div>'
 }
 if(kind==='menu'){
  const buttons=(venue21(place).open?cityActivities(s,place):[]).map(a=>{
   const short=a.price>0&&s.cash<a.price;
   const cost=a.tooLate?'即将打烊':a.disabled?'':short?'余额不足 · '+yuan(a.price):a.price?yuan(a.price):'';
   return '<button data-act="'+a.id+'" '+(a.disabled||short?'disabled':'')+'><span>'+esc(a.label)+'</span>'+(cost?'<b>'+esc(cost)+'</b>':'')+icon('right',15)+'</button>'
  }).join('');
  return '<div class="duetAsk906 ncService">'+speech(lines[1])+'<div class="answers906">'+buttons+leave+'</div></div>'
 }
 if(kind==='receipt'){
  const receipt=s.city.receipt;
  const body=speech(lines[at]);
  if(at<3)return line(body,'cityStep(this)','继续');
  return after(body+cityResult15(receipt.result,receipt.line),continue15[place])
 }
 return line(speech(lines[at]),'cityStep(this)','继续')
}
// Move the cast and the text together as the final line makes room for its result.
function cityFinish16(pane,previous){
 if(previous==null)return;
 const panel=pane.querySelector('.duetText905');
 const shift=previous-panel.getBoundingClientRect().top;
 if(Math.abs(shift)<2||!panel.animate)return;
 for(const node of [pane.querySelector('.duetCast905'),panel]){
  node.animate([{transform:'translateY('+shift+'px)'},{transform:'translateY(0)'}],
   {duration:210,easing:'cubic-bezier(.22,.74,.26,1)'})
 }
}
function cityRenderVenue(){
 if(!cityView?.scene)return;
 cityMeters15();
 const p=cityLocation(s),root=$('cityRoot');
 let scene=$('cityScene');
 if(!scene){
  scene=document.createElement('div');scene.id='cityScene';scene.className='n76Stage';
  scene.dataset.site=p;
  const i=['school','burger','beach','temple','clothes','hospital','cars','mart','bar'].indexOf(p);
  scene.style.setProperty('--x',1.5-i%4);scene.style.setProperty('--y',i<4?.5:-.5);
  root.appendChild(scene)
 }
 scene.classList.toggle('ncEvening',cityClock(s)>=1080);
 for(const node of root.children)node.inert=cityView.confirm?!node.matches('.ncModal'):node!==scene&&!node.matches('.ncHud');
 root.querySelector('.ncHere').disabled=true;
 if(cityView.intro){
  if(scene.firstElementChild)return;
  scene.innerHTML='<button type="button" class="ncArrival" onclick="cityShowVisit()" aria-label="进入'+esc(citySite(p).name)+'"><span>'+esc(citySite(p).name)+'</span></button>';
  const cover=new Image();let started=false;
  const start=()=>{if(started||!scene.isConnected||!cityView?.intro)return;started=true;cityView.timer=setTimeout(cityShowVisit,850)};
  cover.onload=cover.onerror=start;cover.src=p==='mart'||p==='bar'?'art/coast-121e05f54707.webp':'art/scenes-a75a82c8fa8a.webp';setTimeout(start,1700);
  return
 }
 const c=citySceneView(),key=c.who+':'+p;
 if(scene.dataset.role!==key){
  scene.dataset.role=key;
  scene.innerHTML='<section class="duet905" aria-label="面对面 · '+esc(c.cityName)+'"><div class="duetPlace905"><span></span></div><div class="duetCast905" aria-hidden="true"><div id="nightLead905"></div>'+cityGuest(c)+'</div><div class="duetText905" aria-live="polite" aria-atomic="true"></div></section>'
 }
 const pane=scene.firstElementChild;
 const priorTop=c.kind==='receipt'&&c.at===3&&pane.dataset.kind==='receipt'&&pane.dataset.at==='2'&&
  !matchMedia('(prefers-reduced-motion: reduce)').matches?pane.querySelector('.duetText905').getBoundingClientRect().top:null;
 pane.dataset.speaker=c.at%2?'guest':'me';
 pane.dataset.at=c.at;
 pane.dataset.kind=c.kind;
 const title=c.kind==='invite'?'兼职邀请 · 乔店长':c.kind==='meet'?'偶遇 · '+c.cityName:c.kind==='talk'?c.story.title:citySite(p).type+' · '+c.cityName;
 pane.querySelector('.duetPlace905 span').innerHTML=icon('bubble',16)+esc(title);
 const box=pane.querySelector('.duetText905');
 box.innerHTML=cityDialogue(c);
 const f=cityForecast(p);
 if((c.kind==='menu'||box.querySelector('.ncAfter'))&&(cityView.blocked||f.warn)){
  const status=document.createElement('div');status.className='ncUrgent';status.textContent=cityView.blocked||f.message;
  box.prepend(status)
 }
 cityFinish16(pane,priorTop);
 lobbySync821()
}

;
;
// All taps and route geometry use coordinates of the original 1024 by 1536 map.
const cityMapUI=(()=>{
 const mark={
  temple:[232,286,'16,171 98,78 293,65 332,1 420,72 463,203 375,309 22,309'],
  hospital:[795,301,'580,79 1024,64 1024,290 813,344 576,303'],
  school:[322,673,'5,455 205,365 311,318 652,382 655,489 592,699 320,751 0,677'],
  burger:[839,683,'715,477 827,409 956,437 1024,510 1024,677 815,714 696,648'],
  cars:[219,993,'0,802 242,773 433,835 421,1018 174,1035 0,1015'],
  clothes:[787,994,'601,797 809,739 973,783 993,1010 739,1020 566,994'],
  mart:[203,1205,'0,1033 335,1027 371,1172 321,1228 0,1241'],
  bar:[819,1205,'664,1049 932,1004 1024,1021 1024,1237 745,1224 634,1164'],
  beach:[520,1375,'0,1303 226,1240 759,1227 1024,1269 1024,1536 0,1536']
 };
 const path={
  temple:'M12 2l10 5H2l10-5ZM4 10v8m5-8v8m6-8v8m5-8v8M2 21h20',
  hospital:'M2 4h20v16H2zM12 8v8m-4-4h8',school:'M1 9l11-6 11 6-11 6L1 9ZM5 12v5q7 6 14 0v-5m3-3v8',
  burger:'M2 11C2 1 22 1 22 11H2ZM2 15h20M3 18q0 3 4 3h10q4 0 4-3',
  cars:'M3 10l2-6h14l2 6v8H3zM3 10h18M5 18v2m14-2v2M6 14h2m8 0h2',
  clothes:'M8 3q4 6 8 0l7 4-3 5-3-2v11H7V10l-3 2-3-5z',
  mart:'M3 9h18l-2-6H5L3 9ZM3 9q2 5 6 0 3 5 6 0 4 5 6 0M5 12v9h14v-9M10 21v-6h4v6',
  bar:'M2 4h20L12 15 2 4Zm10 11v6m-5 0h10M6 8h12M16 6l3-5',
  beach:'M3 10q1-9 10-7t8 13L3 10Zm9 3-3 8M2 21h14',
  pin:'M12 22S4 14 4 10a8 8 0 1116 0c0 4-8 12-8 12ZM15 10a3 3 0 11-6 0 3 3 0 016 0Z',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',reset:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  back:'M10 5l-7 7 7 7M3 12h18',x:'M5 5l14 14M5 19L19 5',arrow:'M2 12h19m-6-6 6 6-6 6',
  time:'M22 12A10 10 0 112 12a10 10 0 0120 0M12 6v6l4 2',foot:'M16 3a1 1 0 110 2 1 1 0 010-2M6 11l3-3 4-1 3 5h4m-7-5-3 8 5 2 1 5m-7-6-5 5'
 };
 const ico=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path[k]+'"/></svg>';
 const e=v=>String(v??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
 let root,stage,layer,panel,header,model,controller,box,zoom=1,x=0,y=0,scale=1,gesture,hideTimer;
 const touches=new Map();
 const clamp=(a,l,h)=>Math.min(h,Math.max(l,a));
 const by=id=>model.places.find(o=>o.id===id);
 function position(){
  const {w,h,b}=box;scale=b*zoom;
  const W=1024*scale,H=1536*scale;
  x=clamp(x,Math.min(0,w-W-15),Math.max(15,(w-W)/2));
  if(W<w)x=(w-W)/2;
  const top=box.side?0:header.offsetTop+header.offsetHeight+3,bottom=box.side?h:panel.offsetTop-4;
  y=clamp(y,Math.min(bottom-H,top),Math.max(top,(h-H)/2));
  layer.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')';
  layer.style.setProperty('--unzoom',1/scale);
 }
 function fit(reset=false){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return;
  const side=w<root.clientWidth;
  const b=side?Math.min(w/896,h/1500):Math.min(w/890,(w/2-52)/327,Math.max(.26,(h-header.offsetHeight-67)/1405));
  const px=box?(box.w/2-x)/scale:512,py=box?(box.h/2-y)/scale:768;
  box={w,h,b,side};
  if(reset)zoom=1;
  x=w/2-(reset?512:px)*b*zoom;y=reset?side?(h-b*1536)/2:Math.min((h+header.offsetHeight-44-b*1536)/2,h-91-b*1354):h/2-py*b*zoom;
  position()
 }
 function zoomAt(v,cx=box.w/2,cy=box.h/2){
  const last=zoom;zoom=clamp(v,1,4);
  x=cx-(cx-x)*zoom/last;y=cy-(cy-y)*zoom/last;position()
 }
 function showPlace(id){
  if(!id||!mark[id]||!box)return;
  const [mx,my]=mark[id],bottom=box.side?box.h-25:panel.offsetTop-23,top=box.side?30:header.offsetTop+header.offsetHeight+35;
  const margin=Math.min(box.w/3,Math.max(55,(layer.querySelector('.ncSpot[data-place='+id+']')?.offsetWidth||90)/2+7));
  x+=clamp(x+mx*scale,margin,box.w-margin)-x-mx*scale;
  y+=clamp(y+my*scale,Math.min(top,bottom),bottom)-y-my*scale;
  position()
 }
 function down(ev){
  if(ev.button!==0)return;
  const id=ev.target.closest('[data-place]')?.dataset.place;
  touches.set(ev.pointerId,[ev.clientX,ev.clientY]);
  stage.setPointerCapture(ev.pointerId);
  gesture=touches.size===1?{x:ev.clientX,y:ev.clientY,id}:{drag:true}
 }
 function drag(ev){
  if(!touches.has(ev.pointerId))return;
  const old=touches.get(ev.pointerId),other=Array.from(touches.values()).find(a=>a!==old);
  const p=[ev.clientX,ev.clientY];touches.set(ev.pointerId,p);
  if(!gesture.drag&&Math.hypot(p[0]-gesture.x,p[1]-gesture.y)<6)return;
  gesture.drag=true;
  if(other){
   const dist=a=>Math.hypot(a[0]-other[0],a[1]-other[1]);
   zoomAt(zoom*dist(p)/Math.max(1,dist(old)),other[0],other[1])
  }else{x+=p[0]-old[0];y+=p[1]-old[1];position()}
 }
 function up(ev){
  if(!touches.delete(ev.pointerId)||ev.type!=='pointerup'||gesture.drag||touches.size)return;
  if(gesture.id||model.selected)citySelect(gesture.id||null)
 }
 function click(ev){
  const btn=ev.target.closest('button');if(!btn||btn.disabled)return;
  const k=btn.dataset.cmd;
  if(btn.dataset.place&&ev.detail===0)return citySelect(btn.dataset.place);
  if(k==='plus'||k==='minus')return zoomAt(zoom*(k==='plus'?1.35:1/1.35));
  if(k==='reset'){fit(true);showPlace(model.selected);return}
  if(k==='clear')citySelect(null);
  if(k==='exit')cityExit();
  if(k==='move')cityMove(model.selected);
  if(k==='focus'){citySelect(model.here);showPlace(model.here)}
  if(k==='yes'||k==='no')cityConfirm(k==='yes');
  if(btn.dataset.act)cityAct(btn.dataset.act);
  if(btn.dataset.hire)martHire21(btn.dataset.hire==='yes')
 }
 function mount(node){
  destroy();root=node;controller=new AbortController();
  root.innerHTML='<div class="ncGeo"><div class="ncField"><img decoding="async" draggable="false" alt="南川 · 城区地图"><svg class="ncAreas" aria-hidden="true" viewBox="0 0 1024 1536">'+Object.entries(mark).map(([id,p])=>'<polygon data-place="'+id+'" points="'+p[2]+'"/>').join('')+'</svg><div class="ncPins"></div></div></div><div class="ncHud"></div><div class="ncMapTools">'+['minus','reset','plus'].map((k,i)=>'<button data-cmd="'+k+'" aria-label="'+['缩小地图','复位地图','放大地图'][i]+'">'+ico(k)+'</button>').join('')+'</div><div class="ncPanel"></div><div class="ncModal"></div>';
  stage=root.querySelector('.ncGeo');layer=root.querySelector('.ncField');panel=root.querySelector('.ncPanel');header=root.querySelector('.ncHud');
  const listen=(obj,k,fn)=>obj.addEventListener(k,fn,{signal:controller.signal,passive:false});
  listen(stage,'pointerdown',down);listen(stage,'pointermove',drag);listen(stage,'pointerup',up);listen(stage,'pointercancel',up);
  listen(stage,'wheel',ev=>{ev.preventDefault();zoomAt(zoom*Math.exp(-ev.deltaY*.0018),ev.clientX,ev.clientY)});
  listen(root,'click',click);
  listen(window,'resize',()=>{fit();showPlace(model.selected)});
 }
 function render(){
  const node=document.getElementById('cityRoot');if(!node)return;
  if(root!==node||!layer?.isConnected)mount(node);
  const prev=model;model=cityModel();
  const lit=cityClock(s)>=1080,art=lit?'art/harbor-night-9846172153b2.webp':'art/harbor-fdd747857233.webp';
  const mapImage=layer.querySelector('img');
  if(mapImage.getAttribute('src')!==art)mapImage.setAttribute('src',art);
  root.classList.toggle('coastNight21',lit);
  const m=model,p=by(m.selected),at=by(m.here),home=m.here==='school',here=p&&p.id===m.here,cf=m.confirm;
  root.classList.toggle('hasPlace',!!p);root.classList.toggle('hasAsk',!!cf);
  header.innerHTML=`<button data-cmd="exit" aria-label="${home?'返回今日':'回校并退出'}">${ico('back')}</button><div class="ncClock"><strong>${e(m.clock)}</strong><small>${e(m.date)}</small></div><button class="ncHere" data-cmd="focus">${ico('pin')}<b>${e(at?.name)}</b></button><div class="ncFare"><strong>${e(m.cash)}</strong><small>${ico(m.mode==='步行'?'foot':'cars')}${e(m.mode)}${p&&!here&&!cityView.scene?' '+p.minutes+' 分钟':''}</small></div>`;
  cityMeters15();
  layer.querySelector('.ncPins').innerHTML=m.places.map(({id,name,open,hours})=>{
   const [l,t]=mark[id],cur=m.here===id;
   return `<button title="${e(name)} · ${hours}" class="ncSpot${!open?' rest21':''}${cur?' ncCurrent':''}" style="left:${l}px;top:${t}px" data-place="${id}" aria-pressed="${m.selected===id}" ${cur?'aria-current="location"':''}>${ico(cur?'pin':id)}${e(name)}</button>`
  }).join('');
  const story=m.message&&m.warn&&!cityView.scene?`<div class="ncThought warn"><img src="art/v6/id.webp" alt="${e(m.name)}"><span>${e(m.message)}</span></div>`:'';
  const controls=p?`<button class="ncGo" data-cmd="move" ${p.closed?'disabled':''}>${p.closed?'已打烊':p.wait?'前往并等候':(here?'进入':'前往')+e(p.name)} ${p.closed?'':ico('arrow')}</button>`:'';
  const nav=root.querySelector('.ncMapTools');
  panel.innerHTML=`${story}<div class="ncSheet">${p?`<div class="ncTitle">${ico(p.id)}<b>${e(p.name)}</b><small>${here?'当前所在':p.name.includes(p.type)?'':e(p.type)}</small><button aria-label="收起详情" data-cmd="clear">${ico('x')}</button></div>${venueCard21(p)}`:''}${p||!home?'<div class="ncActions">'+(!home&&p?.id!=='school'?'<button data-cmd="exit">'+ico('school')+'立即回校</button>':'')+controls+'</div>':''}</div>`;
  panel.querySelector('.ncSheet').appendChild(nav);
  const dialog=root.querySelector('.ncModal');
  dialog.innerHTML=cf?`<div role="alertdialog" aria-modal="true" aria-label="${e(cf.title)}"><b>${e(cf.title)}</b><p>${e(cf.text)}</p><div><button data-cmd="no">先等等</button><button class="ncGo" data-cmd="yes">${e(cf.label)}</button></div></div>`:'';
  for(const box of root.children)if(box!==dialog)box.inert=!!cf||!!cityView.scene&&box.id!=='cityScene';
  if(cf&&cf.label==='知道了')dialog.querySelector('[data-cmd=no]').remove();
  if(cf)dialog.querySelector('button').focus({preventScroll:true});
  if(!prev||!p&&prev.selected&&zoom===1)fit(true);else position();
  if(p&&(!prev||prev.selected!==m.selected||prev.here!==m.here||prev.clock!==m.clock))showPlace(p.id);
  clearTimeout(hideTimer);
  if(m.notice)hideTimer=setTimeout(()=>panel.querySelector('.ncNotice')?.remove(),3100)
 }
 function destroy(){
  controller?.abort();clearTimeout(hideTimer);touches.clear();zoom=1;box=model=root=layer=stage=header=panel=null
 }
 return {render,destroy}
})();
function cityRender(){cityMapUI.render();cityRenderVenue()}
function cityDestroy(){cityMapUI.destroy()}

;
let autoData=get('auto'),hasProgress=false,onTitle=true,s;
const oldRaw978=rawAuto978();
try{
 s=prepare978(autoData);
 if(s){ensureLife(s);hasProgress=true}
}catch{hasProgress=false}
if(!hasProgress)s=init(false);
unreadable978=!!oldRaw978&&!hasProgress;
backup978(unreadable978||autoData?.saveRev978!==1?oldRaw978:null);
backup80(hasProgress&&!get('saved80')?autoData:null);
if(hasProgress&&autoData.wardrobeVersion!==2&&!get('beforeWardrobe55'))put('beforeWardrobe55',autoData);
const chapterLabel=()=>chapter(s.date)<12?'第'+['一','二','三','四','五','六','七','八','九','十','十一','十二'][chapter(s.date)]+'章':'自由篇';
function menuPage(){
 return `<section class="landing" aria-label="游戏开始界面">
 <div aria-hidden="true" class="breeze">${Array.from({length:9},(_,i)=>`<i style="--n:${i};--x:${[55,63,72,87,95,84,54,71,46][i]}%;--y:${[21,56,7,39,16,77,87,65,33][i]}%"></i>`).join('')}</div>
 <div class="menuSide">
 <div class="gameTitle">
 <h1><img src="art/v6/title.webp" alt="南川日记" onerror="this.replaceWith(document.createTextNode(this.alt))"></h1>
 <div class="titleCaption"><i></i>校花的人生模拟器<i></i></div>
 </div>
 <div class="menuControls">
 ${hasProgress?`<button class="startAction" onclick="continueGame()">${icon('play',19)}<span>继续游戏<small>${esc(heroName(s))} · ${yd(s.date)} · ${chapterLabel()}</small></span></button>`:`<button class="startAction" onclick="starts()">${icon('play',20)}开始游戏</button>`}
 <div class="menuSub">${hasProgress?`<button class="menuBtn" onclick="starts()">${icon('plus',18)}新游戏</button>`:''}
 <button class="menuBtn" onclick="saves(true)">${icon('book',18)}读取存档</button></div>
 <div class="menuExtras"><button class="how" id="introReplay" onclick="playIntro(true)">${icon('film',17)}回看片头</button><button class="how" onclick="help()">${icon('help',16)}玩法说明</button></div></div></div>
 <small class="version">Ver. 9.1.0</small></section>`
}
function returnTitle(){if(preview75)return location.replace(location.pathname+'?v=9.1.0');closeModal();onTitle=true;draw();window.scrollTo(0,0)}
function continueGame(){if(!hasProgress)return starts();if(pre80&&preState80==='pending')fallback80();if(pre80&&preState80==='memory')return ask('升级前备份只能临时保留','浏览器存储空间不足或已关闭。点确认导出旧档后继续游戏，取消可返回首页。',()=>{exportSave(pre80,'_8.0升级前');gotoPage(0)});gotoPage(0);if(allowRegistration(s))toast('旧档可在「属性」补填姓名和生日')}
function gotoPage(i){
 if(i===3&&page!==3)wardFrom=onTitle?0:page;
 onTitle=false;
 // Calendar, work and journal shortcuts stay valid from Today and settlement cards.
 const app={2:'business',4:'journal',6:'calendar'}[i];
 if(app)return phOpen(app);
 if(i===7)phReset();
 if(i===8){widen821(s);adoptJobs813(s);weekFocus=s.date}
 page=i;cal=null;closeModal();draw();window.scrollTo(0,0)
}
const pages={
 0:['sun','今日',todayPage],8:['calendar','日程',weekBoard],1:['user','属性',statsPage,'个人属性'],
 3:['shirt','衣柜',wardrobePage,'衣柜'],5:['backpack','背包',bagPage,'背包'],
 7:['phone','手机',phonePage]
};
const navOrder=[0,1,5,7];
function navBtn(i){
 let [ico,label]=pages[i];
 return `<button ${page===i?'aria-current="page"':''} class="${page===i?'on ':''}nav${i}" onclick="gotoPage(${i})">${icon(ico,19)}${label}${i===7?phBadge():''}</button>`
}

// Leave gameplay in charge of the values. Only the previous reading lives in the view.
let lastHUD902;
function status902(night){
 const closet=page===3,today=page===0&&!night,planner=page===7&&phExpanded;
 const title=planner?phoneNames[phView]:night?'夜间':closet&&wardTab?'选购':pages[page][1];
 const back=closet?'wardBack()':planner?'phPrev()':page===7&&phView!=='home'?'phPrev()':'gotoPage(0)';
 const backName=closet?'返回上一层':planner?'返回手机':page===7&&phView!=='home'?'返回上一级':'返回今日';
 const snapshot=statusBefore(s);
 let prior=lastHUD902?.source===s&&lastHUD902.date===s.date?lastHUD902.readings:null;
 if(night&&s.flow?.i===6&&!prior)prior=(s.flow.log.late76||s.flow.log.night76)?.result9?.before;
 lastHUD902={source:s,date:s.date,readings:snapshot};
 const first=today?`<button class="lPerson" onclick="gotoPage(1)" aria-label="${esc(heroName(s))}，查看属性">${heroFace()}<b>${esc(heroName(s))}</b></button>`:
 `<div class="left902">
   <button class="round902 ${closet?'wcBack':''}" onclick="${night?'gotoPage(8)':back}" aria-label="${night?'日程':backName}">${icon(night?'calendar':'left',21)}</button>
   <button class="name902" onclick="openDate('${s.date}')" aria-label="${title} · ${md(s.date)}，查看今日日历"><b>${title}</b><small>${md(s.date)}</small></button>
 </div>`;
 const shopName=wardTab?'返回衣柜':'选购新衣';
 const end=closet?`<button class="round902 store902 wcShop" data-focus="shop" aria-label="${shopName}" title="${shopName}" onclick="wardSwitchSource()">${icon(wardTab?'hanger':'wcShop',21)}</button>`:
 `<button class="round902 lMore" aria-label="设置" title="设置" aria-haspopup="dialog" onclick="lobbyMenu821()">${icon('settings823',21)}</button>`;
 return `<div class="hud902" role="group" aria-label="${title} · 实时状态"><div class="bar902">${first}${ringPanel9(s,'home',prior)}${end}</div></div>`
}
function navBar(night=false){
 return status902(night)+`<div class="shell"><nav class="nav" aria-label="游戏导航">${navOrder.map(navBtn).join('')}</nav></div>`
}

function toast(t){clearTimeout(timer);$('toast').textContent=t;timer=setTimeout(()=>$('toast').textContent='',3000)}
function modal(title,html,wide=false){
 vnDispose();
 dlg.removeAttribute('aria-label');dlg.className='dialog'+(wide?' wide':'');
 dlg.innerHTML=`<div class="dhead row"><h2>${esc(title)}</h2><button class="square" aria-label="${vnSample?'退出试玩':'关闭'}" onclick="closeModal()">${icon('x')}</button></div><div class="dcontent">${html}</div>`;showPanel904();dlg.scrollTop=0
}
function closeModal(){if(clearing802)return;vnDispose();phoneRelease904();dlg.close()}
dlg.addEventListener('close',()=>{if(!dlg.open){phoneRelease904();dadPrompt825()}});
dlg.addEventListener('click',e=>{if(e.target===dlg){let r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}})
function ask(title,body,fn){modal(title,`<p>${esc(body)}</p><div class="actions"><button class="btn main" id="okBtn">确认</button><button class="btn" onclick="closeModal()">取消</button></div>`);$('okBtn').onclick=()=>{closeModal();fn()}}
const title=(k,t)=>`<h2 class="section">${icon(k,21)}${t}</h2>`;
const dkey=d=>+d.slice(5,7)+'.'+d.slice(8);
function profile(){return `<div class="panel prof summary902">
 <div class="line profileTop">${heroFace(heroName(s)+'的头像','avatar')}<div style="text-align:left"><h2>${heroName(s)}</h2><small>${s.annual?'自由生活':'南川大学 · 大一'}</small></div>
 <button class="incline812" onclick="goalDialog()" aria-label="生活倾向 · ${goalLabel(s.goal)}">${icon('compass',16)}${goalLabel(s.goal)}${icon('right',13)}</button></div>
 ${identityDetail()}
 <div class="resources res79"><button onclick="gotoPage(2)"><small>${icon('wallet',16)}余额</small><strong class="n">${yuan(s.cash)}</strong></button><button onclick="gotoPage(2)"><small>${icon('people',16)}粉丝</small><strong class="n">${fan(s.fans)}</strong></button><div><small>${icon('star',16)}人气</small><strong class="n">${precise(dressedStat(s,'fame'))}</strong></div></div>
 ${basics79()}
 </div>`}
function attrSummary(){
 const core=[
  ['knowledge','学识','影响理论课吸收与媒介素养'],
  ['looks','颜值','影响社交好感与形象相关事件'],
  ['sport','运动','影响运动消耗热量和体能活动表现'],
  ['lazy','懒惰','影响宅家倾向和拖延程度'],
  ['greed','贪食','影响进食欲望和加餐倾向'],
  ['appetite','食量','影响每餐实际摄入份量']
 ];
 return '<div class="stats attrCore">'+core.map(([k,name,desc])=>{
  const v=precise(s[k]??0);
  return `<div class="stat attrItem"><div class="row"><span>${name}</span><b class="n">${v}</b></div><small class="attrDesc">${desc}</small></div>`
 }).join('')+'</div>';
}
function bars(obj,max=100){
 return '<div class="stats">'+Object.entries(obj).map(([k,v],i)=>{
  const value=s[k];
  return `<div class="stat"><div class="row"><span>${v}</span><b class="n">${precise(value)}</b></div></div>`
 }).join('')+'</div>'
}

const specialNames={juneRehearsal:'出勤说明与直播联排',juneLive:'首场带货直播',juneTrack:'体育期末测试',juneNotebook:'六月第一张便利贴',namePhoto:'第一份摄影作业',firstTable:'寝室合照'};
function upcoming(){
 return [...fixed.filter(e=>e.date>=s.date&&(!e.when||e.when(s))&&!s.seen[e.id]),...calendarRange(s,s.date,shift(s.date,364)).filter(e=>!s.seen[e.id])].sort((a,b)=>a.date.localeCompare(b.date))
}
function dayCards(d){
 const main=fixed.filter(e=>e.date===d&&(!e.when||e.when(s)));
 return [...main,...calendarRange(s,d,d)].filter(e=>!s.seen[e.id]).sort((a,b)=>storyHour(a)-storyHour(b))
}
function due(d){return dayCards(d)[0]||null}
function agendaTitle(e){return e.num?(e.chat?'微信 · ':'')+e.title:specialNames[e.id]||e.title}
function renderCal(){
 let cur=(cal||s.date).slice(0,7),first=cur+'-01',off=(dow(first)+6)%7,end=+last(first).slice(8),list=upcoming();
 let squares=Array.from({length:end+off},(_,i)=>{
 let n=i+1-off;if(n<1)return '<span></span>';
 let d=cur+'-'+String(n).padStart(2,'0'),has=list.some(e=>e.date===d),past=d<s.date,is=d===s.date,planned=!!s.planned?.[d];
 return `<button aria-label="${yd(d)}" class="${!past&&periods821.some(i=>campusAt(s,d,i))?'hasLesson ':''}${planned?'reserved ':''}${is?'now':past?'old':has?'special':n===end?'pay':''}" onclick="openDate('${d}')">${n}${(has||planned||n===end)&&!past?'<i></i>':''}</button>`
 }).join('');
 return `<div class="row calhead"><button onclick="cal=null;draw()" title="返回本月"><h2>${cur.slice(0,4)} 年 ${+cur.slice(5)} 月</h2></button><div class="line"><button class="square" onclick="cal=shift('${first}',-1);draw()" aria-label="上个月">${icon('left',17)}</button><button class="square" onclick="cal=endMonth('${first}');draw()" aria-label="下个月">${icon('right',17)}</button></div></div>
 <div class="cal">${[...'一二三四五六日'].map(x=>'<b>'+x+'</b>').join('')}${squares}</div><div class="calkey"><span>剧情日</span><span>月结算</span><span>已预排</span><span>固定课表</span></div>`
}
function openDate(d){
 if(d<s.date){let log=s.logs.find(a=>a.date===d);return modal(yd(d),log?dayHTML(log):'<p>这一天没有可查看的记录。</p>')}
 if(d>shift(s.date,364)){toast('请选择一年内的日期');return}
 let cards=dayCards(d),set=s.planned?.[d];
 modal(yd(d)+' · '+week(d),`<div class="stack">${cards.map(e=>`<div class="msg"><b>${esc(agendaTitle(e))}</b><br>${clock[storyHour(e)]} · ${esc(e.where)}</div>`).join('')}${d===last(d)?'<b>当日结束时结算收支和长期属性，生成月报。</b>':''}
 ${periods821.map(i=>{const n=label821(i),e=campusAt(s,d,i);return e?`<div class="row"><span class="pill">${n} ${time821(i)}</span><b>${e.name}</b><small>${e.place}</small></div>`:''}).join('')}
 ${d===s.date?'<button class="btn main" onclick="goDay()">开始今天</button>':`<button class="btn main" onclick="fastDialog('${d}')">快进到这天结束</button><button class="btn" onclick="planFuture('${d}')">${set?'编辑已排日程':'预排这一天'}</button>${set?`<small>${summary821(d)}</small>`:''}`}</div>`)
}
function agendaRow(e){return `<button class="agenda" onclick="openDate('${e.date}')"><time class="n">${dkey(e.date)}</time><span><b>${agendaTitle(e)}</b><small>${e.id?clock[storyHour(e)]+' · ':''}${e.where}</small></span>${icon('right',16)}</button>`}
function allDates(){let scheduled=Object.keys(s.planned||{}).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>=s.date).map(d=>({date:d,title:'预排日程',where:summary821(d)}));
 modal('日程一览',`<small>按当前路线显示，后续选择会改变邀约。</small>${[...upcoming(),...scheduled,{date:last(s.date),title:'本月结算',where:'账本与生活小结'}].sort((a,b)=>a.date.localeCompare(b.date)).map(agendaRow).join('')}`)}
function calendarPage(){
 const month=(cal||s.date).slice(0,7),isThisMonth=month===s.date.slice(0,7);
 let schedule=Object.keys(s.planned||{}).filter(d=>d>=s.date&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d.startsWith(month)).map(d=>({date:d,title:'已预排',where:summary821(d)}));
 let events=upcoming().filter(e=>e.date.startsWith(month));
 let pay=last(month+'-01');
 if(pay>=s.date)events.push({date:pay,title:'月度结算',where:'账本与生活小结'});
 let list=[...schedule,...events].sort((a,b)=>a.date.localeCompare(b.date));
 return `<div class="duo calPage"><div class="stack">
 <div class="panel calendar">${renderCal()}<div class="divider"></div><div class="row"><small>选未来日期排日程，选过去日期看手帐。</small>${isThisMonth?'':'<button class="text" onclick="cal=null;draw()">回到本月</button>'}</div></div>
 <div class="panel stack">${timetableEntry()}${inclinationRow()}<button class="row" onclick="routineDialog()">${title('reload','日程模板')}<span class="line">${s.routine?'每日重复':'自由活动'} ${icon('edit',16)}</span></button></div></div>
 <section class="panel"><div class="row">${title('clock',+month.slice(5)+' 月安排')}<button class="text" onclick="allDates()">全部日程</button></div>
 ${list.map(agendaRow).join('')||'<p class="muted">这个月没有待办安排。</p>'}
 </section></div>`
}
function todayChoice(){let o=s.decisions.at(-1);if(o)modal('今日抉择',jrChoice(o,true))}
function lockedSlot(d,i){return lockedStory(s,d,i)}
// Ambient decoration is view-only. Keep one layer through redraws, outside the save and game RNG.
function syncScene17(active,night){
 const body=document.body;
 let field=$('sceneAir17');
 if(!active){field?.remove();return}
 if(!field){
  field=document.createElement('div');
  field.id='sceneAir17';
  field.setAttribute('aria-hidden','true');
  field.inert=true;
  // The first lanes favor the margins, leaving the face and phone glass clear.
  const lanes=[6,84,23,93,35,72,11,53,96,17,76,3,62,88,29,43,9,97,68,19,80,48,57,37,92,15,64,32,82,4,51,12];
  const piece=document.createDocumentFragment();
  const quiet=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  (quiet?[]:lanes).forEach((x,i)=>{
   const el=document.createElement('i'),depth=i*7%11;
   const span=10+(i*3%7)+(10-depth)*.53,offset=(.07+i*.618034)%1;
   const set=(k,v)=>el.style.setProperty('--'+k,v);
   set('lane',x+'%');set('wind',(i%2?-1:1)*(12+(i*13%24))+'px');
   set('size',(8+depth*.99)+'px');set('alpha',(.60+depth*.039).toFixed(2));
   set('span',span.toFixed(2)+'s');set('delay',(-span*offset).toFixed(2)+'s');
   set('swing',(3.7+(i*9%13)*.21).toFixed(2)+'s');
   set('spin',(4.4+(i*5%7)*.57).toFixed(2)+'s');
   el.appendChild(document.createElement('b'));piece.appendChild(el)
  });
  field.appendChild(piece);body.appendChild(field)
 }
 field.dataset.light=night?'night':'day';
}

// Ordinary calls still persist immediately. Only explicitly read-only views skip it.
function draw(options){
 const viewOnly=options?.viewOnly===true;
 showSkills79(s,!onTitle);
 const top=$('top'),root=$('root');
 document.body.classList.toggle('atTitle',onTitle);
 document.body.classList.toggle('inCloset',!onTitle&&page===3);
 document.body.classList.toggle('chassis902',!onTitle);
 document.body.classList.toggle('planner902',!onTitle&&page===7&&phExpanded);
 document.body.classList.toggle('campus812',!onTitle&&page!==0);

 document.body.classList.toggle('sheet812',!onTitle&&[1,5,8].includes(page));
 const inNight=!onTitle&&page===0&&liveNight76();
 const inPhone=!onTitle&&page===7&&!phExpanded;
 const scenePage=!onTitle&&(page===0||page===1||page===5||inPhone);
 const dusk=scenePage&&(liveNight76()||cityClock(s)>=20*60);
 const bedtime=dusk&&!inNight;
 syncScene17(scenePage,dusk);
 document.body.classList.toggle('bedtime905',bedtime);
 document.body.classList.toggle('inNight76',inNight);
 document.body.classList.toggle('inLobby821',!onTitle&&page===0&&!inNight);
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',inNight||bedtime?'#101733':'#f5f6fc');
 document.body.classList.toggle('inPhone',inPhone);
 top.hidden=onTitle;
 if(onTitle||page!==3)wardLeave();
 if(onTitle){lastHUD902=null;top.innerHTML='';root.innerHTML=menuPage();wardrobeMirror.sync();return}
 hasProgress=true;
 if(!viewOnly||inMemory)inMemory=!put('auto',s);
 if((cityLocation(s)!=='school'||cityResumeScene())&&!cityView)queueMicrotask(()=>{if(!onTitle&&(cityLocation(s)!=='school'||cityResumeScene())&&!cityView)cityOpen()});
 dadPrompt825();
 if(inNight){
  top.innerHTML=navBar(true);root.innerHTML=nightScreen76(s.date,true);
  wardrobeMirror.sync();return
 }
 top.innerHTML=navBar();
 const [,,view]=pages[page];
 let html='';
 try{ html = (page===7||page===8||page===3?view():page?`<div class="subpage">${view()}</div>`:view()); }
 catch(err){ console.error('draw view error',err); html = `<section class="panel"><h1>页面加载出错</h1><pre>${esc(err?.message??err)}</pre><button class="btn" onclick="gotoPage(0)">返回今日</button></section>`; }
 const portrait=page===0?root.querySelector('#todayFigure905'):null;
 root.innerHTML=(inMemory&&!inPhone?'<button class="msg full" onclick="lobbyMenu821()">浏览器存储不可用，请在设置中导出进度</button>':'')+html;
 if(portrait){
  const fresh=root.querySelector('#todayFigure905');
  if(fresh&&['ids','kg','name','bodyType','stance','view'].every(k=>fresh.dataset[k]===portrait.dataset[k])){
   portrait.dataset.paused=fresh.dataset.paused;
   fresh.replaceWith(portrait)
  }
 }
 if(page===3)wardFloatBind();
 if(inPhone&&phoneLayer904&&dlg.open)phoneWatch904();
 wardrobeMirror.sync()
}
function statsPage(){
 const f=s.flags,prev=s.reports.at(-1)?.body||(s.id==='june'?body({weight:round(startKg979(s)+18)}):null);
 let habits=Object.entries(s.habit).filter(([k,n])=>n>=2.5&&acts[k]).sort((a,b)=>b[1]-a[1]).slice(0,6);
 return `<div class="duo dossier902"><section class="stack">${profile()}
 <div class="panel trLong">
 <div class="row">${title('calendar','属性一览')}<span class="pill">${md(last(s.date))} 结算</span></div>
 ${attrSummary()}
 ${skillsPanel79()}
 <div class="trLongNote"><button class="text" onclick="forecastDetails79()">本月积累 ${icon('right',15)}</button>
 ${s.reports.at(-1)?.traits?`<button class="text" onclick="modal('上月月报',monthHTML(s.reports.at(-1)),true)">上月月报 ${icon('right',15)}</button>`:''}</div></div>
 ${trainingPanel()}</section>
 <section class="stack"><div class="panel">${title('user','身体记录')}<p class="muted">身高 ${height979(s)} cm · 游戏内模拟值</p>
 <button class="visitRow80" onclick="viewVisits80()"><span>${icon('heart',20)}</span><span><b>健康档案 · ${s.clinic80.reports.length} 份</b><small>下次体检　${yd(nextVisit80(s))}</small></span>${icon('right',17)}</button>
 <table class="data"><tr><th>测量项</th><th>上月末</th><th>今天</th></tr>${body(s).map((n,i)=>`<tr><td>${bodyLabels[i]}</td><td>${prev?prev[i]:'·'}</td><td>${n.toFixed(1)}</td></tr>`).join('')}</table>
 <br><details><summary>历次称重</summary>${[...s.history].reverse().map(([d,w])=>`<div class="row"><small>${esc(d)}</small><b>${w.toFixed(1)} kg</b></div>`).join('')}</details></div>
 <div class="panel stack">${title('book','新闻传播系 · 课程进度')}${timetableEntry()}<span>本月到课 ${s.month.attend} 次 · 失约与缺勤 ${s.month.missed} 次</span><div class="msg">${esc(academicStatus80(s))}</div></div>
 <div class="panel stack">${title('clock','生活习惯')}<div class="wrap">${habits.map(([k])=>'<span class="pill">'+acts[k][0]+'</span>').join('')||'习惯会随着日常行动慢慢养成。'}</div></div></section></div>`
}
function inclinationRow(){
 return `<button class="row incEntry" onclick="goalDialog()">${title('chart','生活倾向')}<span class="line">${goalLabel(s.goal)} ${icon('right',16)}</span></button>`
}
function goalDialog(){
 const p=s.inclination,order=inclinationOrder(p);
 const top=p.primary,others=p.active.filter(k=>k!==top);
 const recent=s.logs.slice(-14),counts={};
 for(const log of recent)for(const key of log.keys||[]){
  if(Object.hasOwn(acts,key)&&(log.practice813?.[key]?'study':acts[key][4])===(top==='neutral'?order[0]:top))counts[key]=(counts[key]||0)+1;
 }
 const examples=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]).slice(0,2);
 const trace=examples.length?'最近常做的事　'+examples.map(k=>acts[k][0]).join('、'):'';
 const voice=top==='love'&&!s.flags.met?'有点好奇，下回去美食社会遇见谁呢？':inclinationThought[top];
 modal('生活倾向',`<div class="stack incView">
 <div class="incLetter"><div class="row"><span class="line">${icon('star',16)} ${heroNick(s)}的心声</span><small>${md(s.date)}</small></div>
 <strong>${goalLabel(top)}</strong><div>「${voice}」</div>
 ${others.length?`<small>也在意　${others.map(k=>goals[k]).join(' · ')}</small>`:''}</div>
 ${trace?`<small class="incTrace">${esc(trace)}</small>`:''}
 <details class="incInfo"><summary>倾向怎么变化？</summary>
 <small>日常行动和剧情选择会慢慢改变生活倾向。你亲自安排的日程影响更大，周模板和托管的影响较小。多种倾向可以共存。做喜欢的事会让${heroNick(s)}心情更好，也会影响她的自主建议。</small></details>
 </div>`)
}
function ideaCard(){
 const idea=inclinationIdea(s);
 return idea?`<button class="dayStory incIdea" onclick="openIdea()"><span class="row"><span class="line">${icon('bubble',17)}<b>${heroNick(s)}想做的事</b></span>${icon('right',16)}</span><span class="dayText">${idea.line}</span></button>`:'';
}
function openIdea(){
 const a=inclinationIdea(s);
 if(!a)return;
 const [name,place,cost]=acts[a.id];
 modal(heroNick(s)+'想做的事',`<div class="stack"><div class="incLetter">「${a.line}」</div>
 <b>${boardLabel821(s.date,a.slot)} · ${name}</b><small>${place==='住处'?homeLabel(s):place} · ${a.id==='coffee9'?'¥12 起':cost?yuan(cost):'免费'}</small>
 <div>会替换${boardLabel821(s.date,a.slot)}的「${esc(acts[s.plan[a.slot].id][0])}」，其他安排不变。</div>
 <div class="actions"><button class="btn main" onclick="answerIdea(true)">加入今天</button><button class="btn" onclick="answerIdea(false)">按原计划</button></div></div>`)
}
function answerIdea(yes){
 const a=inclinationIdea(s);
 if(!a)return closeModal();
 s.ideaSkipped=s.date;
 if(!yes){closeModal();draw();return}
 if(a.who)meetToday(a.who,a.id,a.slot);
 else pickSlot(a.slot,a.id);
}
function story(d){
 let e=byId(s.pending,s);if(!e)return;
 if(e.main)return vnPlay(e,d);
 modal(e.title,`<small>${yd(s.date)}　·　${clock[storyHour(e)]}　·　${esc(e.where)}</small><div class="storytext">${esc(heroLine(s,e.body))}</div>
 <div class="stack">${visibleChoices(s,e).map(({c,i},j)=>{let no=c[2]?.cash<0&&s.cash< -c[2].cash;return `<button class="tile" ${no?'disabled':''} onclick="storyChoice(${i},'${d}')"><strong>${String.fromCharCode(65+j)}</strong>${esc(c[0])}${no?'（余额不足）':''}</button>`}).join('')}</div>`)
}
function storyChoice(i,d){
 if(!s.pending)return;
 if(isFull(s)&&byId(s.pending,s).choices[i]?.[2]?.full>0)return rejectFood827();
 const before=beforeAction79(s),e=byId(s.pending,s),text=resolve(s,i);draw();
 modal(e.title,`${storyPhoto908(e,i,e.choices[i][0])}<div class="storytext">${esc(text)}</div>${sceneChanges(changesSince(before,s))}<div class="actions"><button class="btn main" onclick="goDay()">${s.date===d?'按日程继续':'继续至 '+md(d)}</button><button class="btn" onclick="gotoPage(8)">调整日程</button></div>`)
}
function fastDialog(d=last(s.date)){
 if(pendingDuet906(s.flow?.log)){gotoPage(0);return toast('先聊完这一段再快进')}
 let end=s.date<'2027-09-01'?'2027-08-31':shift(s.date,364);
 modal('快进模拟',`<div class="stack"><div class="wrap">${[['七天',shift(s.date,6)],['月底',last(s.date)],['三十天',shift(s.date,29)],['暑假结束','2027-08-31']].filter(x=>x[1]<=end&&x[1]>=s.date).map(([v,k])=>`<button class="btn" onclick="$('toDate').value='${k}'">${v}</button>`).join('')}</div><small>模拟至以下日期结束</small>
 <input type="date" class="form" id="toDate" min="${s.date}" max="${end}" value="${d>end?end:d}">
 <div class="msg">生活倾向 · ${goalLabel(s.goal)}<br>${s.routine?'重复保存的日程模板':'未安排的时间保留为自由活动'}，逐日记录三餐、收支和关系。日历预排优先。快进时跳过夜间菜单，不会自行外出或熬夜。</div>
 <button class="tile on" onclick="doFast(false)"><b>剧情暂停</b><small>遇到选课、生日、体检、考试、主线或临时抉择时停下，决定之后继续。</small></button>
 <button class="tile" onclick="doFast(true)"><b>全托管</b><small>${heroNick(s)}会自己决定剧情和恋爱选择。${s.job813?.choice==='wait'?'求职默认暂缓，可在「手机 · 经营」中开启。':''}不会替你向爸爸要钱。新学期会自动选课，体检表和抉择会存入手帐。</small></button><small>快进前自动备份，可在「设置」的「存档管理」中恢复。</small></div>`)
}
function doFast(auto){
 let e=$('toDate');if(!e.reportValidity()||!e.value)return;
 if(!put('previous',s))return ask('未能备份','存储空间不足，仍要快进吗？',()=>runTo(e.value,auto,false,true));
 runTo(e.value,auto,false,true)
}
// Single-day settlement reads the completed log. finishDay has already
// advanced the calendar, applied sleep and reset today's intake.
function daily812(log){
 const a=log.after,e=log.energy81;
 const stats=ringPanel9(a,'report');
 const ready=e&&[e.intake,e.base,e.activity,e.tef,e.net].every(Number.isFinite);
 const card=ready?`<button class="calc812" type="button">
  <span class="cap812"><strong>当日热量收支</strong><small>千卡</small><span class="play812">${icon('reload',15)}</span></span>
  <span class="math812" aria-hidden="true">
   <span><small>摄入</small><b data-kcal="intake">${num(e.intake)}</b></span><i>−</i>
   <span><small>消耗</small><b data-kcal="spent">${num(e.base+e.activity+e.tef)}</b></span><i>＝</i>
   <span class="net812"><small>差额</small><b data-kcal="net">${signed81(e.net)}</b></span>
  </span>
 </button>`:'<p class="muted">当天没有热量记录</p>';
 modal(md(log.date)+' · 日结算',`<div class="daily812">
  ${dayTable812(log)}
  <section class="basics812"><h3>基础属性</h3>${stats}</section>
  ${card}
  <button class="btn main next812" onclick="gotoPage(0)">${md(s.date)} · 新的一天 ${icon('right',16)}</button>
 </div>`);
 if(ready)animateBudget812(dlg.querySelector('.calc812'),e)
}
function animateBudget812(button,e){
 if(!button)return;
 const fields=button.querySelectorAll('[data-kcal]'),control=button.querySelector('.play812');
 const spent=e.base+e.activity+e.tef,net=e.net;
 const label='当日热量收支，摄入 '+e.intake+' 千卡，消耗 '+spent+' 千卡，差额 '+signed81(net)+' 千卡';
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 let frame=0,observer=null,started=0;
 function tick(p){
  const ease=x=>1-Math.pow(1-clamp(x,0,1),3);
  const left=ease(p/.38),right=ease((p-.24)/.40),result=ease((p-.64)/.36);
  fields[0].textContent=num(e.intake*left);
  fields[1].textContent=num(spent*right);
  fields[2].textContent=p<.64?'···':signed81(Math.round(net*result)||0);
  button.dataset.step=p<.24?'in':p<.64?'out':p<1?'result':'done'
 }
 // A close from the preceding modal can arrive after this one opens.
 function onClose(){if(!dlg.open||!button.isConnected)clean()}
 function clean(){
  if(frame)cancelAnimationFrame(frame);
  frame=0;observer?.disconnect();observer=null;
  dlg.removeEventListener('close',onClose)
 }
 function finish(){
  clean();tick(1);
  button.setAttribute('aria-label',label+(reduced?'':'。点击重播'));
  control.innerHTML=reduced?'':icon('reload',15)
 }
 function draw(t){
  if(!dlg.open||!button.isConnected)return clean();
  if(!started)started=t;
  const progress=(t-started)/1600;
  if(progress>=1)return finish();
  tick(progress);frame=requestAnimationFrame(draw)
 }
 function start(){
  if(reduced)return finish();
  tick(0);started=0;
  button.setAttribute('aria-label',label+'。点击跳过计算动画');
  control.innerHTML=icon('fast',15);
  dlg.addEventListener('close',onClose);
  frame=requestAnimationFrame(draw)
 }
 if(reduced){button.disabled=true;return finish()}
 button.onclick=()=>frame||observer?finish():start();
 // Postpone the count if the formula is below the fold on a short screen.
 const r=button.getBoundingClientRect(),box=dlg.getBoundingClientRect();
 if(typeof IntersectionObserver!=='undefined'&&r.bottom>box.bottom+1){
  tick(0);button.setAttribute('aria-label',label+'。点击直接显示结果');
  observer=new IntersectionObserver(entries=>{
   if(!dlg.open||!button.isConnected)return clean();
   if(!observer||!entries.some(x=>x.isIntersecting&&x.intersectionRatio>=.65))return;
   observer.disconnect();observer=null;
   start()
  },{root:dlg,threshold:.65});
  dlg.addEventListener('close',onClose);observer.observe(button)
 }else start()
}
function summary(from){
 let log=s.logs.at(-1),d=log.date,r=s.reports.at(-1),w=s.weeks.at(-1),many=from!==d,win=d==='2027-08-31',monthly=r?.date===d;
 if(!many&&!monthly&&!win)return daily812(log);
 let recent=s.decisions.filter(x=>x.date>=from&&x.date<=d);
 modal(win?'大一学年结算':monthly?md(d)+' · 月度结算':(many?md(from)+' 至 ':'')+md(d)+' · '+(many?'模拟回顾':'日结算'),`<div class="stack">
 ${visitSummary80(from,d,true)}${win?annualHTML():''}${termNotice(from,d)}
 ${many&&s.growth.history.some(x=>x.date>=from)?`<details><summary>这段时间的成长</summary>${s.growth.history.filter(x=>x.date>=from).map(x=>`<p>${md(x.date)}　${esc(pastNote78(x.text))}</p>`).join('')}</details>`:''}
 ${phCount()?`<button class="text" onclick="closeModal();phOpen('inbox')">${icon('bubble',18)} 微信有 ${phCount()} 条未读消息</button>`:''}${monthly?(win?'<details><summary>八月结算</summary>'+monthHTML(r)+'</details>':monthHTML(r)):''}
 ${many?skillReview79(from,log):''}${many?jrPastMonths(from,d):''}
 ${many?`<div class="msg">本次模拟 ${1+(utc(d)-utc(from))/DAY} 天，完成 ${recent.length} 次抉择。${recent.length?'最近一次 · '+esc(recent.at(-1).pick):''}</div>`:''}
 ${w?.date===d?'<details><summary>本周结算</summary>'+weekHTML(w)+'</details>':''}
 ${monthly||many?'<details><summary>最后一天的记录</summary>'+dayHTML(log,true)+'</details>':dayHTML(log,true)}
 <div class="actions"><button class="btn main" onclick="gotoPage(0)">${win?'开启自由生活':md(s.date)+' · 新的一天'}</button><button class="btn" onclick="jrTab=${many?3:0};jrPage=0;gotoPage(4)">回看手帐</button></div></div>`)
}
function starts(){
 modal('选择开局',`<div class="stack">
 <button class="tile intro" onclick="admission(false)"><span class="pill">2026 年 9 月 1 日</span><h2>九月新生</h2><p>校门口，有人认出了你。六场相遇、九段微信聊天，和九月二十四日等着你答复的邀请。</p><small>父亲寄来的生活费 ${yuan(allowance80())}</small></button>
 <button class="tile intro" onclick="admission(true)"><span class="pill">2027 年 6 月 1 日</span><h2>六月续篇</h2><p>你和周予安刚搬进新家。期末前的教务预警，恰好撞上百万粉丝账号的首场直播彩排。</p><small>原剧情续档 · ¥60,628</small></button>
 ${hasProgress?'<small>开启新游戏前会先确认。手动存档保留。</small>':''}</div>`)
}
function newRun(j,identity={name:"夏知晴",birthday:"06-16"}){
 if(!cleanName(identity?.name)||!validBirthday(identity?.birthday))return admission(j);
 const begin=()=>{s=init(j,identity);if(!j)guideInit(s);jrTab=jrPage=0;gotoPage(0);if(guidePhase(s))goDay();else if(campusNeeds(s))scheduleCampus()};
 const start=()=>{if(j)return begin();chapterMusic802.prepare();playIntro(false,begin,identity)};
 if(!hasProgress)return warnOverwrite978(start);
 ask('确认开启新游戏？','当前自动档将移至「上次备份」，替换之前的备份。三个手动档都会保留。',()=>{
 if(!put('previous',s))return ask('仅本次运行有效','本机无法备份。未导出的进度将丢失，确定切换吗？',start);
 start()})
}
function saves(readOnly=false){
 if(preview75)return toast('试玩不读写正式存档');
 modal(readOnly?'读取存档':'我的存档',`<div class="stack">
 ${hasProgress?`<div class="msg"><div class="row"><div>${inMemory?'本局仅临时保存':'自动存档'}<br><small>${esc(heroName(s))} · ${yd(s.date)} · ${chapterLabel()}</small></div>${readOnly?'<button class="btn" onclick="continueGame()">继续</button>':''}</div></div>`:unreadable978?'<div class="msg">自动档无法读取。原始数据仍在，请先导出原档。</div>':'<small>还没有自动存档。可以导入已有进度。</small>'}
 ${[1,2,3,'previous'].map(k=>{const key=k==='previous'?k:'slot'+k,a=get(key);return `<div class="row"><div><b>${k==='previous'?'上次备份':'存档 '+k}</b><small style="display:block">${a?esc(heroName(a))+' · '+esc(yd(a.date))+' · '+yuan(a.cash):'空'}</small></div><div class="line">${readOnly||k==='previous'?'':`<button class="btn" onclick="saveSlot(${k})">保存</button>`}<button class="btn" ${a?'':'disabled'} onclick="loadSlot('${key}')">读取</button></div></div>`}).join('')}
 <div id="original978" hidden></div>
 <div id="backup905" hidden></div>
 <div id="pre80row" hidden></div>
 <div id="pre79row" hidden></div>
 <div id="pre78row" hidden></div>
 <div id="pre77row" hidden></div>
 ${get('beforeWardrobe55')?'<div class="row"><small>衣柜升级前备份</small><button class="btn" onclick="exportSave(get(\'beforeWardrobe55\'))">导出旧档</button></div>':''}
 <div class="divider"></div><div class="wrap">${hasProgress?'<button class="btn" onclick="exportSave()">导出 JSON</button>':''}<button class="btn" onclick="$('importer').click()">导入存档</button></div><small>进度保存在本机浏览器。换设备或切换到离线版时，请先导出，再导入。</small>
 ${readOnly&&onTitle?'<button class="btn" style="color:#ad3045" onclick="resetPrompt802()">清除本机存档</button>':readOnly?'':'<button class="btn light" onclick="returnTitle()">返回开始界面</button>'}</div>`);
 archiveRow978();backupRow905();preRow80();preRow79();preRow78();preRow77()
}

function saveSlot(i){const save=()=>{if(!put('slot'+i,s)){closeModal();return toast('存档空间不足，请导出存档')}saves()};if(get('slot'+i))ask('覆盖存档 '+i+'？','原先的手动进度会被替换。',save);else save()}
function loadSlot(key){restore(get(key))}
function restore(a){
 let checked=false;try{a=prepare978(a);checked=!!a;if(checked)ensureLife(a)}catch{checked=false}
 if(!checked){closeModal();return toast('无法读取这个存档')}
 const load=()=>{s=a;jrTab=jrPage=0;gotoPage(0);toast(inMemory?'暂时无法保存，请导出进度':allowRegistration(s)?'已载入，可在「属性」补填姓名和生日':'进度已载入')};
 if(unreadable978)return warnOverwrite978(load);
 ask('载入 '+yd(a.date)+' 的进度？','当前自动档将替换，手动档保留。',load)
}
function exportSave(data=s,tag='_衣柜升级前'){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='南川日记_'+data.date+(data===s?'':tag)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('importer').onchange=async e=>{
 let f=e.target.files[0];if(!f)return;e.target.value='';
 try{if(f.size>7000000)throw Error();let raw=await f.text();restore(SaveCodec.decode(raw,true))}catch{closeModal();toast('请选择可信的游戏 JSON 存档')}
};
function help(){modal('南川日记 · 玩法',`<div class="stack">
 <b>入学登记</b>选择开局后填写名字和生日。生日每年触发，遇上考试或其他故事会按顺序进行。旧档可在「属性」补填一次。
 <b>周日程</b>周一至周日都能排日程。上午 08:00、09:50 各一限，12:10 午休，下午 14:00、15:50 各一限。前四限每限 100 分钟，第五限为 19:00 至 20:00。点自由时段安排学习或休闲，找到工作后也能安排兼职。没有安排就按自由活动度过，稍作休息，不花钱、不计分线。起床、三餐和午休自动进行。餐费不够时先用背包里的泡面，没有泡面就改吃 6 元简餐，余额不足 6 元时可领免费校园助餐。
 <b>周末与假期</b>没有固定课程，五限都可自由安排。
 <b>外出</b>在首页点「外出」，选「校内」可去操场散步或到图书馆看报，选「校外」打开地图。点建筑查看路程。步行和跳舞按实际时长计入活动消耗，等候和乘车不计步行。到了地方先看看周围，遇上熟人可以聊几句，也可以直接办事。移动和在店内活动都会花时间。按时回校可继续原日程，错过的安排会跳过，未请假的课程记缺勤。车行买车后自动改为驾车。点地点可查看营业时间，提早抵达可等候开门。晴川便利店全天营业，零食放入背包。潮汐酒吧每天 18:00 开门，梅酒每晚限一杯，驾车来店时会加收 28 元代驾费。夜间选行动前也可以外出，最晚 23:00 返校。
 <b>夜间安排</b>20:00 回到住处，可以当面聊天、打电话、复习功课、吃点夜宵或睡前拉伸。当面聊天共五个来回。点对话框继续，两次回答会改变后续对话和好感。读完可以回看，手帐会记住你选过的台词。聊天只影响所选对象的好感，互动越频繁，收益越小。同晚第二次聊天要换个人和聊天方式。心情和压力会影响好感增幅。快进时由角色自动聊天。收下的故事可在手机手帐回看。打开手机和衣柜不消耗次数。23:00 可以关灯，压力低于 85 时还能再做一件事。熬夜会增加压力。
 <b>预排与解锁</b>「日程」可以提前安排空档，点自由活动撤销单次安排。空档可以做专业作业、去图书馆自习、回宿舍补觉、去咖啡店休闲或到操场跑圈。晴川便利店到访满 5 次且交流超过 60，接受店长邀请后，就能在周一至周五的「工作」中排班。其他兼职按春季招聘条件解锁。略过演出仍会停在未选的夜间时段。快进会按日程推进。
 <b>基础属性与长期属性</b>饱腹、心情和压力随行动变化，点圆环查看当前状态和规则。热量按日记录。智力、颜值、气质、运动、交流、自律、懒惰、贪食和食量在月末结算。代谢在月初更新。
 <b>专项能力与新闻</b>第一次练出新能力时，它会出现在属性页。继续练习可提高熟练度，上限为 10。达到 3、5、7、9 时依次升为熟练、专长、专业、顶尖。上课、做专业作业和图书馆自习都能提升「新闻」，为以后接约稿做准备。
 <b>状态与日程</b>每限消耗饱腹，太饿或太撑都会影响表现。心情在清晨刷新，压力会延续到第二天。补觉、咖啡店休闲和跑圈都能减压。日程结果有大成功、成功、普通、失败和大失败五种。状态很差时，原计划可能临时改变。
 <b>选课与专业作业</b>九月和三月重新选修。八门主修固定 16 学分，每学期至少再选两门选修。期末需取得 10 学分。学识越高，理论课技能提升越快。准时到课计 100%，迟到或早退计 65%，请假计 25%，缺席计 0%。折算出勤低于一半或成绩低于 60 分，该科不计学分。每周在空档完成 3 次专业作业，按最后一个上课日结算。不足三天的短周按实际天数计算，假期免交。每缺一次各门主修扣 1 分，学期最多扣 18 分。旧存档从接入时开始统计。点「日程」里的「我的课表」查看成绩单。
 <b>从哪里开始</b>开始游戏时可选「九月新生」或「六月续篇」。九月开局会播放漫画片头，也可在标题页点「回看片头」，不影响存档。点「今日」右上角的菜单打开设置，选择「回到标题」。点「继续游戏」接着上次的进度。
 <b>九月选主线</b>在「今日」点「主线怎么选？」查看四条主线。9 月 22 日晚上可预约一项体验，23 日参加就能保留对应邀请。24 日中午，在剧情里选择一份邀请进入主线。想亲自决定时，快进请选择「剧情暂停」。
 <b>日历与快进</b>在「手机」打开「日历」，点未来日期可预排日程，选择过去日期可翻看日记。快进可选择全托管，或每逢选择暂停。学年在 2027 年 8 月 31 日结算，之后可自由生活，沿用日常活动和偶遇。
 <b>校医院体检</b>新生 9 月 8 日中午建档，错过入学体检的旧档和六月续篇从下一天开始。以后每六个月复查，不占行动。打开手机手帐的「体检」或「属性」里的健康档案，查看每次的身体健康诊断表。
 <b>饮食与生活费</b>饱腹处在「舒适」时发挥最好。太饿或太撑会影响日程表现，也会降低心情、增加压力。完全吃饱后，再点食物会提示吃不下。食量、贪食和近期热量收支会影响每餐份量。点「属性」里的热量或代谢，查看当天饮食与上次结算。同一天连续高强度锻炼，后几次的消耗会减少。每天按摄入与消耗的差额更新体重趋势，基础代谢每月更新。每月 1 日，父亲会寄来 ${yuan(allowance80())} 生活费。余额用完时，可以在微信里向爸爸要 ${dadGift825} 元应急，每月一次。先不提钱也可以，之后在微信、钱包或经营账本里还能联系爸爸。手机钱包可查看预留餐费和待付账单。全托管会先估算租房预算，手动搬家请留意月租。
 <b>生活与经营</b>「属性」看身体、技能和习惯。手机底栏左侧是微信，在「发现」里打开朋友圈。点「设置」更换墙纸。主屏左上角的「今日」可以收起手机。点「今日」的日期能打开日历，点余额能查看经营账本。通讯录里可以看好感、恋爱状态和约见面。进入「衣柜」后，点右侧分类打开选衣菜单。在「我的」或「选购」里点衣物试穿，手机上可左右滑动。点左下角眼睛可隐藏菜单看全身，再点一次恢复。点「穿上」保存搭配并收起菜单。今日插画随时段和体型阶段变化，头像也会随体型更新。实际穿搭可在衣柜查看。标题、片头和开学照保留故事发生时的造型。穿搭加成随换装切换，在衣柜查看。「长期属性」只显示基础数值。点左下角体重数字可预览 38～150 kg 的体型变化，不会改变存档。衣柜显示每件衣物的尺码和松紧度。超码会自动换下，衣物仍保留，可点「选购」买合适的尺码。「背包」使用物品和补货。账号发布和模特交付按月结算，请到「手机」的「经营」查看工作量。新生在大一下学期开学时决定是否找工作，达到相应条件后才能接单。三餐有校园助餐兜底，房租等固定支出仍可能产生欠款。
 <b>生活倾向</b>点「今日」左上角的指南针或「属性」里的生活倾向，查看${heroNick(s)}的心声。倾向由长期行动和剧情选择形成。多种倾向可以共存，改变习惯后也会慢慢转变。读入旧存档时，会根据已有手帐估算。
 <b>日常习惯</b>经常做的事会逐渐成为习惯，做得少了也会慢慢淡去。在「属性」的「自主成长」里点已养成的习惯，可以查看她的想法和习惯带来的变化。
 <b>手机消息</b>点手机进入消息与宿舍群。回复采用剧情选项，每个会话每天一次，部分对话次日有下文。外卖、网购、发动态和邀约都只影响游戏内的角色和账本。
 <b>记录和备份</b>进度自动保存在当前浏览器。点「今日」右上角的菜单或打开游戏手机里的「设置」，进入「存档管理」即可手动存档、读档或导出进度。升级到 9.0.78 时会保留原自动档，可在「读取存档」里读取或导出升级前备份。手机里的手帐保留最近 400 天的日记、48 期月报。换设备前导出 JSON。所有故事与数值均为虚构。
 <button class="btn main" onclick="closeModal()">知道了</button></div>`)}
draw();


// This shared link is read-only and never starts a new save.
function viewIntroLink(){
 if(!onTitle||introActive||window.location?.hash!=='#intro')return;
 try{window.history?.replaceState(null,'',window.location.pathname+window.location.search)}catch{}
 playIntro(true)
}

// Local reset is opt-in. The URL and the load screen only open the prompt.
const saveKeys802=['auto','slot1','slot2','slot3','previous','beforeWardrobe55',
 'before978','recent978','beforeBalance77','beforeUpdate78','beforeUpdate79','beforeUpdate80','saved77','saved78','saved79','saved80'];
function resetPrompt802(){
 if(!onTitle||preview75||vnSample||introActive||clearing802)return;
 modal('清除本机存档？',`<div class="stack">
 <p>将永久删除当前浏览器中的《南川日记》自动档、三个手动档、上次备份和升级备份。其他设备和已导出的文件不受影响。</p>
 <small>请先关闭其他游戏页面，避免旧进度写回。清除后可从九月新生重新开始。</small>
 <div class="actions"><button class="btn" onclick="closeModal()">取消</button>
 <button class="btn" id="erase802" style="color:#fff;background:#b13448;border-color:#b13448">确认清除</button></div></div>`);
 $('erase802').onclick=clearSaves802
}
function clearArchives802(){
 if(!window.indexedDB)return;
 return new Promise((resolve,reject)=>{
  // Queue after the startup backup, touching only the game's own archive records.
  const open=window.indexedDB.open(storageKey+'rollback',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('archives');
  open.onerror=open.onblocked=()=>{open.onsuccess=()=>open.result.close();reject()};
  open.onsuccess=()=>{
   const db=open.result;
   try{
    const tx=db.transaction('archives','readwrite'),store=tx.objectStore('archives');
    for(const key of ['before77','before78','before79','before80','before905','before978','recent978'])store.delete(key);
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject()
   }catch(e){reject(e)}finally{db.close()}
  }
 })
}
async function clearSaves802(){
 if(!onTitle||preview75||vnSample||introActive||clearing802||!dlg.open)return;
 clearing802=true;
 const buttons=dlg.querySelectorAll('button');
 buttons.forEach(b=>b.disabled=true);
 $('erase802').textContent='清除中…';
 try{
  // Check access before removing either set of saves.
  const storage=window.localStorage;
  storage.getItem(storageKey+'auto');
  let partial=false;
  try{await clearArchives802()}catch{partial=true}
  for(const key of saveKeys802)storage.removeItem(storageKey+key);
  if(partial){
   // No return to a live session whose original saves were just removed.
   dlg.innerHTML='<div class="dcontent"><h2>已清除本机进度</h2><p>浏览器暂时无法清除回滚备份。请关闭其他游戏页面，允许本地存储后再试。</p><button class="btn main">重新载入</button></div>';
   dlg.querySelector('button').onclick=()=>window.location.reload();
   return
  }
  window.location.reload()
 }catch{
  clearing802=false;
  modal('清除未完成','<p>请允许此网站使用本地存储，关闭其他游戏页面后重新打开「读取存档」再试。</p>')
 }
}
function resetLink802(){
 if(window.location?.hash!=='#reset-saves')return;
 try{window.history.replaceState(null,'',window.location.pathname+window.location.search)}catch{}
 resetPrompt802()
}
dlg.addEventListener('cancel',e=>{if(clearing802)e.preventDefault()});
window.addEventListener('hashchange',resetLink802);
// A reset in another tab must not let an old session autosave over a fresh start.
window.addEventListener('storage',e=>{
 if(!vnSample&&!preview75&&!clearing802&&e.key===storageKey+'auto'&&e.newValue===null)window.location.reload()
});
resetLink802();
window.addEventListener('hashchange',viewIntroLink);
viewIntroLink();
if(vnSample){guideInit(s);vnSampleScene(0)}else if(previewCamera908)previewShot908();else if(preview76)demo76();else if(look979){
 s=init(false,{name:'夏知晴',birthday:'06-16',bodyType:look979});
 if(sampleId83())sampleWear83(sampleId83(),true);
 gotoPage(new URLSearchParams(location.search).get('wardrobe')==='1'?3:0)
}else if(preview75)demo75()


// The night duet keeps its own guest and speaking portrait.
function lobbySync821(){nightActors905.sync()}
const nightActors905=(()=>{
 let live;
 const motion=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
 function release(){
  if(!live)return;
  const {stage,player,r}=live;
  live=null;stage.remove();player.release();r.lobby821=false
 }
 let guest;
 function cue905(r,node){
  const scene=node.closest('.duet905');
  if(!scene)return;
  const log=s.flow?.log,rec=citySceneView()||log?.late76||log?.night76,at=+scene.dataset.at;
  r.night905=true;r.at=at;
  const view=rec.cityName?rec:bedside905(rec);
  r.talk=at<view.count&&r.actor===(at%2?rec.who:'me');
  r.text=r.talk?view.lines[at]:'';
  r.emotion=view.score>0?0:view.score===0?1:2
 }
 function guest905(paused,reduced){
  const host=document.getElementById('nightGuest905')?.firstElementChild;
  if(guest&&(guest.host!==host||guest.reduced!==reduced)){
   guest.player.release();guest=null
  }
  if(!host)return;
  const log=s.flow?.log,rec=citySceneView()||log?.late76||log?.night76,actor=rec.who;
  if(!guest){
   const r={night905:true,actor,reduced,log:paused};
   guest={host,r,reduced,player:portrait73.roomPlayer(r,host)}
  }
  const {r,player}=guest;
  r.log=paused;
  if(paused)return;
  cue905(r,host);
  const expression=actor==='zhou'?-1:!r.at?0:{ke:[1,0,5],ruo:[5,0,4],mian:[2,0,3]}[actor][r.emotion];
  player.play(actor,expression,()=>{if(expression>0)player.play(actor,0,()=>{})});
  player.wake()
 }
 function sync(){
  guest905(!!(dlg.open||document.hidden),!!motion?.matches);
  const night=document.getElementById('nightLead905');
  const host=night||document.getElementById('petiteHome979');
  if(!host)return release();
  const paused=!!(dlg.open||document.hidden);
  // draw() replaces the page root, even after minor edits. Reparent the running
  // canvas where possible to avoid another WebGL allocation and a repeated wave.
  if(live){
   if(live.stage.parentNode!==host)host.replaceChildren(live.stage);
   live.r.log=paused
  }
  if(paused)return;
  // The duet keeps its own expression and weight logic. The home camera
  // samples the upper half of the outfit worn in the natural pose.
  const worn=wornIds(s),look=night?0:naturalLook83(worn);
  const ids=worn,kg=night?s.weight:50,name=heroName(s);
  const custom=!night&&look!==39;
  const layers84=custom&&(look===7||!naturalSheets83[look]||look===19&&!ids.includes(4));
  const reduced=!!motion?.matches;
  const pose='soft';
  const key=JSON.stringify([ids,kg,name,reduced,!!night]);
  if(live?.key===key){if(night)cue905(live.r,night);live.player.play(pose);live.player.wake();return}
  release();
  const stage=document.createElement('div'),figure=document.createElement('div');
  Object.assign(stage.dataset,{ids:ids.join(','),kg,name});
  // Let the outer lobby clip wider sleeves at the screen edge, not at an
  // artificial seam half-way across the scenery on a wide screen.
  stage.style.cssText='position:relative;width:100%;height:100%;pointer-events:none';
  const style='display:block;position:absolute;left:50%;bottom:0;max-width:none;max-height:none;object-fit:contain;object-position:center bottom;pointer-events:none;';
  // 602 x 887 source, centered on a 1080 x 912 rig. Keep the transparent 239px
  // gutters and 25px foot plus 10px translucent hem outside the visible frame.
  const canvasStyle=style+'width:calc(179.402% * var(--actor-fit,1));height:102.819%;transform:translate(-50%,4.06%)';
  const r={lobby821:true,night905:true,natural83:custom,layers84,actor:'me',at:0,lines:[],text:'',talk:false,emotion:1,reduced,canvasStyle};
  // The still is also the fallback if a custom costume or the renderer fails.
  // No second painter or wardrobe stage is opened on failure.
  if(night)cue905(r,night);
  const still=new Image();
  still.alt='';still.style.cssText=style+'width:100%;height:100%;transform:translate(-50%,1.28%)';
  const base=r.natural83||ids.includes(39)?0:6;
  const path=i=>'art/cast73/'+(base+i)+'.webp';
  const sources=[...new Set([path(0),path(1),'art/v6/id.webp'])];
  const ordinaryStyle=still.style.cssText;
  if(r.natural83&&!layers84){
   // Show the matching crop even on a slow network or without WebGL.
   sources.unshift(naturalSheets83[look]);
   still.style.cssText=style+'width:207.04%;height:249.68%;top:.77%;bottom:auto;left:51.67%;transform:translateX(-50%);clip-path:inset(0 0 59% 0)'
  }

  still.onerror=()=>{
   if(!still.isConnected)return;
   still.style.cssText=ordinaryStyle;
   if(!sources.length){still.remove();return}
   if(sources.length===1)still.style.borderRadius='50% 50% 20% 20%';
   still.src=sources.shift()
  };
  if(night&&ids.includes(40)&&!ids.some(i=>cat(i)==='外套'))still.className='bloomWait';
  figure.append(still);stage.append(figure);host.replaceChildren(stage);
  if(layers84)still.style.visibility='hidden';
  still.src=sources.shift();
  const player=portrait73.activate(r,stage);
  live={r,stage,key,player};
  player.play(pose)
 }
 if(typeof MutationObserver==='function'){
  const observer=new MutationObserver(sync);
  observer.observe(document.getElementById('root'),{childList:true});
  observer.observe(dlg,{attributes:true,attributeFilter:['open']});
  document.addEventListener('visibilitychange',sync);
  if(motion?.addEventListener)motion.addEventListener('change',sync);
  else motion?.addListener?.(sync);
  sync()
 }
 return {sync}
})();

