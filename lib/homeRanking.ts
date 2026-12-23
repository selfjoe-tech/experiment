import type { RankingRow } from "./feedRanking";
export type Signal = { id:number; kind:"watch"|"like"|"bookmark"|"open"|"comment"|"unlike"|"unbookmark"|"search"; at:number; seconds?:number; ratio?:number; tag?:string };
export const HOME_CONFIG = { freshDays:7, firstDays:2, maxAgeDays:30, freshShare:0.8, halfLifeMinutes:45, historyHalfLifeDays:7, maxSignals:80, recentPool:72, affinityPool:24, discoveryPool:36, olderPool:30 };
const DAY=86400000;
const norm=(x:string)=>x.toLowerCase().trim().replace(/^#/,"").replace(/[_-]+/g," ");
function owner(r:RankingRow){const o=(Array.isArray(r.owner)?r.owner[0]:r.owner) as {id?:string}|null;return r.owner_id||o?.id||"";}
export function buildAffinity(rows:RankingRow[],history:Signal[],session:Signal[],now=Date.now()){
 const tags=new Map<string,number>(),creators=new Map<string,number>(),labels=new Map<string,string>(),watched=new Map<number,number>();
 const lookup=new Map(rows.map(r=>[Number(r.id),r]));
 const group=(s:Signal)=>s.kind==="search"?"search:"+norm(s.tag||""):s.id+":"+(s.kind==="unlike"?"like":s.kind==="unbookmark"?"bookmark":s.kind);
 const current=new Set(session.map(group));
 const add=(m:Map<string,number>,k:string,w:number)=>{if(k)m.set(k,(m.get(k)||0)+w);};
 for(const [events,half,scale] of [[history.filter(s=>!current.has(group(s))),HOME_CONFIG.historyHalfLifeDays*DAY,0.7],[session,HOME_CONFIG.halfLifeMinutes*60000,1.3]] as const){
  for(const e of events){if(!Number.isFinite(e.at))continue;
   const decay=Math.pow(0.5,Math.max(0,now-e.at)/half);
   if(e.kind==="search"){const label=e.tag||"",k=norm(label);if(k){labels.set(k,label);add(tags,k,2*decay*scale);}continue;}
   const row=lookup.get(e.id);if(!row)continue;
   const weight=(e.kind==="watch"?Math.min(3,(e.seconds||0)/12+Math.min(1,e.ratio||0)):({like:3,bookmark:4,open:1,comment:2,unlike:-2,unbookmark:-2}[e.kind]))*decay*scale;
   const values=[...new Set(row.tags||[])].slice(0,10);for(const label of values){const k=norm(label);labels.set(k,label);add(tags,k,weight/Math.sqrt(Math.max(1,values.length)));}
   add(creators,owner(row),weight*0.65);if(e.kind==="watch"&&(e.seconds||0)>=3)watched.set(e.id,decay);
  }
 }
 const top=(m:Map<string,number>,n:number)=>[...m].filter(([,v])=>v>0.12).sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k])=>k);
 return {tags,creators,watched,topTags:top(tags,12).map(k=>labels.get(k)||k),topCreators:top(creators,8)};
}
export type HomeRotation = {
 recentIds?: readonly number[];
 creatorCounts?: ReadonlyMap<string,number>;
 previousCreator?: string;
};
/**
 * Relevance is a preference, not a fixed ordering. Sample with meaningful
 * variation, favor unseen posts, and distribute slots across creators.
 * Existing audience selection remains entirely in the caller.
 */
