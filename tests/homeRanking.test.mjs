import test from "node:test";
import assert from "node:assert/strict";
import { rankHome,buildAffinity } from "../lib/homeRanking.ts";
const now=Date.UTC(2026,11,15),row=(id,days,tag,likes=0)=>({id,storage_path:"fixture",created_at:new Date(now-days*86400000).toISOString(),owner_id:String(id),tags:[tag],like_count:likes});
test("recent uploads outrank older viral posts",()=>{const rows=[...Array.from({length:8},(_,i)=>row(i+1,1,"new")),row(99,90,"old",1000000)];assert.ok(rankHome(rows,7,undefined,now,()=>0.1).every(r=>r.id!==99));});
test("recent watch time and likes adapt interests",()=>{const rows=[row(1,1,"a"),row(2,1,"b"),row(3,1,"b")];const a=buildAffinity(rows,[{id:1,kind:"like",at:now-14*86400000}],[{id:2,kind:"watch",at:now,seconds:30,ratio:1}],now);assert.ok(a.tags.get("b")>a.tags.get("a"));assert.equal(rankHome(rows,1,a,now,()=>0)[0].id,3);});

test("selected niche search affects recommendations without retaining raw query text",()=>{const rows=[row(1,1,"a"),row(2,1,"b")];const a=buildAffinity(rows,[],[{id:0,kind:"search",tag:"b",at:now}],now);assert.equal(rankHome(rows,1,a,now,()=>0)[0].id,2);});
