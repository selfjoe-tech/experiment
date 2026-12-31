import test from "node:test";
import assert from "node:assert/strict";
import { profileCount, profileTab } from "../lib/profileTopics.ts";
import { validDraft } from "../lib/highlights.ts";

test("highlight selections are ordered, nonempty and contain distinct valid IDs", () => {
  const items = Array.from({ length: 20 }, () => ({ id: crypto.randomUUID() }));
  const draft = { title: "My trip", items };
  assert.ok(validDraft(draft));
  for (const patch of [
    { title: " " },
    { title: "a".repeat(41) },
    { items: [] },
    { items: [items[0], items[0]] },
    { items: [{ id: "other" }] },
    { items: [...items, { id: crypto.randomUUID() }] },
    { id: crypto.randomUUID() },
  ]) {
    assert.equal(validDraft({ ...draft, ...patch }), false);
  }
  assert.ok(
    validDraft({
      ...draft,
      id: crypto.randomUUID(),
      revision: crypto.randomUUID(),
    }),
  );
});

test("profile defaults to all posts and accepts existing media links", () => {
  for (const tab of ["image", "video", "carousel", "repost"])
    assert.equal(profileTab(tab), tab);
  assert.equal(profileTab("VIDEO"), "video");
  assert.equal(profileTab(null), "all");
  assert.equal(profileTab("other"), "all");
});

test("counts preserve four digits and abbreviate large profiles", () => {
  assert.equal(profileCount(0), "0");
  assert.equal(profileCount(1012), "1,012");
  assert.equal(profileCount(1710000), "1.7M");
});
