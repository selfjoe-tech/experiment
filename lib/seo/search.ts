import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { buildCatalog, type Topic, type Demand, type Video } from "./topics";

export async function readDemand(): Promise<Demand[]> {
  const { data, error } = await getSupabaseAdmin().rpc("gg_search_totals");
  if (error) throw new Error("Search totals unavailable");
  return data ?? [];
}

async function loadCatalog() {
  // Query with anonymous permissions. Never mix a viewer's session with the shared catalog.
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
  async function pageAll<T>(table: string, fields: string) {
    const rows: T[] = [];
    let before: number | undefined;
    while (true) {
      let request = db
        .from(table)
        .select(fields)
        .order("id", { ascending: false })
        .limit(400);
      if (table === "public_seo_media")
        request = request.eq("media_type", "video");
      if (before !== undefined) request = request.lt("id", before);
      const { data, error } = await request;
      if (error) throw new Error("Public search temporarily unavailable");
      rows.push(...(data as unknown as T[]));
      if (data.length < 400) return rows;
      before = Number((data.at(-1) as unknown as { id: number }).id);
    }
  }
  const [tags, videos, demand] = await Promise.all([
    pageAll<Topic>("public_seo_tags", "id,label,slug"),
    pageAll<Video>(
      "public_seo_media",
      "id,title,description,tags,username,public_video_id,thumbnail_path,duration_seconds",
    ),
    readDemand().catch(() => [] as Demand[]),
  ]);
  return buildCatalog(tags, videos, demand);
}
// Coalesce requests on each warm server without persisting any visitor search.
let current: ReturnType<typeof loadCatalog> | undefined;
let expires = 0;
export const getCatalog = cache(async () => {
  if (!current || Date.now() >= expires) {
    expires = Date.now() + 60000;
    current = loadCatalog().catch((e) => {
      current = undefined;
      throw e;
    });
  }
  return current;
});
