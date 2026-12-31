// Run with Node 22.13+ using node --test tests/externalDownloadFallback.test.mjs.
import {createHash} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const source = name => readFileSync(new URL("../lib/"+name+".ts",import.meta.url),"utf8");
const code=source("external-download")+"\n"+source("external-download/resolve").replace(/^import .*$/gm,"");
const id="2133147504644415953";
const url="https://x.com/Mamacittas_/status/"+id+"?s=20";
const mp4="https://video.twimg.com/ext_tw_video/123/vid/720x1280/example.mp4?tag=1";
const unavailable={code:404,status:{type:"tombstone"}};
const embed={__typename:"Tweet",id_str:id,user:{screen_name:"test"},mediaDetails:[{
 type:"video",video_info:{variants:[{content_type:"video/mp4",url:mp4},
 {content_type:"application/x-mpegURL",url:"https://video.twimg.com/v.m3u8"},
 {content_type:"video/mp4",url:"https://example.org/unsafe.mp4"}]}}]};
const js=stripTypeScriptTypes(code,{mode:"transform"});
async function resolve(...responses){
 const calls=[];
 const fetch=async input=>{calls.push(new URL(input));return Response.json(responses.shift()??{});};
 const fn=new Function("fetch","process","createHash",js.replace(/^export /gm,"")+"\nreturn resolveExternalVideo;")(fetch,{env:{}},createHash);
 const result=await fn(url);
 return {calls,result};
}
test("generic tombstone falls back to the exact public embed and only MP4",async()=>{
 const {calls,result}=await resolve(unavailable,{},embed);
 assert.equal(calls.length,3);
 assert.equal(calls[2].hostname,"cdn.syndication.twimg.com");
 assert.equal(calls[2].searchParams.get("id"),id);
 assert.deepEqual(result.sources.map(x=>x.url),[mp4]);
 assert.equal(result.sources[0].quality,720);
});
test("missing formats try the embed, working formats avoid it",async()=>{
 const status={type:"status",media:{videos:[]}};
 assert.equal((await resolve({code:200,status},{},embed)).calls.length,3);
 status.media.videos.push({url:mp4});
 assert.equal((await resolve({code:200,status})).calls.length,1);
});
test("restricted posts and rate limits stop before fallback",async()=>{
 for(const [body,status] of [[{code:404,status:{type:"tombstone",reason:"protected"}},403],[{code:429},429]]){
  await assert.rejects(resolve(body,embed),e=>e.status===status);
 }
});
test("wrong post, private author, quoted video and missing media fail closed",async()=>{
 for(const data of [{...embed,id_str:"123"},{...embed,user:{screen_name:"test",protected:true}},
 {...embed,mediaDetails:[],quoted_tweet:embed},{__typename:"TweetTombstone"}]){
  await assert.rejects(resolve(unavailable,{},data),e=>[422,403].includes(e.status));
 }
});

test("public mirror must return a matching video",async()=>{
 const data={tweetID:id,media_extended:[{type:"video",url:mp4}]};
 const {calls,result}=await resolve(unavailable,data);
 assert.equal(calls[1].hostname,"api.vxtwitter.com");
 assert.equal(result.sources[0].url,mp4);
 await assert.rejects(resolve(unavailable,{...data,tweetID:"234"},{}));
});
