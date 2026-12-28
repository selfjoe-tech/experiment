"use client";

import { homeViewerState } from "@/lib/homeViewerState";
import { createClient } from "@/lib/supabase/client";
import { getUserPreferencesFromCookies } from "@/lib/actions/auth";
import { archiveCutoff, loadCandidatePools, newestUnseen } from "@/lib/feedCandidates";
import { rankHome, HOME_CONFIG, type HomeRotation } from "@/lib/homeRanking";
import { loadHomeAffinity } from "@/lib/homeAffinityQuery";
import { readInterests } from "@/lib/client/homeInterests";
import { parseCarouselItems, type CarouselItem } from "@/lib/carousels";
import { normalizePreferences } from "@/lib/actions/mediaFeed";

const supabase = createClient();

export type HomeFeedMode = "forYou" | "following";

export type HomePost = {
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
  page: number;
  limit?: number;
  excludeIds?: number[];
  rotation?: HomeRotation;
}): Promise<HomePost[]> {
  const { mode, page, limit = 8, excludeIds = [], rotation } = options;
  const userId = await viewerId();

  if (mode === "following" && !userId) return [];

  const baseQuery = () => supabase
    .from("media")
    .select(`
      id, media_type, storage_path, thumbnail_path, carousel_items, title, description, created_at,
      width, height, duration_seconds, like_count, view_count, tags, audience,
      owner:profiles!media_owner_id_fkey (
        id, username, avatar_url, verified
      )
    `)
    .in("media_type", ["image", "video", "carousel"])
    .not("storage_path", "is", null);

  let query = baseQuery();
  let preferences: string[] = [];
  if (mode === "following") {
    const { data: follows, error: followError } = await supabase
      .from("follows")
      .select("followee_id")
      .eq("follower_id", userId!);
    if (followError) throw new Error(followError.message);

    const ids = (follows ?? []).map((item) => item.followee_id as string);
    if (!ids.length) return [];
    query = query.in("owner_id", ids);
  } else {
    // Reuse the same audience preferences as the original reels feed.
    {
      try {
        preferences = normalizePreferences(
          await getUserPreferencesFromCookies()
        );
      } catch {
        preferences = [];
      }
    }

    if (!preferences.length) preferences = ["straight"];
    query = preferences.length === 1
      ? query.eq("audience", preferences[0])
      : query.in("audience", preferences);
  }

  let data;
  if (mode === "following") {
    const result = await query.order("created_at", { ascending: false })
      .order("id", { ascending: false }).range(page * limit, page * limit + limit - 1);
    if (result.error) throw new Error(result.error.message);
    data = result.data;
  } else {
    const eligible = () => {
      const q = preferences.length === 1 ? baseQuery().eq("audience", preferences[0])
        : baseQuery().in("audience", preferences);
      return excludeIds.length ? q.not("id", "in", `(${excludeIds.join(",")})`) : q;
    };
    const affinity = await loadHomeAffinity(supabase,userId,readInterests(userId));
    const cutoff=new Date(Date.now()-HOME_CONFIG.maxAgeDays*86400000).toISOString();
    const queries=[
      newestUnseen(rotation?.recentIds ?? [], limit, HOME_CONFIG.recentPool, (skip,size) => {
        const q = eligible();
        return (skip.length ? q.not("id","in","("+skip.join(",")+")") : q)
          .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(size);
      }, excludeIds),
      eligible().gte("created_at",cutoff).order("like_count",{ascending:false,nullsFirst:false}).limit(14),
      eligible().in("media_type",["image","carousel"]).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(18),
      eligible().order("view_count",{ascending:true,nullsFirst:true}).order("id",{ascending:false}).limit(HOME_CONFIG.discoveryPool),
      eligible().lt("created_at",archiveCutoff()).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(HOME_CONFIG.olderPool),
      eligible().lt("created_at",archiveCutoff()).order("like_count",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).limit(HOME_CONFIG.olderPool)];
    if(affinity.topTags.length)queries.push(eligible().gte("created_at",cutoff).overlaps("tags",affinity.topTags).order("created_at",{ascending:false}).limit(HOME_CONFIG.affinityPool));
    if(affinity.topCreators.length)queries.push(eligible().gte("created_at",cutoff).in("owner_id",affinity.topCreators).order("created_at",{ascending:false}).limit(HOME_CONFIG.affinityPool));
    const pools = await loadCandidatePools(queries, pivot =>
      eligible().lt("created_at",archiveCutoff()).lte("id",pivot)
        .order("id",{ascending:false}).limit(HOME_CONFIG.olderPool)
    );
    if(pools[0].error)throw new Error(pools[0].error.message);
    const candidates=pools.flatMap(r=>r.error?[]:r.data||[]).filter(r=>r.media_type!=="carousel"||parseCarouselItems(r.carousel_items).length>1);
    data=rankHome(candidates,limit,affinity,Date.now(),Math.random,{...rotation,offset:excludeIds.length});
  }

  const rows = (data ?? []) as unknown as Array<{
    id: number;
    media_type: string;
    carousel_items: unknown;
    storage_path: string;
    thumbnail_path: string | null;
    title: string | null;
    description: string | null;
    created_at: string;
    width: number | null;
    height: number | null;
    duration_seconds: number | null;
    like_count: number | null;
    view_count: number | null;
    tags: string[] | null;
    owner: {
      id: string;
      username: string | null;
      avatar_url: string | null;
      verified: boolean | null;
    } | null;
  }>;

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
      ...flags(Number(row.id), row.owner?.id),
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
