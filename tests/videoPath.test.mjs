import test from "node:test";
import assert from "node:assert/strict";
import {videoPath,watchKey} from "../lib/videoPath.ts";
import {exploreCells} from "../app/components/ads/displayPlan.ts";
test("watch IDs combine plain caption and tags with a numeric suffix",()=>{
 const path=videoPath(10,{description:"Hello, there! https://example.org/test",hashtags:["Sky","Ocean"]});
 assert.equal(path,"/watch/hello-there-sky-ocean-10");
 assert.equal(videoPath(2,{description:null,tags:["Blue sky","sea"]}),"/watch/blue-sky-sea-2");
 assert.equal(videoPath(13,{description:"",tags:[]}),"/watch/video-13");
 assert.equal(videoPath(5,{public_video_id:"sample-5"}),"/watch/sample-5");
 for(const value of ["10","2025-10","sky-10",path.slice(7)])assert.equal(watchKey(value),10);
 for(const value of ["0","test-0","hello","012","a-1?x","-1","hi--10","123/7","9007199254740992"])assert.equal(watchKey(value),null);
});
test("recommendations keep media order and insert dismissible cards every five videos",()=>{
 const media=Array.from({length:12},(_,i)=>({id:String(i+1)}));
 const cells=exploreCells(media,"watch",new Set());
 assert.deepEqual(cells.filter(c=>c.type==="card").map(c=>c.id),["card-watch-5","card-watch-10"]);
 assert.deepEqual(cells.filter(c=>c.type==="organic").map(c=>c.media),media);
 assert.equal(exploreCells(media,"watch",new Set(["card-watch-5"])).length,13);
});
