import test from "node:test";import assert from "node:assert/strict";import {isReelsShortcut,REELS_SHORTCUTS} from "../lib/reelsShortcuts.ts";
test("Reels keyboard actions and help stay in sync",()=>{for(const {key} of REELS_SHORTCUTS)assert.ok(isReelsShortcut(key));assert.ok(isReelsShortcut("f"));assert.ok(isReelsShortcut("M"));assert.equal(isReelsShortcut("a"),false);});
