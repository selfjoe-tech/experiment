import test from "node:test";
import assert from "node:assert/strict";
import {isUnsupportedBrowser,isAdAccessExempt} from "../lib/browserAccess.ts";
const chrome = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36";
test("explicit browser identity blocks before rendering",()=>{
  for(const token of ["Brave/1","OPR/120.0","Opera Mini/1","Vivaldi/7","DuckDuckGo/5","AdblockBrowser/2","Focus/1","UCBrowser/15","YaBrowser/24"])
    assert.equal(isUnsupportedBrowser(chrome+" "+token,""),true,token);
  for(const brand of ["Brave","Opera","Vivaldi","DuckDuckGo"])
    assert.equal(isUnsupportedBrowser(chrome,'"Chromium";v="150", "'+brand+'";v="150"'),true,brand);
});
test("ordinary browser identity and generic Chromium stay eligible for ad verification",()=>{
  for(const ua of [chrome,chrome+" Edg/150","Mozilla/5.0 Firefox/150","Mozilla/5.0 Version/26 Safari/605"])
    assert.equal(isUnsupportedBrowser(ua,'"Chromium";v="150", "Google Chrome";v="150"'),false);
});
test("essential routes and probes remain accessible",()=>{
  for(const path of ["/api/connectivity/provider","/ads/ad-banner.txt","/connectivity-probe.txt","/privacy","/auth/login","/sitemap.xml","/robots.txt","/manifest.webmanifest"])
    assert.equal(isAdAccessExempt(path),true,path);
  for(const path of ["/","/reels","/explore/videos","/watch/123","/carousel/123","/creator"])
    assert.equal(isAdAccessExempt(path),false,path);
});
