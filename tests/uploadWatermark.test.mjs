import test from "node:test";
import assert from "node:assert/strict";
import { watermarkIntervals } from "../lib/client/uploadWatermark.ts";

test("three five-second intervals around the beginning, midpoint and end", () => {
  assert.deepEqual(watermarkIntervals(60), [[0,5],[27.5,32.5],[55,60]]);
  assert.deepEqual(watermarkIntervals(600), [[0,5],[297.5,302.5],[595,600]]);
});
test("short videos merge overlapping intervals without duplicate overlays", () => {
  assert.deepEqual(watermarkIntervals(3), [[0,3]]);
  assert.deepEqual(watermarkIntervals(12), [[0,12]]);
  assert.deepEqual(watermarkIntervals(15), [[0,15]]);
});
test("invalid durations cannot be uploaded without a watermark", () => {
  for (const duration of [0,-1,NaN,Infinity]) assert.throws(() => watermarkIntervals(duration));
});
