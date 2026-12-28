import "server-only";

import { cookies } from "next/headers";
import { homeViewerState } from "@/lib/homeViewerState";
import { createClient } from "@/lib/supabase/server";
import { archiveCutoff, loadCandidatePools, newestUnseen } from "@/lib/feedCandidates";
import { rankHome, HOME_CONFIG } from "@/lib/homeRanking";
import { HOME_ROTATION_COOKIE, parseHomeRotation } from "@/lib/homeRotation";
import { loadHomeAffinity } from "@/lib/homeAffinityQuery";
import { parseCarouselItems } from "@/lib/carousels";
import type { HomePost } from "@/lib/actions/homeFeed";

const PAGE_SIZE = 7;
const KNOWN_PREFERENCES = ["straight", "gay", "bisexual", "trans", "lesbian", "animated"] as const;

function normalize(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const values = raw.filter((p): p is string => typeof p === "string").map(p => p.toLowerCase().trim());
  return KNOWN_PREFERENCES.filter(p => values.includes(p));
}

function cookiePreferences(value: string | undefined): string[] {
  if (!value) return [];
  try { return normalize(JSON.parse(value)); }
  catch { return normalize(value.split(",")); }
}

/**
 * Populate visible Home content in the server HTML, rather than waiting for
 * hydration, an auth server action and then the browser database request.
 */
export async function getHomeInitialFeed(): Promise<{
  posts: HomePost[];
  mixSeed: number;
  viewerId: string | null;
} | null> {
  try {
    const db = await createClient();
    const { data: { user } } = await db.auth.getUser();
    const viewerId = user?.id ?? null;
    const store = await cookies();
    const recentIds = parseHomeRotation(store.get(HOME_ROTATION_COOKIE)?.value);
    let preferences: string[] = [];

    if (viewerId) {
      const { data } = await db.from("user_preferences").select("preferences")
        .eq("user_id", viewerId).maybeSingle();
      preferences = normalize(data?.preferences);
    }
    if (!preferences.length) {
      preferences = cookiePreferences(store.get("preferences")?.value);
    }
    if (!preferences.length) preferences = ["straight"];

    const baseQuery = () => db.from("media").select(
      "id,media_type,storage_path,thumbnail_path,carousel_items,title,description,created_at,width,height,duration_seconds,like_count,view_count,tags,owner:profiles!media_owner_id_fkey(id,username,avatar_url,verified)"
    ).in("media_type", ["image", "video", "carousel"])
      .not("storage_path", "is", null);

    const query = () => preferences.length === 1
      ? baseQuery().eq("audience", preferences[0])
      : baseQuery().in("audience", preferences);

    const affinity=await loadHomeAffinity(db,viewerId);
    const cutoff=new Date(Date.now()-HOME_CONFIG.maxAgeDays*86400000).toISOString();
    const queries=[
      newestUnseen(recentIds, PAGE_SIZE, HOME_CONFIG.recentPool, (skip,size) => {
        const q = query();
        return (skip.length ? q.not("id","in","("+skip.join(",")+")") : q)
          .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(size);
      }),
      query().gte("created_at",cutoff).order("like_count",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).limit(14),
      query().in("media_type",["image","carousel"]).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(18),
      query().order("view_count",{ascending:true,nullsFirst:true}).order("id",{ascending:false}).limit(HOME_CONFIG.discoveryPool),
      query().lt("created_at",archiveCutoff()).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(HOME_CONFIG.olderPool),
      query().lt("created_at",archiveCutoff()).order("like_count",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).limit(HOME_CONFIG.olderPool)
    ];
    if(affinity.topTags.length)queries.push(query().gte("created_at",cutoff).overlaps("tags",affinity.topTags).order("created_at",{ascending:false}).limit(HOME_CONFIG.affinityPool));
    if(affinity.topCreators.length)queries.push(query().gte("created_at",cutoff).in("owner_id",affinity.topCreators).order("created_at",{ascending:false}).limit(HOME_CONFIG.affinityPool));
    const pools = await loadCandidatePools(queries, pivot =>
      query().lt("created_at",archiveCutoff()).lte("id",pivot)
        .order("id",{ascending:false}).limit(HOME_CONFIG.olderPool)
    );
    if(pools[0].error)throw pools[0].error;
    const candidates=pools.flatMap(r=>r.error?[]:r.data||[]).filter(r=>r.media_type!=="carousel"||parseCarouselItems(r.carousel_items).length>1);
    const mixSeed=Math.random();
    const rows=rankHome(candidates,PAGE_SIZE,affinity,Date.now(),Math.random,{recentIds,mixSeed});
    const flags = await homeViewerState(db, viewerId, rows.map(r => Number(r.id)),
      rows.map(r => (Array.isArray(r.owner) ? r.owner[0] : r.owner)?.id));

    const publicMediaUrl = (path: string) =>
      /^https:\/\//i.test(path)
        ? path
        : db.storage.from("media").getPublicUrl(path).data.publicUrl;

    return {
      viewerId, mixSeed,
      posts: rows.filter(r => r.storage_path && (r.media_type!=="carousel"||parseCarouselItems(r.carousel_items).length>1)).map(row => {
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
          avatar: owner?.avatar_url || "/avatar-placeholder.png",
          ownerId: owner?.id ?? null,
          verified: Boolean(owner?.verified),
          likes: Number(row.like_count ?? 0),
          views: Number(row.view_count ?? 0),
          ...flags(Number(row.id), owner?.id),
          createdAt: row.created_at,
          durationSeconds: row.duration_seconds === null ? null : Number(row.duration_seconds),
          hashtags: row.tags ?? [],
          width: row.width,
          height: row.height,
        } satisfies HomePost;
      }),
    };
  } catch (error) {
    console.error("[home] Initial feed unavailable; falling back to client loading", error);
    return null;
  }
}
