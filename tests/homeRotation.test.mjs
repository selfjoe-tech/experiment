import test from "node:test";
import assert from "node:assert/strict";
import {parseHomeRotation,mergeHomeRotation,HOME_ROTATION_LIMIT} from "../lib/homeRotation.ts";
test("rotation cookie accepts only positive safe integer IDs and is bounded",()=>{
 assert.deepEqual(parseHomeRotation("1.2.2.-3.NaN.0.4"),[1,2,4]);
 assert.equal(parseHomeRotation(Array.from({length:HOME_ROTATION_LIMIT+1},(_,i)=>i+1).join(".")).length,HOME_ROTATION_LIMIT);
 assert.deepEqual(parseHomeRotation(undefined),[]);
});
test("rotation merges newest IDs first and deduplicates",()=>assert.deepEqual(mergeHomeRotation([5,4],[4,3,2]),[5,4,3,2]));
