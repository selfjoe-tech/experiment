import {test} from "node:test";
import assert from "node:assert/strict";
import {createReelAdPlan, REEL_INTERVAL} from "../app/components/ads/reelAdPlan.ts";
import {createFeedAdSchedule} from "../app/components/ads/feedAdSchedule.ts";

test("formats alternate every eight distinct videos, with at least 20 organic videos for vertical", () => {
  const plan = createReelAdPlan();
  assert.equal(REEL_INTERVAL,8);
  assert.equal(plan.select(7,20,true), "none");
  assert.equal(plan.select(8,19,true), "preroll");
  assert.equal(plan.select(8,20,true), "vertical");
  assert.equal(plan.select(16,20,true), "preroll");
  assert.equal(plan.select(24,24,false), "none");
  const schedule = createFeedAdSchedule(REEL_INTERVAL);
  const breaks = [];
  const offer = (_,n) => {
    const kind = plan.select(n,36,true);
    breaks.push([n,kind]);
    return kind !== "preroll";
  };
  for (let i = 1; i <= 36; i++) {
    const key = String(i);
    const slot = schedule.reserve(key,offer);
    assert.equal(!!slot, i===16 || i===32);
    assert.equal(schedule.reserve(key,offer),slot);
    if (slot) schedule.complete(key);
    assert.equal(schedule.reserve(key,offer),null);
  }
  assert.deepEqual(breaks,[[8,"vertical"],[16,"preroll"],[24,"vertical"],[32,"preroll"]]);
});

test("pause requests cool down and a recent pause suppresses the next break", () => {
  let now = 0;
  const plan = createReelAdPlan(() => now);
  assert.equal(plan.tryPause(),true);
  assert.equal(plan.tryPause(),false);
  assert.equal(plan.select(8,21,true),"none");
  now = 30000;
  assert.equal(plan.select(16,21,true),"preroll");
  now = 299999;
  assert.equal(plan.tryPause(),false);
  now++;
  assert.equal(plan.tryPause(),true);
  now += 299999;
  plan.shown();
  now++;
  assert.equal(plan.tryPause(),false);
  now += 300000;
  assert.equal(plan.tryPause(),true);
});