export function rankHome<T extends RankingRow>(rows:T[],limit:number,a=buildAffinity([],[],[]),now=Date.now(),random=Math.random,rotation:HomeRotation={}):T[]{
 const recentIds=new Set(rotation.recentIds||[]);
 const pool=[...new Map(rows.filter(r=>r.storage_path).map(r=>[String(r.id),r])).values()].map(r=>{
  const d=Date.parse(r.created_at||""),age=Number.isFinite(d)?Math.max(0,(now-d)/DAY):365;
  const ts=[...new Set((r.tags||[]).map(norm))],rel=ts.reduce((s,t)=>s+Math.max(-2,Math.min(4,a.tags.get(t)||0)),0)/Math.sqrt(Math.max(1,ts.length));
  const creator=owner(r);
  const score=4*Math.exp(-age/3)+2*Math.exp(-age/0.6)+Math.min(3.6,Math.max(-2,rel+0.5*(a.creators.get(creator)||0)))+Math.min(0.65,Math.log1p(Math.max(0,r.like_count||0))/10)-2.5*(a.watched.get(Number(r.id))||0);
  return {r,age,creator,score,views:Math.max(0,Number(r.view_count)||0)};
 });
 const previousTopCreator=pool.find(p=>Number(p.r.id)===rotation.recentIds?.[0])?.creator;
 const size=Math.min(Math.max(0,Math.floor(limit)),pool.length),fresh=Math.ceil(size*HOME_CONFIG.freshShare),out:T[]=[],counts=new Map<string,number>();
 const type=(r:RankingRow)=> (r as RankingRow & {media_type?:string}).media_type||"";
 for(let i=0;i<size;i++){
  // A genuinely new batch is preferred over repeating the previous refresh,
  // but small inventories still work and are never treated as exhausted.
  const unseen=pool.filter(p=>!recentIds.has(Number(p.r.id)));
  const available=unseen.length?unseen:pool;
  const explore=Math.floor((i+1)*(size-fresh)/size)>Math.floor(i*(size-fresh)/size);
  const newest=available.filter(p=>p.age<=HOME_CONFIG.firstDays);
  const recent=available.filter(p=>p.age<=HOME_CONFIG.freshDays);
  const current=available.filter(p=>p.age<=HOME_CONFIG.maxAgeDays);
  // Fresh slots preserve relevance; discovery slots see the wider inventory.
  let eligible=explore?available:newest.length?newest:recent.length?recent:current.length?current:available;
  const photoSlot=i===Math.min(size-1,3)&&!out.some(r=>["image","carousel"].includes(type(r)))&&pool.some(p=>["image","carousel"].includes(type(p.r)));
  if(photoSlot){
   const photos=available.filter(p=>["image","carousel"].includes(type(p.r)));
   const repeatedPhotos=pool.filter(p=>["image","carousel"].includes(type(p.r)));
   const timely=eligible.filter(p=>["image","carousel"].includes(type(p.r)));
   if(timely.length)eligible=timely;
   else if(photos.length)eligible=photos;
   else if(repeatedPhotos.length)eligible=repeatedPhotos;
  }
  // First give creators who have not appeared in this batch a chance.
  // Widen to the current candidate pool if a fresh-only pool is dominated by
  // one creator; do not sacrifice the reserved image/carousel slot.
  if(!photoSlot){
   const freshCreators=eligible.filter(p=>!counts.has(p.creator));
   const newCreators=available.filter(p=>!counts.has(p.creator));
   if(freshCreators.length)eligible=freshCreators;
   else if(newCreators.length){
    const timely=newCreators.filter(p=>p.age<=HOME_CONFIG.freshDays);
    eligible=timely.length?timely:newCreators;
   }
  }else{
   const newCreators=eligible.filter(p=>!counts.has(p.creator));
   if(newCreators.length)eligible=newCreators;
  }
  const prev=out.length?owner(out[out.length-1]):rotation.previousCreator??previousTopCreator;
  const nonAdjacent=eligible.filter(p=>!prev||p.creator!==prev);
  if(nonAdjacent.length)eligible=nonAdjacent;
  else if(!photoSlot&&prev){
   const alternate=recent.filter(p=>p.creator!==prev);
   if(alternate.length)eligible=alternate;
  }
  const chosen=eligible.map(p=>{
   const history=Math.min(4,rotation.creatorCounts?.get(p.creator)||0);
   const repeat=counts.get(p.creator)||0;
   const relevance=explore?Math.min(2.4,p.score)+1.8*Math.exp(-p.age/7)+1.2/Math.sqrt(1+p.views):p.score;
   return {p,s:relevance+random()*(explore?4.5:2.8)-repeat*2.5-history*0.75};
  }).sort((x,y)=>y.s-x.s)[0].p;
  out.push(chosen.r);counts.set(chosen.creator,(counts.get(chosen.creator)||0)+1);
  pool.splice(pool.indexOf(chosen),1);
 }
 return out;
}
