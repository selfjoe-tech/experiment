import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {mediaCopy,SITE} from "../lib/seo/metadata.ts";
import {googleCrawler} from "../lib/seo/crawler.ts";

test("watch pages, cards and video sitemap use the same creator metadata",()=>{
 const item={username:"creator",id:42,tags:["One","Two","Three"],duration_seconds:90,created_at:"2026-12-20"};
 const result=mediaCopy(item);
 assert.equal(result.title,"One, Two, Three video by @creator · 1:30 · 2026-12-20");
 assert.match(result.description,/creator.*2026-12-20/);
 assert.equal(mediaCopy({...item,title:"Video 42"}).title,result.title);
 assert.equal(mediaCopy({...item,title:"A specific title"}).title,"A specific title");
 assert.equal(mediaCopy({...item,description:"A caption"}).title,"A caption");
 assert.notEqual(mediaCopy({...item,duration_seconds:101}).title,result.title);
 assert.equal(mediaCopy({...item,title:"https://example.org/import"}).title,result.title);
 assert.equal(mediaCopy({...item,title:"City lights https://example.org/import"}).title,"City lights");
 assert.doesNotMatch(mediaCopy({...item,description:"New upload https://t.co/import"}).description,/https?:/);
 for(const file of ["app/watch/[id]/page.tsx","app/components/seo/PublicMediaDirectory.tsx","lib/seo/sitemaps.ts","app/api/oembed/route.ts"])
  assert.match(readFileSync(file,"utf8"),/mediaCopy\(/);
});
test("canonical origin and key verification are consistent",()=>{
 assert.equal(SITE,"https://www.goongram.com");
 const robots=readFileSync("app/robots.ts","utf8");
 assert.ok(robots.includes(SITE+"/sitemap.xml"));
 assert.doesNotMatch(robots,/disallow:.*_next/);
 const key=readFileSync("lib/seo/indexNow.ts","utf8").match(/const key="([a-f0-9]+)"/)[1];
 assert.equal(readFileSync("public/"+key+".txt","utf8"),key);
});
test("Googlebot needs a verified IP, including behind Cloudflare, and fails closed",async()=>{
 const request=async url=>Response.json(url.includes("cloudflare")?
   {result:{ipv4_cidrs:["192.0.2.0/24"],ipv6_cidrs:[]}}:
   {prefixes:[{ipv4Prefix:"203.0.113.0/24"},{ipv6Prefix:"2001:db8:1::/64"}]});
 const h=new Headers({"user-agent":"Googlebot","cf-connecting-ip":"203.0.113.9"});
 assert.equal(await googleCrawler(h,request),false);
 h.set("x-vercel-forwarded-for","198.51.100.3");
 assert.equal(await googleCrawler(h,request),false);
 h.set("x-vercel-forwarded-for","192.0.2.12");
 assert.equal(await googleCrawler(h,request),true);
 h.delete("cf-connecting-ip");
 h.set("x-vercel-forwarded-for","2001:db8:1::4");
 assert.equal(await googleCrawler(h,request),true);
 assert.equal(await googleCrawler(h,async()=>{throw Error("offline")}),false);
 h.set("user-agent","Browser");
 assert.equal(await googleCrawler(h,request),false);
});
