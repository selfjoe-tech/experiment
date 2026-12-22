import {test} from "node:test";
import assert from "node:assert/strict";
import {trackReelTime, intervalMs, createReelClock, saveReelClock, reelAdShown, firstDelayMs, retryMs} from "../app/components/ads/reelAdClock.ts";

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
  const clock = createReelClock();
  assert.equal(clock.remaining, firstDelayMs);
  assert.equal(firstDelayMs, 5000);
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
  assert.equal(clock.remaining,firstDelayMs);
  confirmed=true;
  a.video.dispatchEvent(new Event("playing"));
  a.play(3);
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
  assert.equal(clock.remaining,2000);
  b.play(1);
  assert.equal(requests,0);
  b.play(1);
  assert.equal(requests,1);
  assert.equal(clock.remaining,retryMs);
  b.stop();
  // An empty response and a swipe before display never consume the full interval.
  const c=card();
  c.play(29);
  assert.equal(requests,1);
  c.play(1);
  assert.equal(requests,2);
  assert.equal(clock.remaining,60000);
  c.stop();
  const d=card();
  d.play(60);
  assert.equal(requests,3);
  d.stop();
  for(let cycle=0;cycle<2;cycle++){
    reelAdShown(clock);
    assert.equal(clock.remaining,intervalMs);
    const next=card();
    next.play(299);
    assert.equal(requests,3+cycle);
    next.play(1);
    assert.equal(requests,4+cycle);
    next.stop();
  }
});


test("a return to Reels restores the timer and tolerates unavailable tab storage", t => {
  let value;
  globalThis.sessionStorage = {getItem:()=>value,setItem:(_,data)=>{value=data;}};
  t.after(()=>{delete globalThis.sessionStorage;});
  const clock=createReelClock();
  reelAdShown(clock);
  assert.equal(createReelClock().remaining,300000);
  clock.remaining=67000;
  saveReelClock(clock);
  assert.equal(createReelClock().remaining,67000);
  value="[0,0]";
  assert.equal(createReelClock().remaining,5000);
  value="invalid";
  assert.equal(createReelClock().remaining,5000);
  globalThis.sessionStorage.getItem=()=>{throw Error("disabled");};
  assert.equal(createReelClock().remaining,5000);
});
