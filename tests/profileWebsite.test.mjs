import test from "node:test";
import assert from "node:assert/strict";
import { websiteUrl, socialUrl } from "../lib/profileSocials.ts";

test("profile websites preserve the destination and default to HTTPS", () => {
  assert.equal(websiteUrl("  example.com/links?ref=gg#posts "), "https://example.com/links?ref=gg#posts");
  assert.equal(websiteUrl("https://SHOP.example.co.za"), "https://shop.example.co.za/");
  assert.equal(websiteUrl("http://example.com/@creator"), "http://example.com/@creator");
  assert.equal(websiteUrl(""), "");
  assert.equal(socialUrl("instagram", "@creator"), "https://instagram.com/creator");
  assert.equal(socialUrl("instagram", "https://example.com/creator"), "");
});

test("website field rejects malformed links, credentials and non-web schemes", () => {
  for (const value of [
    null, {}, "not a website", "https://", "https:///example.com", "//example.com",
    "javascript:alert(1)", "data:text/html,hello", "ftp://example.com", "mailto:name@example.com",
    "example.com@other.example", "https://user:pass@example.org", "example..org", "a\\b.com",
    "https://example.com/" + "a".repeat(2048)
  ]) assert.equal(websiteUrl(value), "", String(value));
});
