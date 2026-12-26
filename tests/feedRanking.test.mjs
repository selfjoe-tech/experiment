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
  assert.ok(first.size > 5);
});
test("avoids consecutive creators when alternatives exist", () => {
  const rows = [row(1, 1, 10, 100, "a"), row(2, 1, 50, 300, "a"), row(3, 1, 5, 20, "b")];
  const result = rankFeed(rows, 2, {}, seeded(2), now);
  assert.notEqual(result[0].owner_id, result[1].owner_id);
});
test("empty pool is safe", () => assert.deepEqual(rankFeed([], 7), []));

import { feedSlot } from "../lib/feedRanking.ts";
import { loadCandidatePools } from "../lib/feedCandidates.ts";

test("Reels sample the entire week and work with older-only inventories",()=>{
  const rows=Array.from({length:20},(_,i)=>row(i+1,i<10?5:0.5,i<10?5000:0,i<10?50000:0));
  const batch=rankFeed(rows,10,{},seeded(15),now);
  assert.ok(batch.some(r=>r.id<=10));
  assert.ok(batch.some(r=>r.id>10));
  assert.equal(rankFeed([row(50,90,0,0)],10,{},seeded(55),now).length,1);
});

test("shuffled 50/30/20 schedule works on short visits and changes across blocks",()=>{
  const patterns = new Set();
  for(let block=0;block<100;block++){
    const slots=Array.from({length:10},(_,i)=>feedSlot(block*10+i,0.42));
    patterns.add(slots.join());
    for(const half of [slots.slice(0,5),slots.slice(5)]) assert.equal(new Set(half).size,3);
    assert.deepEqual(["fresh","popular","archive"].map(s=>slots.filter(x=>s===x).length),[5,3,2]);
  }
  assert.ok(patterns.size>50);
});

test("popular slots favor engagement and interests over unrelated content",()=>{
  const offset=Array.from({length:10},(_,i)=>i).find(i=>feedSlot(i,0.3)==="popular");
  const plain=row(1,1,0,0), hit=row(2,25,400,2000), match={...row(3,1,0,0),tags:["art"]};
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
