import {test} from "node:test";
import assert from "node:assert/strict";
import {trackReelTime, intervalMs} from "../app/components/ads/reelAdClock.ts";

test("five minutes of visible playback across cards, with independent pauses and cleanup", t => {
  let now = 0;
  t.mock.method(performance,"now",()=>now);
  globalThis.document = new EventTarget();
  globalThis.window = {IntersectionObserver: true};
  let visible;
  globalThis.IntersectionObserver = class {
    constructor(callback) {visible = ratio=>callback([{isIntersecting:ratio>0,intersectionRatio:ratio}]);}
    observe() {}
    disconnect() {}
  };
  t.after(()=>{delete globalThis.document;delete globalThis.window;delete globalThis.IntersectionObserver;});
  const clock = {elapsed:0};
  let requests=0;
  let confirmed=false;
  function card() {
    const video=Object.assign(new EventTarget(),{
      readyState:4,paused:false,ended:false,seeking:false,currentTime:0,duration:12,
      closest:()=>({getAttribute:()=>String(confirmed)}),
    });
    const stop=trackReelTime(video,clock,()=>requests++);
    visible(1);
    return {stop,video,play(seconds){
      for(let i=0;i<seconds*4;i++) {
        now+=250;
        video.currentTime=(video.currentTime+0.25)%12;
        video.dispatchEvent(new Event("timeupdate"));
      }
    }};
  }
  assert.equal(intervalMs,300000);
  const a=card();
  a.play(310);
  assert.equal(clock.elapsed,0);
  confirmed=true;
  a.video.dispatchEvent(new Event("playing"));
  a.play(180);
  a.stop();
  a.play(50);
  const b=card();
  b.video.paused=true;
  b.video.dispatchEvent(new Event("pause"));
  b.play(300);
  b.video.paused=false;
  visible(0.3);
  b.play(300);
  visible(1);
  document.hidden=true;
  document.dispatchEvent(new Event("visibilitychange"));
  b.play(300);
  document.hidden=false;
  document.dispatchEvent(new Event("visibilitychange"));
  b.video.readyState=2;
  b.video.dispatchEvent(new Event("waiting"));
  b.play(300);
  b.video.readyState=4;
  b.video.dispatchEvent(new Event("playing"));
  assert.equal(clock.elapsed,180000);
  b.play(119);
  assert.equal(requests,0);
  b.play(1);
  assert.equal(requests,1);
  assert.equal(clock.elapsed,0);
  b.stop();
  const c=card();
  c.play(299);
  assert.equal(requests,1);
  c.play(1);
  assert.equal(requests,2);
  c.stop();
});
