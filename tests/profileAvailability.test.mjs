import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("profile existence does not depend on SEO eligibility",()=>{
 const source=readFileSync("lib/seo/public.ts","utf8");
 const lookup=source.slice(source.indexOf("async function getPublicProfile("),source.indexOf("async function getPublicCreatorMedia("));
 assert.match(lookup,/from\("profiles"\)/);
 assert.doesNotMatch(lookup,/from\("public_seo_profiles"\)/);
 const page=readFileSync("app/[username]/page.tsx","utf8");
 assert.match(page,/robots:\{index:eligible,follow:true/);
 const render=page.slice(page.indexOf("export default async function ProfilePage("));
 assert.doesNotMatch(render,/seoEligibleProfile\(/);
 assert.match(render,/<ProfileMediaPage\b[^>]*\bprofile=\{profile\}[^>]*\/>/);
 assert.match(readFileSync("lib/seo/sitemaps.ts","utf8"),/from\("public_seo_profiles"\)/);
});
