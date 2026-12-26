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

test("Reels reserve most places for the last 48 hours and fill older inventories",()=>{
 const rows=Array.from({length:20},(_,i)=>row(i+1,i<10?5:0.5,i<10?5000:0,i<10?50000:0));
 for(let i=0;i<50;i++){
  const batch=rankFeed(rows,10,{},seeded(i),now);
  assert.ok(batch.filter(r=>r.id>10).length>=7);
 }
 assert.equal(rankFeed(rows.slice(0,8),10,{},seeded(55),now).length,8);
});
