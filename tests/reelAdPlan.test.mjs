import {test} from "node:test";
import assert from "node:assert/strict";
import {createReelAdPlan, REEL_INTERVAL} from "../app/components/ads/reelAdPlan.ts";
import {createFeedAdSchedule} from "../app/components/ads/feedAdSchedule.ts";

test("a break gets one format, with real organic neighbours and at least 20 creators for vertical", () => {
  const plan = createReelAdPlan();
  assert.equal(REEL_INTERVAL,8);
  assert.equal(plan.select(7,20,true), "none");
  assert.equal(plan.select(8,19,true), "preroll");
  assert.equal(plan.select(8,20,true), "vertical");
  assert.equal(plan.select(16,20,true), "vertical");
  assert.equal(plan.select(24,24,false), "none");
  const schedule = createFeedAdSchedule(REEL_INTERVAL);
  const breaks = [];
  const offer = (_,n) => { breaks.push(n); return plan.select(n,20,true) === "vertical"; };
  for (let i = 1; i <= 20; i++) {
    assert.equal(schedule.reserve(String(i),offer),null);
    assert.equal(schedule.reserve(String(i),offer),null);
  }
  assert.deepEqual(breaks,[8,16]);
});

test("pause requests cool down and a recent pause suppresses the next break", () => {
  let now = 0;
  const plan = createReelAdPlan(() => now);
  assert.equal(plan.tryPause(),true);
  assert.equal(plan.tryPause(),false);
  assert.equal(plan.select(8,21,true),"none");
  now = 30000;
  assert.equal(plan.select(16,21,true),"vertical");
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
