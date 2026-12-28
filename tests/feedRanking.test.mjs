import test from "node:test";
import assert from "node:assert/strict";
import { rankFeed } from "../lib/feedRanking.ts";

const now = Date.UTC(2026, 11, 13);
const row = (id, days, likes, views, owner = String(id)) => ({
  id, storage_path: "fixture", created_at: new Date(now - days * 86400000).toISOString(),
  like_count: likes, view_count: views, owner_id: owner,
});
function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
test("de-duplicates and excludes unavailable rows", () => {
  const rows = [row(1, 1, 5, 30), row(2, 2, 1, 10), row(1, 1, 5, 30), {...row(3, 1, 0, 0), storage_path: null}];
  const result = rankFeed(rows, 7, {}, seeded(1), now);
  assert.deepEqual(result.map(r => r.id).sort(), [1, 2]);
});
test("varies first post and includes new uploads in mixed batches", () => {
  const rows = Array.from({length: 20}, (_, i) => row(i+1, i < 5 ? 1 : 30, i < 5 ? 0 : i * 12, i < 5 ? 0 : i * 120));
  const first = new Set();
  for (let i = 1; i <= 100; i++) {
    const result = rankFeed(rows, 7, {}, seeded(i*100003), now, {mixSeed:i/101});
    assert.equal(result.length, 7);
    assert.equal(new Set(result.map(r => r.id)).size, 7);
    assert.ok(result.filter(r => r.id <= 5).length >= 2);
    first.add(result[0].id);
  }
  assert.deepEqual([...first].sort(), [1,2,3,4,5]);
});
test("avoids consecutive creators when alternatives exist", () => {
  const rows = [row(1, 1, 10, 100, "a"), row(2, 1, 50, 300, "a"), row(3, 1, 5, 20, "b")];
  const result = rankFeed(rows, 2, {}, seeded(2), now);
  assert.notEqual(result[0].owner_id, result[1].owner_id);
});
test("empty pool is safe", () => assert.deepEqual(rankFeed([], 7), []));

import { feedSlot } from "../lib/feedRanking.ts";
import { loadCandidatePools, newestUnseen } from "../lib/feedCandidates.ts";

test("Reels sample the entire week and work with older-only inventories",()=>{
  const rows=Array.from({length:20},(_,i)=>row(i+1,i<10?5:0.5,i<10?5000:0,i<10?50000:0));
  const batch=rankFeed(rows,10,{},seeded(15),now);
  assert.ok(batch.some(r=>r.id<=10));
  assert.ok(batch.some(r=>r.id>10));
  assert.equal(rankFeed([row(50,90,0,0)],10,{},seeded(55),now).length,1);
});

test("each block starts fresh and shuffles one older trending post into 20 slots",()=>{
  const positions = new Set();
  for(let block=0;block<100;block++){
    const slots=Array.from({length:20},(_,i)=>feedSlot(block*20+i,0.42));
    positions.add(slots.indexOf("popular"));
    assert.deepEqual(slots.slice(0,3),["fresh","fresh","fresh"]);
    assert.equal(slots.filter(s=>s==="fresh").length,19);
    assert.equal(slots.filter(s=>s==="popular").length,1);
  }
  assert.ok(positions.size>10);
});

test("popular slots favor engagement and interests among older uploads",()=>{
  const offset=Array.from({length:20},(_,i)=>i).find(i=>feedSlot(i,0.3)==="popular");
  const plain=row(1,25,0,0), hit=row(2,25,400,2000), match={...row(3,25,0,0),tags:["art"]};
  for(const preferred of [hit,match]){
    const rand=seeded(401);
    const picks=Array.from({length:300},()=>rankFeed([plain,preferred],1,{tags:["art"]},rand,now,{offset,mixSeed:0.3})[0]);
    assert.ok(picks.filter(x=>x===preferred).length>210);
  }
});

test("archive sample varies its indexed starting point, requests newest only once and fails open",async()=>{
  let reads=0;
  const newest={then(resolve){reads++;resolve({data:[{id:900},{id:1000}]});}};
  const archive=async id=>({data:[{id}]});
  const first=await loadCandidatePools([newest],archive,()=>0.1);
  assert.equal(reads,1);
  assert.equal(first[1].data[0].id,101);
  const next=await loadCandidatePools([newest],archive,()=>0.8);
  assert.equal(next[1].data[0].id,801);
  const fallback=await loadCandidatePools([newest],async()=>{throw Error("timeout");});
  assert.deepEqual(fallback,[first[0]]);
});

test("today's uploads beat week-old viral posts while leaving room for variety",()=>{
  const rand=seeded(18);
  const pool=[row(1,0.1,0,0),row(2,6,50000,1000000)];
  const today=Array.from({length:500},()=>rankFeed(pool,1,{},rand,now)[0]).filter(x=>x.id===1);
  assert.ok(today.length>440 && today.length<500);
});

test("repeated refreshes keep finding unseen uploads beyond the first candidate window",async()=>{
  const pool=Array.from({length:200},(_,i)=>row(200-i,1,0,0));
  const rand=seeded(123);
  const recentIds=[];
  let reads=0;
  const read=async(skip,size)=>{
    reads++;
    const seen=new Set(skip);
    return {data:pool.filter(item=>!seen.has(item.id)).slice(0,size)};
  };
  for(let i=0;i<60;i++){
    const candidates=await newestUnseen(recentIds,3,30,read);
    const batch=rankFeed(candidates.data,3,{},rand,now,{recentIds});
    assert.equal(batch.length,3);
    assert.ok(batch.every(item=>!recentIds.includes(item.id)));
    recentIds.unshift(...batch.map(item=>item.id));
  }
  assert.equal(reads,60);
  assert.equal(new Set(recentIds).size,180);
});

test("small inventories fill unseen first, keeping hard exclusions during fallback",async()=>{
  const recentIds=Array.from({length:40},(_,i)=>i+1);
  const pool=Array.from({length:42},(_,i)=>row(i+1,1,0,0));
  const read=async(skip,size)=>({data:pool.filter(r=>r.id!==42 && !skip.includes(r.id)).slice(0,size)});
  const candidates=await newestUnseen(recentIds,3,30,read);
  const result=rankFeed(candidates.data,3,{},seeded(1),now,{recentIds});
  assert.deepEqual(result.map(item=>item.id),[41,40,39]);
});

test("current feed IDs do not need a second exclusion in the newest query",async()=>{
  const calls=[];
  await newestUnseen([4,3,2,1],3,30,async(skip,size)=>{
    calls.push({skip,size});
    return {data:[{id:7},{id:6},{id:5}]};
  },[3,4]);
  assert.deepEqual(calls,[{skip:[2,1],size:30}]);
});
