import test from "node:test";
import assert from "node:assert/strict";
import { decideAdAccess } from "../lib/adAccess.ts";
const normal = {brave:false,cosmetic:false,firstPartyBlocked:false,vendorReachable:true,controlReachable:true,vendorHealthy:true};
test("detects Brave even with reachable ads",()=>assert.equal(decideAdAccess({...normal,brave:true}),"unsupported"));
test("retains existing blocker checks",()=>{
  assert.equal(decideAdAccess({...normal,cosmetic:true}),"blocked");
  assert.equal(decideAdAccess({...normal,firstPartyBlocked:true}),"blocked");
});
test("detects selective third-party blocking",()=>assert.equal(decideAdAccess({...normal,vendorReachable:false}),"blocked"));
test("does not accuse users during provider or connectivity failure",()=>{
  assert.equal(decideAdAccess({...normal,vendorReachable:false,vendorHealthy:false}),"unavailable");
  assert.equal(decideAdAccess({...normal,vendorReachable:false,controlReachable:false}),"unavailable");
});
test("normal browser passes",()=>assert.equal(decideAdAccess(normal),"allowed"));
