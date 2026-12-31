import test from "node:test";
import assert from "node:assert/strict";
import {fetchAdminClip} from "../lib/adminXImport.ts";

const clip={url:"https://x.com/test/status/123",itemId:"a",qualityOptions:[{quality:1080},{quality:720}]};
const signal=new AbortController().signal;
const part=(offset,body,tag="a")=>new Response(body,{headers:{
  "X-Video-Offset":String(offset),"X-Video-Size":"12","X-Video-Tag":tag
}});

test("retries only the interrupted segment without a browser request to X",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async (path,options)=>{
    assert.equal(path,"/api/admin/import-video");
    assert.equal(options.credentials,"same-origin");
    const {offset,quality}=JSON.parse(options.body);
    calls.push([quality,offset]);
    if(calls.length===2)throw TypeError("Failed to fetch");
    return offset?part(8,"isom"):part(0,"0000ftyp");
  });
  const file=await fetchAdminClip(clip,signal);
  assert.equal(await file.text(),"0000ftypisom");
  assert.deepEqual(calls,[[1080,0],[1080,8],[1080,8]]);
});
test("discards partial high resolution results when the source changes",async t=>{
  t.mock.method(globalThis,"fetch",async (_,options)=>{
    const {offset,quality}=JSON.parse(options.body);
    if(quality===720)return part(0,"1111ftypisom");
    return offset?part(8,"isom","b"):part(0,"0000ftyp");
  });
  assert.equal(await (await fetchAdminClip(clip,signal)).text(),"1111ftypisom");
});
test("expired session stops all retries",async t=>{
  const mock=t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:401}));
  await assert.rejects(fetchAdminClip(clip,signal),/Sign in/);
  assert.equal(mock.mock.callCount(),1);
});
test("never queues a truncated file",async t=>{
  t.mock.method(globalThis,"fetch",async()=>part(0,"0000ftyp"));
  await assert.rejects(fetchAdminClip(clip,signal),/any available resolution/);
});
