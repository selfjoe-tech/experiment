import test from "node:test";
import assert from "node:assert/strict";
import {
  profileTopics,
  profileCount,
  profileTab,
} from "../lib/profileTopics.ts";

const photo = {
  media_type: "image",
  storage_path: "https://example.org/one.jpg",
  tags: ["Beach"],
};
const clip = {
  media_type: "video",
  storage_path: "https://example.org/two.mp4",
  thumbnail_path: "https://example.org/two.jpg",
  tags: [" beach ", "Travel"],
};

test("topic circles choose one unused tag per cover and preserve the actual filter value", () => {
  assert.deepEqual(profileTopics([photo, clip, photo]), [
    { tag: "Beach", cover: photo.storage_path },
    { tag: "Travel", cover: clip.thumbnail_path },
  ]);
  assert.deepEqual(
    profileTopics([
      { ...clip, thumbnail_path: null },
      { ...photo, tags: null },
      { ...photo, storage_path: "http://example.org/a.jpg" },
    ]),
    [],
  );
});

test("storage paths can be resolved and only ten topic shortcuts are shown", () => {
  const posts = Array.from({ length: 14 }, (_, i) => ({
    ...photo,
    tags: ["topic" + i],
    storage_path: i + ".jpg",
  }));
  const topics = profileTopics(posts, (path) => "https://example.org/" + path);
  assert.equal(topics.length, 10);
  assert.equal(topics[9].cover, "https://example.org/9.jpg");
});

test("profile defaults to all posts and accepts existing media links", () => {
  for (const tab of ["image", "video", "carousel"])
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
