// lib/actions/mediaFeed.ts
"use client";

import { archiveCutoff, loadCandidatePools, newestUnseen } from "@/lib/feedCandidates";
import { readRotation } from "@/lib/homeRotation";
import { rankFeed, type Affinity } from "@/lib/feedRanking";
import { rankHome } from "@/lib/homeRanking";
import { loadHomeAffinity } from "@/lib/homeAffinityQuery";
import { readInterests } from "@/lib/client/homeInterests";
import { createClient } from "@/lib/supabase/client";

const supabase = createClient();

async function getCurrentUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}
import type { Video } from "@/app/components/feed/types";
import { getUserPreferencesFromCookies } from "./auth";

const MEDIA_BUCKET = "media";

const ALLOWED_PREFERENCES = [
  "straight",
  "gay",
  "bisexual",
  "trans",
  "lesbian",
  "animated",
] as const;

type Preference = (typeof ALLOWED_PREFERENCES)[number];


export async function fetchRandomAdForFeed(): Promise<Video | null> {
  const { data, error } = await supabase.rpc("get_active_ads_for_feed", {
    p_media_type: "video",
    p_limit: 10,
  });

  if (error) {
    console.error("fetchRandomAdForFeed RPC error", error);
    return null;
  }

  const picked = data?.[0];
  if (!picked?.storage_path) return null;

  const src = buildPublicUrl(picked.storage_path);
  if (!src) return null;

  return {
    id: String(picked.id),
    mediaId: picked.id,
    src,
    title: "",
    description: "",
    username: picked.owner_username ?? "Sponsored",
    avatar: picked.owner_avatar_url ?? "/avatar-placeholder.png",
    likes: picked.like_count ?? 0,
    views: picked.view_count ?? 0,
    hashtags: [],
    verified: Boolean(picked.owner_verified),
    _isAd: true,
    _adLandingUrl: picked.landing_url ?? null,
    _adId: picked.id,
  };
}

export function normalizePreferences(raw: string[] | null | undefined): Preference[] {
  if (!raw || !raw.length) return [];

  const lower = raw
    .map((p) => p.toLowerCase().trim())
    .filter(Boolean);

  const dedup = Array.from(new Set(lower));

  return ALLOWED_PREFERENCES.filter((pref) => dedup.includes(pref));
}


async function getEffectivePreferences(): Promise<Preference[]> {
  try {
    const cookiePrefs = await getUserPreferencesFromCookies();
    const normalized = normalizePreferences(cookiePrefs ?? []);
    if (normalized.length) return normalized;
  } catch (err) {
    console.error("getEffectivePreferences error", err);
  }
  return ["straight"];
}



