import test from "node:test";
import assert from "node:assert/strict";
import {relativePostTime,exactPostDate} from "../lib/postTime.ts";
const base=Date.UTC(2026,11,17),day=86400000;
const at=n=>new Date(base-n).toISOString();
test("compact relative publication dates",()=>{
 for(const [elapsed,expected] of [[0,"now"],[300000,"5m"],[10800000,"3h"],[day,"1d"],[7*day,"1w"],[14*day,"2w"],[30*day,"1mo"],[90*day,"3mo"],[364*day,"11mo"],[730*day,"2y"],[7300*day,"20y"]])assert.equal(relativePostTime(at(elapsed),base),expected);
 assert.equal(relativePostTime("invalid",base),"");assert.equal(relativePostTime(at(-day),base),"now");
 assert.equal(exactPostDate(at(0)),"17 December 2026");
});
