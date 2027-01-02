"use client";

import { homeViewerState } from "@/lib/homeViewerState";
import { createClient } from "@/lib/supabase/client";
import { getUserPreferencesFromCookies } from "@/lib/actions/auth";
import { randomFeed, type PostStats } from "@/lib/randomFeed";
import { parseCarouselItems, type CarouselItem } from "@/lib/carousels";
import { normalizePreferences } from "@/lib/actions/mediaFeed";

const supabase = createClient();

export type HomeFeedMode = "forYou" | "following";

export type HomePost = {
  stats?: PostStats;
  community?: import("@/lib/communities").CommunityRef | null;
  repostedBy?: string | null;
  id: number;
  type: "video" | "image" | "carousel";
  carouselItems?: CarouselItem[];
  src: string;
  poster?: string | null;
  title: string;
  description: string;
  username: string;
  avatar: string;
  ownerId: string | null;
  verified: boolean;
  likes: number;
  views: number;
  likedByMe: boolean;
  bookmarkedByMe?: boolean;
  followedByMe?: boolean;
  createdAt: string;
  /** Original uploaded video duration, not the 30-second Home feed preview. */
  durationSeconds: number | null;
  hashtags: string[];
  width: number | null;
  height: number | null;
};

export type SuggestedCreator = {
  id: string;
  username: string;
  avatar: string;
  verified: boolean;
  followerCount: number;
};

async function viewerId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function publicMediaUrl(path: string): string {
  if (/^https:\/\//i.test(path)) return path;
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
}

export async function fetchHomeFeedBatch(options: {
  mode: HomeFeedMode;
  limit?: number;
  excludeIds?: number[];
}): Promise<HomePost[]> {
  const { mode, limit = 8, excludeIds = [] } = options;
  const userId = await viewerId();

  if (mode === "following" && !userId) return [];

  let preferences: string[] = [];
  if (mode !== "following") {
    try {
      preferences = normalizePreferences(await getUserPreferencesFromCookies());
    } catch {
      preferences = [];
    }
    if (!preferences.length) preferences = ["straight"];
  }
  const rows = await randomFeed(supabase, preferences, mode === "following", false, excludeIds, limit);

  const flags = await homeViewerState(supabase, userId, rows.map(row => Number(row.id)),
    rows.map(row => row.owner?.id));

  return rows
    .filter((row) => row.storage_path && (row.media_type === "image" || row.media_type === "video" || (row.media_type === "carousel" && parseCarouselItems(row.carousel_items).length>1)))
    .map((row) => ({
      id: Number(row.id),
      type: row.media_type as HomePost["type"],
      carouselItems: row.media_type==="carousel"?parseCarouselItems(row.carousel_items):undefined,
      src: publicMediaUrl(row.storage_path),
      poster: row.thumbnail_path ? publicMediaUrl(row.thumbnail_path) : null,
      title: row.title ?? "",
      description: row.description ?? "",
      username: row.owner?.username ?? "unknown",
      avatar: row.owner?.avatar_url || "/avatar-placeholder.png",
      ownerId: row.owner?.id ?? null,
      verified: Boolean(row.owner?.verified),
      likes: Number(row.like_count ?? 0),
      views: Number(row.view_count ?? 0),
      community:row.community, stats:row.stats, repostedBy:row.reposted_by, ...flags(Number(row.id), row.owner?.id),
      createdAt: row.created_at,
      durationSeconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
      hashtags: row.tags ?? [],
      width: row.width,
      height: row.height,
    }));
}

export async function fetchSuggestedCreators(verifiedFirst = false): Promise<SuggestedCreator[]> {
  const userId = await viewerId();

  const query = supabase
    .from("profiles")
    .select("id, username, avatar_url, verified, follower_count")
    .not("username", "is", null);
  if (verifiedFirst) query.order("verified", { ascending: false, nullsFirst: false });
  const {data,error} = await query
    .order("follower_count", { ascending: false, nullsFirst: false })
    .limit(40);
  if (error) throw new Error(error.message);

  const followed = new Set<string>();
  if (userId) {
    const { data: follows } = await supabase
      .from("follows")
      .select("followee_id")
      .eq("follower_id", userId);
    (follows ?? []).forEach((row) => followed.add(row.followee_id));
  }

  return (data ?? [])
    .filter((p) => p.id !== userId && !followed.has(p.id) && Boolean(p.username))
    .slice(0, 10)
    .map((p) => ({
      id: p.id,
      username: p.username!,
      avatar: p.avatar_url || "/avatar-placeholder.png",
      verified: Boolean(p.verified),
      followerCount: Number(p.follower_count ?? 0),
    }));
}


export async function fetchHomePostById(id: number): Promise<HomePost | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const userId = await viewerId();
  const { data: row, error } = await supabase
    .from("media")
    .select(`
      id, media_type, storage_path, thumbnail_path, carousel_items, title, description, created_at,
      width, height, duration_seconds, like_count, view_count, tags,
      owner:profiles!media_owner_id_fkey (
        id, username, avatar_url, verified
      )
    `)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row || !row.storage_path || (row.media_type !== "image" && row.media_type !== "video" && !(row.media_type==="carousel"&&parseCarouselItems(row.carousel_items).length>1))) return null;

  let likedByMe = false;
  if (userId) {
    const { data } = await supabase.from("media_likes").select("media_id")
      .eq("media_id", id).eq("user_id", userId).maybeSingle();
    likedByMe = Boolean(data);
  }
  const owner = Array.isArray(row.owner) ? row.owner[0] : row.owner;
  return {
    id: Number(row.id),
    type: row.media_type as HomePost["type"],
      carouselItems: row.media_type==="carousel"?parseCarouselItems(row.carousel_items):undefined,
    src: publicMediaUrl(row.storage_path),
    poster: row.thumbnail_path ? publicMediaUrl(row.thumbnail_path) : null,
    title: row.title ?? "",
    description: row.description ?? "",
    username: owner?.username ?? "unknown",
    avatar: owner?.avatar_url ?? "/avatar-placeholder.png",
    ownerId: owner?.id ?? null,
    verified: Boolean(owner?.verified),
    likes: Number(row.like_count ?? 0),
    views: Number(row.view_count ?? 0),
    likedByMe,
    createdAt: row.created_at,
    durationSeconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
    hashtags: row.tags ?? [],
    width: row.width,
    height: row.height,
  };
}
