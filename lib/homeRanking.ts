import type { RankingRow } from "./feedRanking";
export type Signal = { id:number; kind:"watch"|"like"|"bookmark"|"open"|"comment"|"unlike"|"unbookmark"|"search"; at:number; seconds?:number; ratio?:number; tag?:string };
export const HOME_CONFIG = { freshDays:7, firstDays:2, maxAgeDays:30, freshShare:0.65, halfLifeMinutes:45, historyHalfLifeDays:7, maxSignals:80, recentPool:49, affinityPool:21 };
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
export function rankHome<T extends RankingRow>(rows:T[],limit:number,a=buildAffinity([],[],[]),now=Date.now(),random=Math.random):T[]{
 const pool=[...new Map(rows.filter(r=>r.storage_path).map(r=>[String(r.id),r])).values()].map(r=>{
  const d=Date.parse(r.created_at||""),age=Number.isFinite(d)?Math.max(0,(now-d)/DAY):365;
  const ts=[...new Set((r.tags||[]).map(norm))],rel=ts.reduce((s,t)=>s+Math.max(-2,Math.min(4,a.tags.get(t)||0)),0)/Math.sqrt(Math.max(1,ts.length));
  const score=5*Math.exp(-age/5)+Math.min(6,Math.max(-3,rel+0.7*(a.creators.get(owner(r))||0)))+Math.min(0.9,Math.log1p(Math.max(0,r.like_count||0))/8)-3*(a.watched.get(Number(r.id))||0);
  return {r,age,score};
 });
 const size=Math.min(limit,pool.length),fresh=Math.ceil(size*HOME_CONFIG.freshShare),out:T[]=[],counts=new Map<string,number>();
 for(let i=0;i<size;i++){
  const within=(days:number)=>pool.filter(p=>p.age<=days);
  let eligible=i===0&&within(HOME_CONFIG.firstDays).length?within(HOME_CONFIG.firstDays):i<fresh&&within(HOME_CONFIG.freshDays).length?within(HOME_CONFIG.freshDays):within(HOME_CONFIG.maxAgeDays).length?within(HOME_CONFIG.maxAgeDays):pool;
  // Reserve one discovery slot for an eligible photo, when the batch has room.
  if(i===Math.min(size-1,3)&&!out.some(r=>["image","carousel"].includes((r as RankingRow & {media_type?:string}).media_type||""))){
   const photos=pool.filter(p=>["image","carousel"].includes((p.r as RankingRow & {media_type?:string}).media_type||""));
   if(photos.length)eligible=photos;
  }
  const prev=out.length?owner(out[out.length-1]):"";const diverse=eligible.filter(p=>!prev||owner(p.r)!==prev);if(diverse.length)eligible=diverse;
  const explore=i===fresh;const p=eligible.map(p=>({p,s:(explore?Math.min(4,p.score):p.score)+random()*(explore?4:0.6)-(counts.get(owner(p.r))||0)*1.4})).sort((x,y)=>y.s-x.s)[0].p;
  out.push(p.r);counts.set(owner(p.r),(counts.get(owner(p.r))||0)+1);pool.splice(pool.indexOf(p),1);
 }
 return out;
}
