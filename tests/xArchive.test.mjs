import test from "node:test";
import assert from "node:assert/strict";
import {bookmarkLinks,readArchive} from "../lib/xArchive.ts";

const file=(name,type)=>({name,type,webkitRelativePath:"archive/data/tweets_media/"+name});
const index=rows=>({webkitRelativePath:"archive/data/tweets.js",text:async()=>"window.YTD.tweets.part0 = "+JSON.stringify(rows)+";"});
const photo={type:"photo",media_url_https:"https://pbs.twimg.com/media/a.jpg",url:"https://t.co/foo"};
const video={type:"video",video_info:{variants:[{url:"https://video.twimg.com/path/b.mp4?tag=1"}]}};
const post=(id,items,caption="Test https://t.co/foo")=>({tweet:{id_str:id,full_text:caption,extended_entities:{media:items}}});
test("preserve order, strip attachment links and exclude missing media, DMs and reposts",async()=>{
  const a=file("123-a.jpg","image/jpeg"), b=file("123-b.mp4","video/mp4");
  const dm={webkitRelativePath:"archive/data/direct-messages.js",text(){throw Error("DM read");}};
  const result=await readArchive([a,b,dm,index([post("123",[video,photo]),post("123",[video,photo]),post("2",[photo]),post("3",[photo],"RT @x: text")])]);
  assert.deepEqual(result,{posts:[{id:"123",caption:"Test",files:[b,a]}],skipped:2});
});
test("do not execute archive code",async()=>{
  await assert.rejects(readArchive([{webkitRelativePath:"data/tweets.js",text:async()=>"throw Error()"}]),SyntaxError);
});
test("link exports remove tracking and duplicates",()=>{
  assert.deepEqual(bookmarkLinks("https://x.com/test/status/12?s=20 https://twitter.com/test/status/12 https://other.com/me/status/55 https://x.com/i/status/22"),["https://x.com/i/status/12","https://x.com/i/status/22"]);
});
