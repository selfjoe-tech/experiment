import {test} from "node:test";
import assert from "node:assert/strict";
import {createReelAdPlan, reelBreakDue} from "../app/components/ads/reelAdPlan.ts";
import {createFeedAdSchedule} from "../app/components/ads/feedAdSchedule.ts";

test("formats alternate between five-video cards, with at least 20 organic videos for vertical", () => {
  const plan = createReelAdPlan();
  assert.equal(reelBreakDue(5),false);
  assert.equal(plan.select(7,20,true), "none");
  assert.equal(plan.select(3,19,true), "preroll");
  assert.equal(plan.select(3,20,true), "vertical");
  assert.equal(plan.select(8,20,true), "preroll");
  assert.equal(plan.select(13,24,false), "none");
  const schedule = createFeedAdSchedule(reelBreakDue);
  const breaks = [];
  const offer = (_,n) => {
    const kind = plan.select(n,36,true);
    breaks.push([n,kind]);
    return kind !== "preroll";
  };
  for (let i = 1; i <= 36; i++) {
    const key = String(i);
    const slot = schedule.reserve(key,offer);
    assert.equal(!!slot, i===8 || i===18 || i===28);
    assert.equal(schedule.reserve(key,offer),slot);
    if (slot) schedule.complete(key);
    assert.equal(schedule.reserve(key,offer),null);
  }
  assert.deepEqual(breaks,[[3,"vertical"],[8,"preroll"],[13,"vertical"],[18,"preroll"],[23,"vertical"],[28,"preroll"],[33,"vertical"]]);
});

test("pause requests cool down and a recent pause suppresses the next break", () => {
  let now = 0;
  const plan = createReelAdPlan(() => now);
  assert.equal(plan.tryPause(),true);
  assert.equal(plan.tryPause(),false);
  assert.equal(plan.select(3,21,true),"none");
  now = 30000;
  assert.equal(plan.select(8,21,true),"preroll");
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
