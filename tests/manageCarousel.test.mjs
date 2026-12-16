import test from "node:test";
import assert from "node:assert/strict";
import { selectExistingCarouselItems, moveCarouselItem } from "../lib/manageCarousel.ts";
const a = {src:"a",type:"image"}, b = {src:"b",type:"video"}, c = {src:"c",type:"image"};
test("reorder and remove without introducing or mutating existing items", () => {
  assert.deepEqual(selectExistingCarouselItems([a,b,c], ["c","a"]), [c,a]);
  assert.deepEqual(selectExistingCarouselItems([a,b,c], ["b","c","a"]), [b,c,a]);
  assert.equal(selectExistingCarouselItems([a,b,c], ["a"]), null);
  assert.equal(selectExistingCarouselItems([a,b,c], ["a","a"]), null);
  assert.equal(selectExistingCarouselItems([a,b,c], ["a","external"]), null);
  assert.equal(selectExistingCarouselItems([a,b,c], null), null);
});
test("move handles do not mutate the original list", () => {
  const input = [a,b,c];
  assert.deepEqual(moveCarouselItem(input, 0, 2), [b,c,a]);
  assert.deepEqual(moveCarouselItem(input, 2, 0), [c,a,b]);
  assert.deepEqual(moveCarouselItem(input, -1, 0), input);
  assert.deepEqual(moveCarouselItem(input, 0, 3), input);
  assert.deepEqual(input, [a,b,c]);
});
