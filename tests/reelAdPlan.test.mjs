import {test} from "node:test";
import assert from "node:assert/strict";
import {createReelAdPlan, reelBreakDue} from "../app/components/ads/reelAdPlan.ts";
import {createFeedAdSchedule} from "../app/components/ads/feedAdSchedule.ts";

test("one video break per two creators, never counting replays or a trailing ad", () => {
  for(const count of [19,36]){
    const plan=createReelAdPlan();
    const schedule=createFeedAdSchedule(reelBreakDue);
    const after=[];
    const offer=(_,n)=>{
      const kind=plan.select(n,count,n<count);
      if(kind==="vertical")after.push(n);
      if(kind==="preroll")after.push(n-1);
      return kind!=="preroll";
    };
    for(let i=1;i<=count;i++){
      const key=String(i);
      const slot=schedule.reserve(key,offer);
      assert.equal(!!slot,count===19 && i>=3 && i%2===1);
      assert.equal(schedule.reserve(key,offer),slot);
      if(slot)schedule.complete(key);
      assert.equal(schedule.reserve(key,offer),null);
    }
    assert.deepEqual(after, Array.from({length:Math.floor((count-1)/2)},(_,i)=>2*i+2));
  }
});

test("pause requests cool down and a recent pause suppresses the next break", () => {
  let now = 0;
  const plan = createReelAdPlan(() => now);
  assert.equal(plan.tryPause(),true);
  assert.equal(plan.tryPause(),false);
  assert.equal(plan.select(2,21,true),"none");
  now = 30000;
  assert.equal(plan.select(8,21,true),"vertical");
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
