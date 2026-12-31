import test from "node:test";
import assert from "node:assert/strict";
import {selectedCarouselIndices,carouselDownloadName,clampSeek,formatPlaybackTime,carouselPlaybackParams,carouselStartIndex,carouselWatchHref,shouldStopHomePreview} from "../lib/carouselDownloads.ts";
test("selected items are unique, valid and retain carousel order",()=>assert.deepEqual(selectedCarouselIndices([4,1,4,-1,2.1,9,0],5),[0,1,4]));
test("downloads have stable distinct names and correct output extensions",()=>{assert.equal(carouselDownloadName(3,0,"video"),"goongram-3-item-1.mp4");assert.equal(carouselDownloadName(3,1,"image","image/jpeg"),"goongram-3-item-2.jpg");assert.equal(carouselDownloadName(3,2,"image","image/png"),"goongram-3-item-3.png");});
test("seek positions remain within finite video duration",()=>{assert.equal(clampSeek(10,20),10);assert.equal(clampSeek(30,20),20);assert.equal(clampSeek(-1,20),0);assert.equal(clampSeek(1,Infinity),0);assert.equal(formatPlaybackTime(3661),"1:01:01");});

test("Home cuts off long videos and streams even when duration is missing",()=>{
 for (const duration of [60,30.01,Infinity,NaN,0]) {
   assert.equal(shouldStopHomePreview(29.99,duration),false);
   assert.equal(shouldStopHomePreview(30,duration),true);
   assert.equal(shouldStopHomePreview(45,duration),true);
 }
 for (const duration of [15,30]) assert.equal(shouldStopHomePreview(duration,duration),false);
});
test("carousel links preserve index and preview position",()=>{assert.equal(carouselWatchHref(12,3,30),"/carousel/12?item=3&s=30");assert.deepEqual(carouselPlaybackParams("3","30"),{index:3,seconds:30});assert.deepEqual(carouselPlaybackParams(["3"],"-5"),{index:0,seconds:0});assert.equal(carouselStartIndex(8,3),0);assert.equal(carouselWatchHref(12,2,99),"/carousel/12?item=2&s=30");});
