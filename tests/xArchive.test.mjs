import test from "node:test";
import assert from "node:assert/strict";
import {importBookmarkFiles,bookmarkLinks,readArchive} from "../lib/xArchive.ts";

const file=(name,type)=>({name,type,webkitRelativePath:"archive/data/tweets_media/"+name});
const index=rows=>({webkitRelativePath:"archive/data/tweets.js",text:async()=>"window.YTD.tweets.part0 = "+JSON.stringify(rows)+";"});
const photo={type:"photo",media_url_https:"https://pbs.twimg.com/media/a.jpg",url:"https://t.co/foo"};
const video={type:"video",video_info:{variants:[{url:"https://video.twimg.com/path/b.mp4?tag=1"}]}};
const post=(id,items,caption="Test https://t.co/foo")=>({tweet:{id_str:id,full_text:caption,extended_entities:{media:items}}});
test("preserve order, strip attachment links and exclude DMs and keep missing reposts as links",async()=>{
  const a=file("123-a.jpg","image/jpeg"), b=file("123-b.mp4","video/mp4");
  const dm={webkitRelativePath:"archive/data/direct-messages.js",text(){throw Error("DM read");}};
  const result=await readArchive([a,b,dm,index([post("123",[video,photo]),post("123",[video,photo]),post("2",[photo]),post("3",[photo],"RT @x: text")])]);
  assert.deepEqual(result,{posts:[{id:"123",caption:"Test",files:[b,a]},{id:"3",caption:"RT @x: text",files:[],repostUrl:"https://x.com/i/status/3"}],skipped:1});
});
test("do not execute archive code",async()=>{
  await assert.rejects(readArchive([{webkitRelativePath:"data/tweets.js",text:async()=>"throw Error()"}]),SyntaxError);
});
test("link exports remove tracking and duplicates",()=>{
  assert.deepEqual(bookmarkLinks("https://x.com/test/status/12?s=20 https://twitter.com/test/status/12 https://other.com/me/status/55 https://x.com/i/status/22"),["https://x.com/i/status/12","https://x.com/i/status/22"]);
});

test("reposts match archived media by source ID, preserve order and never publish partial groups",async()=>{
  const a=file("123-a.jpg","image/jpeg"), b=file("123-b.mp4","video/mp4");
  const entry=post("900",[{...video,source_status_id_str:"123"},photo],"RT @creator: example");
  const result=await readArchive([a,b,index([entry,entry,post("901",[],"RT @someone: link")])]);
  assert.equal(result.posts.length,2);
  assert.equal(result.posts[0].repostUrl,"https://x.com/i/status/123");
  assert.deepEqual(result.posts[0].files,[b,a]);
  assert.deepEqual(result.posts[1].files,[]);
  assert.deepEqual((await readArchive([a,index([entry])])).posts[0].files,[]);
});

test("merge bookmarks from saved HTML, JSON and CSV without executing scripts",async()=>{
 const files=['<html><a href="/me/status/123">post</a><script>throw Error()</script>', '{"bookmark":{"tweetId":"123"}}','tweet_id,title\n234,hello','[{"postId":"9999999999999999999"}]'];
 assert.deepEqual(await importBookmarkFiles(files.map(raw=>({text:async()=>raw}))),['https://x.com/i/status/123','https://x.com/i/status/234','https://x.com/i/status/9999999999999999999']);
});
