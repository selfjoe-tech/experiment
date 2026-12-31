export type ProfileTopic = { tag: string; cover: string };
type Preview = {
  media_type: string;
  tags: string[] | null;
  storage_path: string | null;
  thumbnail_path: string | null;
};

// Give each shortcut a different recent cover. The original tag is the filter value.
export function profileTopics(
  posts: Preview[],
  resolveUrl: (path: string | null) => string | null = (path) => path,
): ProfileTopic[] {
  const seen = new Set<string>();
  const topics: ProfileTopic[] = [];
  for (const post of posts) {
    const cover = resolveUrl(
      post.media_type === "image" ? post.storage_path : post.thumbnail_path,
    );
    if (!cover || !/^https:\/\//i.test(cover)) continue;
    if (!Array.isArray(post.tags)) continue;
    const tag = post.tags.find(
      (t) =>
        typeof t === "string" && t.trim() && !seen.has(t.trim().toLowerCase()),
    );
    if (!tag) continue;
    seen.add(tag.trim().toLowerCase());
    topics.push({ tag, cover });
    if (topics.length === 10) break;
  }
  return topics;
}

export type ProfileTab = "all" | "video" | "image" | "carousel";
export function profileTab(tag: string | null): ProfileTab {
  tag = tag?.toLowerCase() ?? null;
  return tag === "image" || tag === "video" || tag === "carousel" ? tag : "all";
}
export function profileCount(n: number) {
  return n < 10000
    ? n.toLocaleString("en-US")
    : new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(n);
}