export function buildPublicUrl(path: string): string {
  // R2-backed uploads persist a complete HTTPS URL instead of a Storage key.
  if (/^https:\/\//i.test(path)) return path;
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Fetch a batch of "trending" videos.
 * For now: newest first, filtered by media_type=video,
 * and excluding any IDs we've already shown this session.
 */
export async function fetchTrendingVideosBatch(opts: {
  limit: number;
  excludeIds?: number[];
  affinity?: Affinity;
  mixSeed?: number;
}): Promise<Video[]> {
  const { limit, excludeIds = [], affinity = {} } = opts;
  const preferences = await getEffectivePreferences();
  const poolSize = Math.max(28, limit * 10);
  const baseQuery = () => {
    let q = supabase.from("media").select(`
      id, owner_id, storage_path, title, description, like_count, view_count, created_at, tags,
      owner:profiles!media_owner_id_fkey(id, username, avatar_url, verified)
    `).eq("media_type", "video").not("storage_path", "is", null);
    q = preferences.length === 1 ? q.eq("audience", preferences[0]) : q.in("audience", preferences);
    if (excludeIds.length) q = q.not("id", "in", `(${excludeIds.join(",")})`);
    return q;
  };
  const recentIds = readRotation();
  const requests = [
    newestUnseen(recentIds, limit, poolSize, (skip,size) => {
      const q = baseQuery();
      return (skip.length ? q.not("id","in","("+skip.join(",")+")") : q)
        .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(size);
    }, excludeIds),
    baseQuery().lt("created_at",archiveCutoff()).order("like_count", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).limit(poolSize),
  ];
  if (affinity.tags?.length) requests.push(baseQuery().overlaps("tags", affinity.tags).order("created_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).limit(poolSize));
  if (affinity.creators?.length) requests.push(baseQuery().in("owner_id", affinity.creators).order("created_at", { ascending: false }).limit(poolSize));
  const results = await loadCandidatePools(requests, pivot =>
    baseQuery().lt("created_at",archiveCutoff()).lte("id",pivot).order("id",{ascending:false}).limit(poolSize)
  );
  for (const result of results.slice(0, 2)) if (result.error) throw new Error(result.error.message);
  return rankFeed(results.flatMap(result => result.error ? [] : result.data ?? []), limit, affinity, Math.random, Date.now(), {recentIds,offset:excludeIds.length,mixSeed:opts.mixSeed}).map(row => {
    const owner = Array.isArray(row.owner) ? row.owner[0] : row.owner;
    return {
      id: String(row.id), mediaId: Number(row.id), createdAt: row.created_at, src: buildPublicUrl(row.storage_path),
      title: row.title ?? "", description: row.description ?? "", username: owner?.username ?? "unknown",
      avatar: owner?.avatar_url ?? "/avatar-placeholder.png", likes: Number(row.like_count ?? 0),
      views: Number(row.view_count ?? 0), hashtags: row.tags ?? [], verified: Boolean(owner?.verified),
      ownerId: owner?.id,
    } satisfies Video;
  });
}

/**
 * Record a view for a video.
 * This just inserts into media_views; your trigger bumps media.view_count.
 */
export async function registerView(mediaId: number): Promise<void> {
  try {
    const { error } = await supabase.rpc("increment_media_view_count", {
      p_media_id: mediaId,
    });

    if (error) {
      console.error("registerView rpc error", error);
    }
  } catch (err) {
    console.error("registerView thrown error", err);
  }
}

/**
 * Toggle like for current user.
 * Inserts/deletes from media_likes; your trigger updates media.like_count.
 */
export async function toggleMediaLike(
  mediaId: number
): Promise<{ liked: boolean; likeCount: number | null }> {
  const userId = await getCurrentUserId();
  if (!userId) {
    throw new Error("You must be logged in to like media.");
  }

  // Does a like already exist?
  const { data: existing, error: existingError } = await supabase
    .from("media_likes")
    .select("media_id")
    .eq("media_id", mediaId)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingError && existingError.code !== "PGRST116") {
    // PGRST116 = no rows
    console.error("toggleMediaLike existingError", existingError);
    throw new Error(existingError.message);
  }

  let liked: boolean;

  if (existing) {
    // Unlike
    const { error: delError } = await supabase
      .from("media_likes")
      .delete()
      .eq("media_id", mediaId)
      .eq("user_id", userId);

    if (delError) {
      console.error("toggleMediaLike delete error", delError);
      throw new Error(delError.message);
    }
    liked = false;
  } else {
    // Like
    const { error: insError } = await supabase
      .from("media_likes")
      .insert({ media_id: mediaId, user_id: userId });

    if (insError) {
      console.error("toggleMediaLike insert error", insError);
      throw new Error(insError.message);
    }
    liked = true;
  }

  // Fetch the updated like_count
  const { data: mediaRow, error: mediaError } = await supabase
    .from("media")
    .select("like_count")
    .eq("id", mediaId)
    .single();

  if (mediaError) {
    console.error("toggleMediaLike mediaError", mediaError);
    return { liked, likeCount: null };
  }

  return {
    liked,
    likeCount: mediaRow.like_count as number,
  };
}

export async function fetchVideoForEmbed(
  mediaId: number
): Promise<Video | null> {
  const { data, error } = await supabase
    .from("media")
    .select(
      `
      id,
      storage_path,
      title,
      description,
      like_count,
      view_count,
      created_at,
      tags,
      owner:profiles!media_owner_id_fkey (
        id,
        username,
        avatar_url,
        verified
      )
    `
    )
    .eq("media_type", "video")
    .eq("id", mediaId)
    .single();

  if (error) {
    console.error("fetchVideoForEmbed error", error);
    return null;
  }
  if (!data) return null;

  const publicUrl = buildPublicUrl(data.storage_path);
  const tags: string[] = data.tags ?? [];

  return {
    id: String(data.id),
    mediaId: data.id as number,
    createdAt: data.created_at,
    src: publicUrl,
    title: data.title,
    description: data.description ?? "",
    username: data.owner?.username ?? "unknown",
    avatar: data.owner?.avatar_url ?? "/avatar-placeholder.png",
    likes: data.like_count ?? 0,
    views: data.view_count ?? 0,
    hashtags: tags,
    verified: data.owner?.verified

  } satisfies Video;
}

export async function fetchVideoById(mediaId: number): Promise<Video | null> {
  const { data, error } = await supabase
    .from("media")
    .select(
      `
      id,
      storage_path,
      title,
      description,
      like_count,
      view_count,
      created_at,
      tags,
      owner:profiles!media_owner_id_fkey (
        id,
        username,
        avatar_url,
        verified
      )
    `
    )
    .eq("media_type", "video")
    .eq("id", mediaId)
    .single();

  if (error) {
    console.error("fetchVideoById error", error);
    return null;
  }
  if (!data) return null;

  const publicUrl = buildPublicUrl(data.storage_path);
  const tags: string[] = data.tags ?? [];

  return {
    id: String(data.id),
    mediaId: data.id as number,
    createdAt: data.created_at,
    src: publicUrl,
    title: data.title,
    description: data.description ?? "",
    username: data.owner?.username ?? "unknown",
    avatar: data.owner?.avatar_url ?? "/avatar-placeholder.png",
    likes: data.like_count ?? 0,
    views: data.view_count ?? 0,
    ownerId: data.owner?.id,
    verified: data.owner?.verified,
    hashtags: tags,
  } satisfies Video;
}

function slugToLabel(slug: string): string {
  const decoded = decodeURIComponent(slug);
  return decoded
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export async function fetchVideosByTagBatch(opts: {
  slug: string; // e.g. "gaming-fever"
  limit: number;
  excludeIds?: number[];
}): Promise<Video[]> {
  const { slug, limit, excludeIds = [] } = opts;
  const label = slugToLabel(slug); // e.g. "Gaming Fever"

  let query = supabase
    .from("media")
    .select(
      `
      id,
      storage_path,
      title,
      description,
      like_count,
      view_count,
      created_at,
      tags,
      owner:profiles!media_owner_id_fkey (
        id,
        username,
        avatar_url,
        verified
      )
    `
    )
    .eq("media_type", "video")
    // media.tags is text[] of labels, e.g. ["Gaming Fever", "Fresh Stuff"]
    .contains("tags", [label]);

  if (excludeIds.length > 0) {
    query = query.not("id", "in", `(${excludeIds.join(",")})`);
  }

  // trending-ish: views first, then recency
  query = query
    .order("view_count", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  const { data, error } = await query;

  if (error) {
    console.error("fetchVideosByTagBatch error", error);
    throw new Error(error.message || "Failed to fetch tagged videos");
  }

  if (!data || data.length === 0) return [];

  return (data as any[]).map((row) => {
    const publicUrl = buildPublicUrl(row.storage_path);
    const tags: string[] = row.tags ?? [];

    return {
      id: String(row.id),
      mediaId: row.id as number,
      createdAt: row.created_at,
      src: publicUrl,
      title: row.title,
      description: row.description ?? "",
      username: row.owner?.username ?? "unknown",
      avatar: row.owner?.avatar_url ?? "/avatar-placeholder.png",
      likes: row.like_count ?? 0,
      views: row.view_count ?? 0,
      hashtags: tags,
      verified: row.owner?.verified,

    } satisfies Video;
  });
}

// Images

export type ImageMedia = {
  id: string;
  createdAt?: string | null;
  mediaId: number;
  src: string;
  title: string;
  description: string;
  username: string;
  avatar: string;
  likes: number;
  views: number;
  hashtags: string[];
  ownerId?: string;
  likedByMe?: boolean;
  verifed?: boolean;
};

export async function fetchImageById(
  mediaId: number
): Promise<ImageMedia | null> {
  if (!mediaId || Number.isNaN(mediaId)) return null;

  const { data, error } = await supabase
    .from("media")
    .select(
      `
      id,
      storage_path,
      title,
      description,
      like_count,
      view_count,
      created_at,
      tags,
      owner:profiles!media_owner_id_fkey (
        id,
        username,
        avatar_url,
        verified
      )
    `
    )
    .eq("id", mediaId)
    .eq("media_type", "image")
    .single();

  if (error) {
    console.error("fetchImageById error", error);
    return null;
  }

  if (!data) return null;

  const publicUrl = buildPublicUrl(data.storage_path);
  if (!publicUrl) return null;

  const tags: string[] = data.tags ?? [];

  const userId = await getCurrentUserId();

  let likedByMe: boolean | undefined = undefined;
  if (userId) {
    const { data: likeRow, error: likeError } = await supabase
      .from("media_likes")
      .select("id")
      .eq("media_id", mediaId)
      .eq("user_id", userId)
      .maybeSingle();

    if (!likeError) {
      likedByMe = !!likeRow;
    }
  }

  return {
    id: String(data.id),
    mediaId: data.id as number,
    createdAt: data.created_at,
    src: publicUrl,
    title: data.title ?? "",
    description: data.description ?? "",
    username: data.owner?.username ?? "unknown",
    avatar: data.owner?.avatar_url ?? "/avatar-placeholder.png",
    likes: data.like_count ?? 0,
    views: data.view_count ?? 0,
    hashtags: tags,
    ownerId: data.owner?.id ?? undefined,
    likedByMe,
    verified: data.owner?.verified,

  };
}

type ForYouParams = { mixSeed?: number; limit: number; excludeIds?: number[] };

/** Chronological feed from creators the current user actually follows. */
export async function fetchFollowingVideosBatch({ limit, excludeIds = [] }: ForYouParams): Promise<Video[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  const follows = await supabase.from("follows").select("followee_id").eq("follower_id", userId);
  if (follows.error) throw new Error(follows.error.message);
  const ids = (follows.data ?? []).map(row => row.followee_id).filter(Boolean);
  if (!ids.length) return [];
  const size = Math.max(1, Math.min(20, Math.floor(limit)));
  let query = supabase.from("media").select(`id, owner_id, storage_path, title, description, like_count, view_count, created_at, tags, owner:profiles!media_owner_id_fkey(id,username,avatar_url,verified)`)
    .eq("media_type","video").not("storage_path","is",null).in("owner_id",ids);
  const safeIds = excludeIds.filter(id=>Number.isSafeInteger(id)&&id>0);
  if(safeIds.length) query=query.not("id","in",`(${safeIds.join(",")})`);
  const { data,error }=await query.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(size);
  if (error) throw new Error(error.message);
  const excluded = new Set(excludeIds);
  return (data ?? []).filter(row => !excluded.has(Number(row.id))).map(row => {
    const owner = Array.isArray(row.owner) ? row.owner[0] : row.owner;
    return { id:String(row.id), mediaId:Number(row.id),createdAt:row.created_at,src:buildPublicUrl(row.storage_path),title:row.title??"",description:row.description??"",username:owner?.username??"unknown",avatar:owner?.avatar_url??"/avatar-placeholder.png",likes:Number(row.like_count??0),views:Number(row.view_count??0),hashtags:row.tags??[],verified:Boolean(owner?.verified),ownerId:owner?.id } satisfies Video;
  });
}

export async function fetchForYouVideosBatch({ limit, mixSeed, excludeIds = [] }: ForYouParams): Promise<Video[]> {
  const userId = await getCurrentUserId();
  if (!userId) return fetchTrendingVideosBatch({ limit, mixSeed, excludeIds });
  const [profile, follows] = await Promise.all([
    supabase.from("profiles").select("recs").eq("id", userId).maybeSingle(),
    supabase.from("follows").select("followee_id").eq("follower_id", userId),
  ]);
  return fetchTrendingVideosBatch({
    limit, mixSeed, excludeIds,
    affinity: {
      tags: (profile.data?.recs ?? []).filter(Boolean).slice(0, 30),
      creators: (follows.data ?? []).map(row => row.followee_id as string).slice(0, 100),
    },
  });
}

// lib/actions/mediaFeed.ts
export async function registerAdView(adId: string): Promise<void> {
  try {
    const { error } = await supabase.rpc("increment_ad_view_count", {
      p_ad_id: adId,
    });
    if (error) {
      console.error("registerAdView rpc error", error);
    }
  } catch (err) {
    console.error("registerAdView thrown error", err);
  }
}




/**
 * Limited, public video recommendations for the /watch page.
 * Page zero is the initial six, page one is the final six.
 */
export async function fetchWatchSuggestions(options: {
  excludeMediaId: number;
  relatedIds?: number[];
  mixSeed?: number;
  excludeIds?: number[];
  page?: number;
  limit?: number;
}): Promise<Video[]> {
  const { excludeMediaId, excludeIds = [], limit = 6 } = options;
  if (!Number.isSafeInteger(excludeMediaId) || excludeMediaId < 0) return [];
  const safeLimit = Math.min(8, Math.max(1, Math.floor(limit)));
  const excluded = [...new Set([excludeMediaId,...excludeIds,...(options.relatedIds ?? [])].filter(id=>Number.isSafeInteger(id)&&id>0))].slice(0,100);
  const [viewer,preferences] = await Promise.all([getCurrentUserId(),getEffectivePreferences()]);
  const session = readInterests(viewer);
  const affinity = await loadHomeAffinity(supabase,viewer,session);
  const baseQuery = () => {
    let q = supabase.from("media").select(`id,owner_id,storage_path,thumbnail_path,duration_seconds,title,description,like_count,view_count,created_at,tags,
      owner:profiles!media_owner_id_fkey(id,username,avatar_url,verified)`)
      .eq("media_type","video").not("storage_path","is",null);
    if(excluded.length)q=q.not("id","in","("+excluded.join(",")+")");
    return preferences.length===1?q.eq("audience",preferences[0]):q.in("audience",preferences);
  };
  const recentIds = readRotation();
  const requests = [
    newestUnseen(recentIds, safeLimit, 60, (skip,size) => {
      const q = baseQuery();
      return (skip.length ? q.not("id","in","("+skip.join(",")+")") : q)
        .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(size);
    }, excluded),
    baseQuery().lt("created_at",archiveCutoff()).order("like_count",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).limit(25),
    baseQuery().order("view_count",{ascending:true,nullsFirst:true}).order("id",{ascending:false}).limit(25),
  ];
  if(affinity.topTags.length)requests.push(baseQuery().overlaps("tags",affinity.topTags).order("created_at",{ascending:false}).limit(35));
  if(affinity.topCreators.length)requests.push(baseQuery().in("owner_id",affinity.topCreators).order("created_at",{ascending:false}).limit(25));
  const results = await loadCandidatePools(requests, pivot =>
    baseQuery().lt("created_at",archiveCutoff()).lte("id",pivot).order("id",{ascending:false}).limit(25)
  );
  if(results[0].error)throw Error("Could not load more videos.");
  const rows=rankHome(results.flatMap(result=>result.error?[]:result.data??[]),safeLimit,affinity,Date.now(),Math.random,{recentIds,offset:excludeIds.length,mixSeed:options.mixSeed});
  return rows.map(row=>{
    const owner=Array.isArray(row.owner)?row.owner[0]:row.owner;
    return {id:String(row.id),mediaId:Number(row.id),src:buildPublicUrl(row.storage_path),
      poster:row.thumbnail_path?buildPublicUrl(row.thumbnail_path):undefined,durationSeconds:row.duration_seconds,
      title:row.title??"",description:row.description??"",username:owner?.username??"unknown",
      avatar:owner?.avatar_url??"/avatar-placeholder.png",ownerId:owner?.id,verified:Boolean(owner?.verified),
      likes:Number(row.like_count??0),views:Number(row.view_count??0),hashtags:row.tags??[],createdAt:row.created_at} satisfies Video;
  });
}
