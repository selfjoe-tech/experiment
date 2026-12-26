import { FRESH_DAYS, mixPool, trendScore, trendingSlot, type FeedMix, type RankingRow } from "./feedRanking.ts";
export type Signal = { id:number; kind:"watch"|"like"|"bookmark"|"open"|"comment"|"unlike"|"unbookmark"|"search"; at:number; seconds?:number; ratio?:number; tag?:string };
export const HOME_CONFIG = { freshDays:FRESH_DAYS, firstDays:2, maxAgeDays:30, halfLifeMinutes:45, historyHalfLifeDays:7, maxSignals:80, recentPool:72, affinityPool:24, discoveryPool:36, olderPool:30 };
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
export type HomeRotation = FeedMix & {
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
  return {r,age,creator,score,trend:trendScore(r,age)};
 });
 const seed=rotation.mixSeed??random();
 const previousTopCreator=pool.find(p=>Number(p.r.id)===rotation.recentIds?.[0])?.creator;
 const size=Math.min(Math.max(0,Math.floor(limit)),pool.length),out:T[]=[],counts=new Map<string,number>();
 const type=(r:RankingRow)=> (r as RankingRow & {media_type?:string}).media_type||"";
 for(let i=0;i<size;i++){
  const {items:bucket,trending}=mixPool(pool,trendingSlot((rotation.offset??0)+i,seed));
  const unseen=bucket.filter(p=>!recentIds.has(Number(p.r.id)));
  const available=unseen.length?unseen:bucket;
  const newest=available.filter(p=>p.age<=HOME_CONFIG.firstDays);
  let eligible=newest.length?newest:available;
  const photoSlot=available.some(p=>["image","carousel"].includes(type(p.r)))&&i===Math.min(size-1,3)&&!out.some(r=>["image","carousel"].includes(type(r)));
  if(photoSlot){
   const photos=available.filter(p=>["image","carousel"].includes(type(p.r)));
   if(photos.length)eligible=photos;
  }
  const diverse=eligible.filter(p=>!counts.has(p.creator));
  if(diverse.length)eligible=diverse;
  else if(!photoSlot){
   const alternatives=available.filter(p=>!counts.has(p.creator));
   if(alternatives.length)eligible=alternatives;
  }
  const prev=out.length?owner(out[out.length-1]):rotation.previousCreator??previousTopCreator;
  const nonAdjacent=eligible.filter(p=>!prev||p.creator!==prev);
  if(nonAdjacent.length)eligible=nonAdjacent;
  else if(!photoSlot&&prev){
   const alternate=available.filter(p=>p.creator!==prev);
   if(alternate.length)eligible=alternate;
  }
  const chosen=eligible.map(p=>{
   const history=Math.min(4,rotation.creatorCounts?.get(p.creator)||0);
   const repeat=counts.get(p.creator)||0;
   const relevance=trending?Math.log1p(p.trend):p.score;
   return {p,s:relevance+random()*5-repeat*2.5-history*0.75};
  }).sort((x,y)=>y.s-x.s)[0].p;
  out.push(chosen.r);counts.set(chosen.creator,(counts.get(chosen.creator)||0)+1);
  pool.splice(pool.indexOf(chosen),1);
 }
 return out;
}
