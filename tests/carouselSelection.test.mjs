import test from "node:test";
import assert from "node:assert/strict";
import {moveSelection,appendSelection} from "../lib/carouselSelection.ts";
const image={name:"photo.jpg",type:"image/jpeg",size:10},video={name:"video.mp4",type:"video/mp4",size:20};
test("reordering inserts instead of swapping, and preserves file identity",()=>{const list=[image,video,{...image,name:"cover.jpg"}];const reordered=moveSelection(list,0,2);assert.deepEqual(reordered,[list[1],list[2],list[0]]);assert.equal(reordered[2],image);assert.equal(list[0],image);assert.deepEqual(moveSelection(list,0,-1),list);});
test("adding more files preserves previous order and allows mixed media",()=>{const result=appendSelection([image],[video]);assert.equal(result.error,null);assert.deepEqual(result.files,[image,video]);});
test("invalid additions leave the original post unchanged",()=>{const full=Array(10).fill(image);assert.ok(appendSelection(full,[video]).error);assert.deepEqual(appendSelection(full,[video]).files,full);assert.ok(appendSelection([image],[{type:"text/plain",size:10}]).error);assert.ok(appendSelection([image],[{type:"video/mp4",size:101*1024*1024}]).error);assert.equal(appendSelection(Array(3).fill({type:"video/mp4",size:100*1024*1024}),[image]).error,null);});

test("append supports ten maximum-size videos without an aggregate cap",()=>{const large={type:"video/mp4",size:100*1024*1024};const result=appendSelection(Array(3).fill(large),Array(7).fill(large));assert.equal(result.error,null);assert.equal(result.files.length,10);});
