import { createClient } from "@/lib/supabase/client";
import { parseCarouselItems } from "@/lib/carousels";
import type { SortKey } from "@/app/components/explore/SortDropdown";
import type { ProfileTab } from "@/lib/profileTopics";
import type { PublicProfile } from "@/lib/seo/public";
import type { Video } from "@/app/components/feed/types";

export type ProfilePost =
  | (Video & { type: "video" })
  | { id: string; type: "image"; src: string; alt: string; views: number }
  | {
      id: string;
      type: "carousel";
      src: string;
      cover: "video" | "image";
      count: number;
    };

type Row = {
  id: number;
  media_type: string;
  storage_path: string | null;
  thumbnail_path: string | null;
  carousel_items: unknown;
  title: string | null;
  description: string | null;
  duration_seconds: number | null;
  tags: string[] | null;
  like_count: number | null;
  view_count: number | null;
  created_at: string;
};
function publicUrl(path: string | null) {
  if (!path) return "";
  return /^https:\/\//i.test(path)
    ? path
    : createClient().storage.from("media").getPublicUrl(path).data.publicUrl;
}

type Creator = Pick<
  PublicProfile,
  "id" | "username" | "avatar_url" | "verified"
>;
function toPost(row: Row, profile: Creator): ProfilePost | null {
  const id = String(row.id);
  if (row.media_type === "carousel") {
    const items = parseCarouselItems(row.carousel_items);
    if (!items.length) return null;
    return {
      id,
      type: "carousel",
      src: items[0].src,
      cover: items[0].type,
      count: items.length,
    };
  }
  const src = publicUrl(row.storage_path);
  if (!src) return null;
  const views = row.view_count ?? 0;
  if (row.media_type === "image")
    return {
      id,
      type: "image",
      src,
      alt: row.description || row.title || "Photo by " + profile.username,
      views,
    };
  return {
    id,
    mediaId: row.id,
    type: "video",
    src,
    poster: publicUrl(row.thumbnail_path) || undefined,
    views,
    likes: row.like_count ?? 0,
    avatar: profile.avatar_url || "/avatar-placeholder.png",
    username: profile.username,
    ownerId: profile.id,
    verified: profile.verified,
    title: row.title ?? "",
    description: row.description ?? "",
    hashtags: row.tags ?? [],
    createdAt: row.created_at,
    durationSeconds: row.duration_seconds,
  };
}

export async function profileBatch(
  profile: PublicProfile,
  tab: ProfileTab,
  sort: SortKey,
  offset: number,
) {
  const size = 18;
  if (tab === "repost") {
    let reposts = createClient()
      .from("media_reposts")
      .select(
        "media:media!inner(id,media_type,storage_path,thumbnail_path,carousel_items,title,description,duration_seconds,tags,like_count,view_count,created_at,owner:profiles!media_owner_id_fkey(id,username,avatar_url,verified))",
      )
      .eq("user_id", profile.id);
    if (sort !== "newest")
      reposts = reposts.order(
        sort === "views" ? "media(view_count)" : "media(like_count)",
        { ascending: false, nullsFirst: false },
      );
    const { data, error } = await reposts
      .order("created_at", { ascending: false })
      .order("media_id", { ascending: false })
      .range(offset, offset + size);
    if (error) throw error;
    const rows = (data ?? []) as unknown as {
      media: Row & { owner: Creator | null };
    }[];
    const items = rows.slice(0, size).flatMap(({ media }) => {
      if (!media?.owner) return [];
      const item = toPost(media, media.owner);
      return item ? [{ ...item, original: media.owner.username }] : [];
    });
    return { items, more: rows.length > size, offset: offset + size };
  }
  let query = createClient()
    .from("media")
    .select(
      "id,media_type,storage_path,thumbnail_path,carousel_items,title,description,duration_seconds,tags,like_count,view_count,created_at",
    )
    .eq("owner_id", profile.id);
  query =
    tab === "all"
      ? query.in("media_type", ["image", "video", "carousel"])
      : query.eq("media_type", tab);
  if (sort !== "newest")
    query = query.order(sort === "views" ? "view_count" : "like_count", {
      ascending: false,
      nullsFirst: false,
    });
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + size);
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  const items = rows
    .slice(0, size)
    .map((row) => toPost(row, profile))
    .filter((p) => p !== null);
  return { items, more: rows.length > size, offset: offset + size };
}
