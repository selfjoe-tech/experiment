import {test} from "node:test";
import assert from "node:assert/strict";
import {createFeedAdSchedule} from "../app/components/ads/feedAdSchedule.ts";

test("each feed counts distinct videos independently, once per visit", () => {
  const home = createFeedAdSchedule();
  const reels = createFeedAdSchedule();
  for (let n = 1; n <= 12; n++) {
    const key = String(n);
    assert.equal(home.has(key), false);
    assert.equal(home.take(key), n % 3 === 0);
    assert.equal(home.has(key), true);
    assert.equal(home.take(key), false);
    if (n % 2 === 0) assert.equal(reels.take(key), n % 6 === 0);
  }
  assert.equal(createFeedAdSchedule().take("3"), false);
});

test("a new carousel video counts, a replay or an empty ad never causes a retry", () => {
  const feed = createFeedAdSchedule();
  const keys = ["1/0","2/1","2/1","2/2","2/2","2/1","3/0","4/0","5/0"];
  assert.deepEqual(keys.filter(feed.take), ["2/2","5/0"]);
});

test("only one visible slot runs at a time and leaving the queue cancels it", () => {
  const feed = createFeedAdSchedule();
  const events = [];
  const start = id => () => { events.push(id); return () => events.push(-id); };
  const first = feed.enqueue(start(1));
  const second = feed.enqueue(start(2));
  const third = feed.enqueue(start(3));
  second();
  assert.deepEqual(events, [1]);
  first();
  assert.deepEqual(events, [1,-1,3]);
  third();
  assert.deepEqual(events, [1,-1,3,-3]);
});

test("leaving an in-stream ad preserves its original slot until dismissal", () => {
  const feed = createFeedAdSchedule();
  const offers = [];
  const offer = (key, position) => { offers.push(position); return false; };
  assert.equal(feed.reserve("1", offer), null);
  assert.equal(feed.reserve("2", offer), null);
  const slot = feed.reserve("3", offer);
  slot.time = 2.3;
  assert.equal(feed.reserve("4", offer), null);
  assert.equal(feed.needsCheck("3"), true);
  assert.equal(feed.reserve("3", offer), slot);
  feed.complete("3");
  assert.equal(feed.needsCheck("3"), false);
  assert.equal(feed.reserve("3", offer), null);
  assert.equal(feed.reserve("5", offer), null);
  assert.ok(feed.reserve("6", offer));
  assert.deepEqual(offers, [3,6]);
});

import {withFeedCards, homeBreakDue} from "../app/components/ads/displayPlan.ts";
test("five-video cards ignore photos, preserve media indices and continue across batches", () => {
  const media = ["v","v","i","v","v","i","v","v","v","v","v","v"];
  const rows = withFeedCards(media, item => item === "v");
  assert.deepEqual(rows.filter(r => r.showCard).map(r => r.index), [6,11]);
  assert.deepEqual(withFeedCards(media.slice(4), x => x === "v", 3).map(r=>r.showCard), rows.slice(4).map(r=>r.showCard));
  const home = createFeedAdSchedule(homeBreakDue);
  assert.deepEqual(Array.from({length:11}, (_,i)=>i+1).filter(n => home.take(String(n))), [3,5,7,9,11]);
});

import {exploreCells} from "../app/components/ads/displayPlan.ts";
test("Home reserves only pre-rolls before videos 3, 5, 7 and so on",()=>{
  assert.equal(homeBreakDue(0),false);
  const after=Array.from({length:14},(_,i)=>i+1).filter(homeBreakDue);
  assert.deepEqual(after,[3,5,7,9,11,13]);
});
test("all Explore tabs place one card per five items, never shifting media indices",()=>{
  const items=Array.from({length:12},(_,i)=>({id:String(i)}));
  for(const tab of ["gifs","images","creators","niches"]){
    const cells=exploreCells(items,tab,new Set());
    assert.deepEqual(cells.flatMap((cell,i)=>cell.type==="card"?[i]:[]),[5,11]);
    const next=exploreCells(items,tab,new Set([cells[5].id]));
    assert.deepEqual(next.filter(cell=>cell.type==="card"),[cells[11]]);
    assert.deepEqual(next.filter(cell=>cell.type==="organic").map(cell=>items[cell.index]),items);
  }
});

test("fast swipes and no fill carry one unplayed break to a new video", () => {
  const feed = createFeedAdSchedule(homeBreakDue);
  const visit = n => feed.reserve(String(n), undefined, n);
  assert.equal(visit(1), null);
  assert.ok(visit(3)); // skipped 2
  feed.complete("3", false);
  assert.equal(visit(3), null);
  assert.ok(visit(4));
  feed.complete("4", true);
  assert.equal(visit(5), null);
  assert.ok(visit(6));
  feed.complete("6", true);
  assert.ok(visit(12)); // never queue several missed breaks
  feed.complete("12", true);
  assert.equal(visit(13), null);
  assert.ok(visit(14));
});
