import test from "node:test";
import assert from "node:assert/strict";
import { buildCatalog, bucket, cleanQuery } from "../lib/seo/topics.ts";
const tags = ["Studio", "Dance", "Fashion", "Beach"].map((label, i) => ({
  label,
  id: i + 1,
  slug: label.toLowerCase(),
}));
const v = (id, ...tags) => ({ id, username: "creator" + id, tags });
const videos = [
  v(6, "Studio", "Dance", "Fashion"),
  v(5, "Dance", "Studio"),
  v(4, "Dance", "Studio", "studio"),
  v(3, "Studio"),
  v(2, "Dance"),
  v(1, "Beach"),
];
test("topic pairs use one canonical path, require distinct videos and exclude unrelated uploads", () => {
  const c = buildCatalog(tags, videos);
  assert.deepEqual(
    c.pairs.map((p) => p.path),
    ["/search/dance/studio"],
  );
  const r = c.search("Dance Studio", c.pairs[0]);
  assert.equal(r.total, 3);
  assert.deepEqual(
    r.exact.map((x) => x.id),
    [6, 5, 4],
  );
  assert.deepEqual(r.near.map((x) => x.id).sort(), [2, 3]);
  assert.deepEqual(
    r.similar.map((t) => t.slug),
    ["fashion"],
  );
  assert.equal(r.creators.includes("creator1"), false);
  assert.equal(buildCatalog(tags, videos.slice(0, 3)).pairs.length, 0);
});
test("misses fall back to related videos with word boundaries and no invented matches", () => {
  const c = buildCatalog(tags, videos);
  const r = c.search("beach sunsets");
  assert.equal(r.total, 0);
  assert.deepEqual(
    r.near.map((v) => v.id),
    [1],
  );
  assert.equal(c.search("DANCE videos").total, 4);
  assert.equal(c.search("dancer").near.length, 0);
  assert.equal(c.search("unrelated").total, 0);
  assert.equal(c.search("").total, 0);
  assert.equal(c.search("creator6").total, 1);
});
test("only public topic IDs are passed to the counters", () => {
  assert.deepEqual(bucket("Studio dance", tags), [1, 2]);
  assert.deepEqual(bucket("dance Studio", tags), [1, 2]);
  assert.deepEqual(bucket("@studio", tags), [0, 0]);
  assert.deepEqual(bucket("person@example.org", tags), [0, 0]);
  assert.deepEqual(bucket("unknown term", tags), [0, 0]);
  assert.equal(cleanQuery("   test\nsearch   "), "test search");
  assert.equal(cleanQuery("x".repeat(300)).length, 90);
});
test("demand-based pages require repeated searches and represent both sides", () => {
  const list = Array.from({ length: 30 }, (_, i) =>
    v(30 - i, i >= 27 ? "Dance" : "Studio"),
  );
  const demand = { first_id: 1, second_id: 2, searches: 5, misses: 5 };
  assert.equal(
    buildCatalog(tags, list, [{ ...demand, searches: 4 }]).pairs.length,
    0,
  );
  assert.equal(buildCatalog(tags, list.slice(0, -1), [demand]).pairs.length, 0);
  const c = buildCatalog(tags, list, [demand]);
  assert.equal(c.pairs.length, 1);
  const r = c.search("studio dance", c.pairs[0]);
  assert.equal(r.total, 0);
  assert.equal(r.near.length, 16);
  assert.equal(r.near.filter((v) => v.tags.includes("Dance")).length, 3);
  assert.equal(
    buildCatalog(tags, list, [{ ...demand, second_id: 999 }]).pairs.length,
    0,
  );
});
