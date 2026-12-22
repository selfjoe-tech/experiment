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
