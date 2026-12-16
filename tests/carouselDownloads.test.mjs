import test from "node:test";
import assert from "node:assert/strict";
import {selectedCarouselIndices,carouselDownloadName,clampSeek,formatPlaybackTime} from "../lib/carouselDownloads.ts";
test("selected items are unique, valid and retain carousel order",()=>assert.deepEqual(selectedCarouselIndices([4,1,4,-1,2.1,9,0],5),[0,1,4]));
test("downloads have stable distinct names and correct output extensions",()=>{assert.equal(carouselDownloadName(3,0,"video"),"goongram-3-item-1.mp4");assert.equal(carouselDownloadName(3,1,"image","image/jpeg"),"goongram-3-item-2.jpg");assert.equal(carouselDownloadName(3,2,"image","image/png"),"goongram-3-item-3.png");});
test("seek positions remain within finite video duration",()=>{assert.equal(clampSeek(10,20),10);assert.equal(clampSeek(30,20),20);assert.equal(clampSeek(-1,20),0);assert.equal(clampSeek(1,Infinity),0);assert.equal(formatPlaybackTime(3661),"1:01:01");});
