import { FRESH_DAYS, selectPosts, type FeedMix, type RankingRow } from "./feedRanking.ts";
export type Signal = { id:number; kind:"watch"|"like"|"bookmark"|"open"|"comment"|"unlike"|"unbookmark"|"search"; at:number; seconds?:number; ratio?:number; tag?:string };
export const HOME_CONFIG = { freshDays:FRESH_DAYS, maxAgeDays:30, halfLifeMinutes:45, historyHalfLifeDays:7, maxSignals:80, recentPool:72, affinityPool:24, discoveryPool:36, olderPool:30 };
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
export type HomeRotation = FeedMix;

export function rankHome<T extends RankingRow>(
  rows:T[], limit:number, a=buildAffinity([],[],[]), now=Date.now(),
  random=Math.random, rotation:HomeRotation={}
):T[] {
  return selectPosts(rows.filter(row=>row.storage_path),limit,rotation,random,now,(row,creator)=>{
    const tags=[...new Set((row.tags||[]).map(norm))];
    const signal=tags.reduce((sum,t)=>sum+Math.max(-2,Math.min(4,a.tags.get(t)||0)),0)
      /Math.sqrt(Math.max(1,tags.length));
    return {
      relevance:Math.min(3.6,Math.max(-2,signal+0.5*(a.creators.get(creator)||0))),
      watched:a.watched.get(Number(row.id))
    };
  },true);
}
