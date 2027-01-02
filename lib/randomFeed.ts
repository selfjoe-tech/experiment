import type { SupabaseClient } from "@supabase/supabase-js";

export type PostStats = {comments:number; reposts:number; reposted:boolean; shares:number};
type FeedRows = Array<{
  id: number;
  media_type: string;
  community?: import("@/lib/communities").CommunityRef | null;
  stats?: PostStats;
  reposted_by?: string | null;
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

export async function randomFeed(
  db: SupabaseClient,
  audiences: string[],
  following: boolean,
  videosOnly: boolean,
  excludeIds: number[],
  limit: number,
): Promise<FeedRows> {
  const { data, error } = await db.rpc("random_feed_v1", {
    audiences,
    following_only: following,
    videos_only: videosOnly,
    seen: excludeIds,
    batch_size: limit,
  });
  if (error) throw new Error(error.message);
  return data ?? [];
}
