import assert from "node:assert/strict";
import test from "node:test";
import {parsePostLinks, inspectPost, fetchClip, readMp4, BATCH_LIMIT} from "../lib/xImport.ts";

const url = "https://x.com/user/status/2133147504644415953";
const signal = new AbortController().signal;
const mp4 = () => new Response("0000ftypisom");
const clip = {url, platform:"x", itemId:"clip-b", ticket:"test", qualityOptions:[{quality:"best"}]};

test("deduplicates X share URLs without losing 64-bit IDs or forwarding tracking parameters", () => {
  const input = [url+"?s=20&t=abc", url.replace("x.com","mobile.twitter.com")+"/video/1",
    "https://x.com/i/web/status/42", "https://twitter.com/i/status/42"].join(",\n");
  assert.deepEqual(parsePostLinks(input), {urls:[url,"https://x.com/i/status/42"], duplicates:2, invalid:[]});
  assert.equal(BATCH_LIMIT,20);
  assert.equal(parsePostLinks(Array.from({length:21},(_,i)=>url.slice(0,-3)+(100+i)).join("\n")).urls.length,21);
});

test("rejects other sites, profiles, credentials, non-HTTPS and malformed status links", () => {
  const bad = ["https://x.com/i/bookmarks","http://x.com/a/status/1","https://x.com@evil.test/a/status/1",
    "https://x.com.evil.test/a/status/1","https://a@x.com/a/status/1","https://x.com/a/status/1abc",
    "https://redgifs.com/watch/example","https://x.com:3000/a/status/1"];
  assert.deepEqual(parsePostLinks(bad.join(" ")).invalid, bad.map((_,i)=>i+1));
});

test("only imports identified X videos, including older MP4 results with no kind", async t => {
  t.mock.method(globalThis,"fetch",async () => Response.json({items:[
    {...clip,kind:"image"}, {...clip,platform:"redgifs"}, {...clip,itemId:null}, clip,
    {...clip,kind:"video",itemId:"clip-c",thumbnail:"https://unknown.invalid/x"},
  ]}));
  const items = await inspectPost(url,signal);
  assert.deepEqual(items.map(x=>x.itemId),["clip-b","clip-c"]);
  assert.equal(items[1].thumbnail,null);
});

test("keeps per-item ticket and falls back to a signed same-origin relay on CORS failure",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async (input,options)=>{
    calls.push(input);
    if (calls.length === 1) {
      assert.deepEqual(JSON.parse(options.body),{url,quality:"best",ticket:"test",itemId:"clip-b"});
      return Response.json({downloadUrl:"https://video.twimg.com/b.mp4",fallbackUrl:"/api/external-download/file?signature=test"});
    }
    if (calls.length === 2) {
      assert.equal(options.credentials,"omit");
      throw TypeError("Failed to fetch");
    }
    assert.equal(options.credentials,"same-origin");
    return mp4();
  });
  const file=await fetchClip(clip, signal);
  assert.equal(file.type,"video/mp4");
  assert.deepEqual(calls,["/api/external-download/link","https://video.twimg.com/b.mp4","/api/external-download/file?signature=test"]);
});

test("rejects off-site downloads and relay redirects",async t=>{
  const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({downloadUrl:"https://twimg.com.evil.test/a.mp4"}));
  await assert.rejects(fetchClip(clip,signal),/media link/);
  assert.equal(mock.mock.callCount(),1);
});

test("refuses incomplete transfers and non-video payloads",async()=>{
  await assert.rejects(readMp4(new Response("0000ftyp",{headers:{"content-length":"104857601"}})),/interrupted/);
  await assert.rejects(readMp4(new Response("0000ftyp",{headers:{"content-length":"90"}})),/interrupted/);
  await assert.rejects(readMp4(new Response("<html>")),/MP4/);
});

test("keeps the best resolution even above 100 MiB",async t=>{
  const requested=[];
  t.mock.method(globalThis,"fetch",async(input,opts)=>{
    if(input.startsWith("/api/")){
      requested.push(JSON.parse(opts.body).quality);
      return Response.json({downloadUrl:"https://video.twimg.com/b.mp4"});
    }
    return mp4();
  });
  await fetchClip({...clip,qualityOptions:[{quality:1080,size:104857601},{quality:720}]},signal);
  assert.deepEqual(requested,[1080]);
});

test("selects the next lower resolution when the source returns HTTP 413",async t=>{
  const requested=[];
  t.mock.method(globalThis,"fetch",async(input,opts)=>{
    if(input.startsWith("/api/")){
      requested.push(JSON.parse(opts.body).quality);
      return Response.json({downloadUrl:"https://video.twimg.com/b.mp4"});
    }
    return requested.length===1?new Response(null,{status:413}):mp4();
  });
  await fetchClip({...clip,qualityOptions:[{quality:"best"},{quality:1080},{quality:720}]},signal);
  assert.deepEqual(requested,[1080,720]);
});

import {videoTags,validTags} from "../lib/xImport.ts";
test("per-video tags merge, normalize and validate independently",()=>{
  assert.deepEqual(videoTags("#One, TWO, three","two,#Four"),["one","two","three","four"]);
  assert.equal(validTags(videoTags("a b","a")),false);
  assert.equal(validTags(videoTags("","a b c")),true);
  assert.equal(validTags(videoTags("1 2 3 4 5","6 7 8 9 10")),true);
  assert.equal(validTags(videoTags("1 2 3 4 5","6 7 8 9 10 11")),false);
});
