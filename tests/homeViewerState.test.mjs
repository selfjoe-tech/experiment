import {test} from "node:test";
import assert from "node:assert/strict";
import {homeViewerState} from "../lib/homeViewerState.ts";

test("one viewer-scoped query per flag across seven posts, including repeated authors", async()=>{
  const calls=[];
  const records={media_likes:[{media_id:"1"}],media_bookmarks:[{media_id:3}],follows:[{followee_id:"b"}]};
  const db={from(table){return {select(){return this},eq(field,id){
    assert.equal(field,table==="follows"?"follower_id":"user_id");
    assert.equal(id,"viewer");return this;
  },in(field,values){calls.push([table,field,values]);return {data:records[table]}}}}};
  const flags=await homeViewerState(db,"viewer",[1,2,3,4,5,6,7],["a","b","a","viewer",null,"b","a"]);
  assert.equal(calls.length,3);
  assert.deepEqual(calls[2],["follows","followee_id",["a","b"]]);
  assert.deepEqual(flags(1,"a"),{likedByMe:true,bookmarkedByMe:false,followedByMe:false});
  assert.deepEqual(flags(3,"b"),{likedByMe:false,bookmarkedByMe:true,followedByMe:true});
  const guest=await homeViewerState(db,null,[1],["b"]);
  assert.deepEqual(guest(1,"b"),{likedByMe:false,bookmarkedByMe:false,followedByMe:false});
  assert.equal(calls.length,3);
});
