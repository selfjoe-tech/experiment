import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {chunkRecovery} from "../lib/chunkRecovery.ts";

const chunk = "/_next/static/chunks/91c1f218fcd5e7da.js";
const message = "Uncaught Error: Failed to load chunk " + chunk + " from module 64893";
function browser(path="/reels", storage=new Map(), online=true) {
  const listeners = {};
  let reloads = 0;
  const page = new URL(path, "https://www.goongram.com");
  page.reload = () => reloads++;
  vm.runInNewContext(chunkRecovery, {
    addEventListener(type, fn) { listeners[type] = fn; },
    URL, location:page, navigator:{onLine:online},
    sessionStorage:{getItem:key=>storage.get(key), setItem:(key,value)=>storage.set(key,value)},
  });
  return {events:listeners, reloads:()=>reloads};
}

test("a stale shared script reloads the current URL only once across multiple errors and navigations", () => {
  for (const path of ["/reels","/goonx","/watch/2?s=30"]) {
    const storage = new Map();
    const tab = browser(path, storage);
    tab.events.error({message});
    tab.events.unhandledrejection({reason:new Error(message)});
    assert.equal(tab.reloads(), 1);
    const retry = browser(path, storage);
    retry.events.error({target:{tagName:"SCRIPT",src:chunk}});
    assert.equal(retry.reloads(), 0);
  }
});

test("handles script errors before hydration and dynamic imports", () => {
  const tab = browser();
  tab.events.error({target:{tagName:"SCRIPT",src:"https://www.goongram.com"+chunk+"?dpl=abc"}});
  assert.equal(tab.reloads(), 1);
  const dynamic = browser();
  dynamic.events.unhandledrejection({reason:new Error(message)});
  assert.equal(dynamic.reloads(), 1);
});

test("no reload for third parties, non-chunk errors, offline tabs, denied storage or edits", () => {
  const tab = browser();
  tab.events.error({target:{tagName:"SCRIPT",src:"https://other.invalid"+chunk}});
  tab.events.error({target:{tagName:"SCRIPT",src:"/sw.js"}});
  tab.events.error({target:{tagName:"IMG",src:chunk}});
  tab.events.error({message:"Invalid state"});
  tab.events.unhandledrejection({reason:"Failed to fetch"});
  tab.events.input({target:{matches:()=>true}});
  tab.events.error({message});
  assert.equal(tab.reloads(), 0);
  for (const safe of [browser("/upload"),browser("/messages"),browser("/reels",null),
    browser("/reels",new Map(),false),browser("https://messages.goongram.com/")]) {
    safe.events.error({message});
    assert.equal(safe.reloads(), 0);
  }
});
