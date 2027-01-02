import "server-only";

import { cookies } from "next/headers";
import { homeViewerState } from "@/lib/homeViewerState";
import { createClient } from "@/lib/supabase/server";
import { randomFeed } from "@/lib/randomFeed";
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
  viewerId: string | null;
} | null> {
  try {
    const db = await createClient();
    const { data: { user } } = await db.auth.getUser();
    const viewerId = user?.id ?? null;
    const store = await cookies();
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

    const rows = await randomFeed(db, preferences, false, false, [], PAGE_SIZE);
    const flags = await homeViewerState(db, viewerId, rows.map(r => Number(r.id)),
      rows.map(r => r.owner?.id));

    const publicMediaUrl = (path: string) =>
      /^https:\/\//i.test(path)
        ? path
        : db.storage.from("media").getPublicUrl(path).data.publicUrl;

    return {
      viewerId,
      posts: rows.filter(r => r.storage_path && (r.media_type!=="carousel"||parseCarouselItems(r.carousel_items).length>1)).map(row => {
        const owner = row.owner;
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
          community:row.community, stats:row.stats, repostedBy:row.reposted_by, ...flags(Number(row.id), owner?.id),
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
