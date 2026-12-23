import "./seoDiscovery.test.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync,readFileSync } from "node:fs";
import { STATIC_SITEMAP_PATHS } from "../lib/seo/staticPaths.ts";
test("static sitemap lists unique canonical public routes",()=>{
 assert.equal(new Set(STATIC_SITEMAP_PATHS).size,STATIC_SITEMAP_PATHS.length);
 for(const path of ["/explore/videos","/app","/download"])assert.ok(STATIC_SITEMAP_PATHS.includes(path));
 for(const path of ["/explore/gifs","/upload","/history","/earn","/auth/login","/watermark-lab"])assert.ok(!STATIC_SITEMAP_PATHS.includes(path));
 assert.ok(STATIC_SITEMAP_PATHS.every(p=>!p.includes("?")&&!p.includes("#")));
});
test("listed paths correspond to actual route files",()=>{
 for(const path of STATIC_SITEMAP_PATHS){
  const file=path.startsWith("/explore/")?"app/explore/[tab]/page.tsx":path==="/"?"app/page.tsx":"app"+path+"/page.tsx";
  assert.ok(existsSync(file),file);
 }
 const redirect=readFileSync("next.config.ts","utf8");
 assert.match(redirect,/source: "\/explore\/gifs", destination: "\/explore\/videos", permanent: true/);
 assert.match(readFileSync("app/sitemap/[id]/route.ts","utf8"),/STATIC_SITEMAP_PATHS\.map/);
});
