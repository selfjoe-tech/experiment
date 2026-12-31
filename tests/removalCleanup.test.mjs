import test from "node:test";
import assert from "node:assert/strict";
import {cleanupPaths} from "../lib/removalCleanup.ts";

const base="https://media.goongram.com/";
const key=url=>url.startsWith(base)?url.slice(base.length):null;

test("carousel cover is deleted once and retry keeps only failed files",async()=>{
  const deleted=[];
  const cover=base+"images/owner/cover.jpg",slide=base+"videos/owner/slide.mp4";
  const paths=[cover,cover,slide,base+"thumbnails/owner/1-thumb.jpg"];
  const failed=await cleanupPaths(paths,"owner",key,async name=>{
    if(name.includes("slide"))throw Error("offline");
    deleted.push(name);
  },async()=>assert.fail());
  assert.deepEqual(deleted,["images/owner/cover.jpg","thumbnails/owner/1-thumb.jpg"]);
  assert.deepEqual(failed,[slide]);
  assert.deepEqual(await cleanupPaths(failed,"owner",key,async name=>deleted.push(name),async()=>assert.fail()),[]);
  assert.equal(deleted.length,3);
});
test("refuses another account's files, unknown URLs and path traversal",async()=>{
  const unsafe=[base+"videos/other/file","images/owner/../other/file","avatars/owner/photo","https://other.invalid/images/owner/test"];
  const deleted=[];
  const remove=async name=>deleted.push(name);
  assert.deepEqual(await cleanupPaths([...unsafe,"images/owner/old.jpg"],"owner",key,remove,remove),unsafe);
  assert.deepEqual(deleted,["images/owner/old.jpg"]);
});
