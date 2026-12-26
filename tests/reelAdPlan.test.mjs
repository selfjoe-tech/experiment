import {test} from "node:test";
import assert from "node:assert/strict";
import {homeBreakDue, withFeedCards} from "../app/components/ads/displayPlan.ts";
import {createFeedAdSchedule} from "../app/components/ads/feedAdSchedule.ts";

test("Reels banners across pages leave every in-stream reservation intact", () => {
  const schedule = createFeedAdSchedule(homeBreakDue);
  const banners = [], prerolls = [];
  for (let offset = 0; offset < 36; offset += 3) {
    const page = [1,2,3].map(n => n + offset);
    for (const {item, showCard} of withFeedCards(page, () => true, offset)) {
      const key = String(item);
      if (schedule.reserve(key)) {
        prerolls.push(item);
        schedule.complete(key);
      }
      if (showCard) banners.push(item);
      assert.equal(schedule.reserve(key), null);
    }
  }
  assert.deepEqual(banners, [5,10,15,20,25,30,35]);
  assert.deepEqual(prerolls, Array.from({length:17}, (_,i) => 3 + 2*i));
});
