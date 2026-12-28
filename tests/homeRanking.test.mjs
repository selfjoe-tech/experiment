import test from "node:test";
import assert from "node:assert/strict";
import { rankHome,buildAffinity } from "../lib/homeRanking.ts";
const now=Date.UTC(2026,11,15),row=(id,days,tag,likes=0)=>({id,storage_path:"fixture",created_at:new Date(now-days*86400000).toISOString(),owner_id:String(id),tags:[tag],like_count:likes});
test("recent watch time and likes adapt interests",()=>{const rows=[row(1,1,"a"),row(2,1,"b"),row(3,1,"b")];const a=buildAffinity(rows,[{id:1,kind:"like",at:now-14*86400000}],[{id:2,kind:"watch",at:now,seconds:30,ratio:1}],now);assert.ok(a.tags.get("b")>a.tags.get("a"));assert.equal(rankHome(rows,1,a,now,()=>0)[0].id,3);});

test("selected niche search affects recommendations without retaining raw query text",()=>{const rows=[row(1,1,"a"),row(2,1,"b")];const a=buildAffinity(rows,[],[{id:0,kind:"search",tag:"b",at:now}],now);assert.equal(rankHome(rows,1,a,now,()=>0)[0].id,2);});

test("refresh rotation favors posts outside prior batches",()=>{
 const rows=Array.from({length:24},(_,i)=>row(i+1,1,"same"));
 const first=rankHome(rows,7,undefined,now,()=>0.3);
 const second=rankHome(rows,7,undefined,now,()=>0.3,{recentIds:first.map(r=>r.id)});
 assert.equal(second.length,7);assert.ok(second.every(r=>!first.some(f=>f.id===r.id)));
});
test("dominant uploader does not crowd out available creators",()=>{
 const rows=[...Array.from({length:24},(_,i)=>({...row(i+1,0.1,"same",1000),owner_id:"dominant"})),...Array.from({length:6},(_,i)=>({...row(i+40,5,"other"),owner_id:"creator-"+i}))];
 const result=rankHome(rows,7,undefined,now,()=>0.2);
 assert.equal(new Set(result.map(r=>r.owner_id)).size,7);
});
test("different randomness rotates equal-quality candidates",()=>{
 const rows=Array.from({length:18},(_,i)=>row(i+1,1,"same"));
 const generator=seed=>()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
 const a=rankHome(rows,7,undefined,now,generator(41)).map(r=>r.id);
 const b=rankHome(rows,7,undefined,now,generator(91)).map(r=>r.id);
 assert.notDeepEqual(a,b);assert.equal(new Set(a).size,7);assert.equal(new Set(b).size,7);
});
test("small inventories remain usable after refresh and media mix stays intact",()=>{
 const rows=[row(1,1,"same"),row(2,1,"same"),{...row(3,20,"same"),media_type:"image"}];
 const result=rankHome(rows,7,undefined,now,()=>0.5,{recentIds:[1,2,3]});
 assert.equal(result.length,3);assert.ok(result.some(r=>r.media_type==="image"));
});
test("cross-batch creator penalties discourage adjacent repeats",()=>{
 const rows=[{...row(1,1,"a"),owner_id:"previous"},{...row(2,1,"a"),owner_id:"new"}];
 assert.equal(rankHome(rows,1,undefined,now,()=>0,{previousCreator:"previous",creatorCounts:new Map([["previous",3]])})[0].id,2);
});

test("refresh changes the leading creator even with more posts by the same account",()=>{
 const rows=[{...row(1,1,"a"),owner_id:"first"},{...row(2,0.01,"a"),owner_id:"first"},{...row(3,1,"a"),owner_id:"second"}];
 assert.equal(rankHome(rows,2,undefined,now,()=>0,{recentIds:[1]})[0].owner_id,"second");
});

import { feedSlot,rankFeed } from "../lib/feedRanking.ts";
const fresh = Array.from({length:125},(_,i)=>row(i+1,0.5,"fresh"));
const hits = Array.from({length:125},(_,i)=>row(201+i,15,"hit",1000));
const archive = Array.from({length:125},(_,i)=>row(401+i,90,"archive",0));
for(const [name,pageSize,rank] of [
 ["Home",7,(pool,size,mix)=>rankHome(pool,size,undefined,now,()=>0.5,mix)],
 ["Reels",3,(pool,size,mix)=>rankFeed(pool,size,{},()=>0.5,now,mix)],
 ["Watch",6,(pool,size,mix)=>rankHome(pool,size,undefined,now,()=>0.5,mix)],
]){
 test(name+" carries the mix through pagination without duplicates",()=>{
  for(const mixSeed of [0.02,0.42,0.99]){
   const seen=new Set();
   while(seen.size<100){
    const pool=[...archive,...fresh,...hits].filter(r=>!seen.has(r.id));
    const batch=rank(pool,pageSize,{offset:seen.size,mixSeed});
    assert.equal(batch.length,pageSize);
    for(const item of batch){
      assert.equal(item.tags[0],({popular:"hit",fresh:"fresh"})[feedSlot(seen.size,mixSeed)]);
      assert.ok(!seen.has(item.id));
      seen.add(item.id);
    }
   }
  }
 });
 test(name+" prefers unseen older posts over recent repeats and recycles only as needed",()=>{
   const rows=rank([...fresh.slice(0,6),...archive.slice(0,3)],7,{mixSeed:0,recentIds:[1,2,3,4,5,6]});
   assert.equal(new Set(rows.map(r=>r.id)).size,7);
   assert.ok(rows.slice(0,3).every(r=>r.id>=401));
   assert.deepEqual(rows.slice(3).map(r=>r.id),[6,5,4,3]);
   assert.equal(rank(fresh,20,{mixSeed:0}).length,20);
 });
}
test("Home retains recent photos alongside fresh videos",()=>{
 const photo={...fresh[0],id:900,media_type:"image"};
 assert.ok(rankHome([...fresh,photo],7,undefined,now,()=>0.5).slice(0,4).includes(photo));
});

test("older images and competing creators cannot displace unseen fresh uploads",()=>{
 const recent=fresh.slice(0,20).map(r=>({...r,owner_id:"same"}));
 const old={...archive[0],media_type:"image"};
 const result=rankHome([...recent,old],20,undefined,now,()=>0.5,{mixSeed:0.7});
 assert.equal(result.indexOf(old),Array.from({length:20},(_,i)=>i).find(i=>feedSlot(i,0.7)==="popular"));
});
