"use client";
import { createClient } from "@/lib/supabase/client";
import type { PostStats } from "@/lib/randomFeed";

export async function setRepost(id: number, viewer: string, enabled: boolean) {
  const db = createClient();
  const row = { user_id: viewer, media_id: id };
  const posts = db.from("media_reposts");
  const { error } = await (enabled
    ? posts.insert(row)
    : posts.delete().match(row));
  if (error && !(enabled && error.code === "23505"))
    throw Error("Could not update repost");
}
export async function recordPostShare(id: number, viewer: string) {
  const { error } = await createClient()
    .from("media_shares")
    .insert({ user_id: viewer, media_id: id });
  return !error;
}
export async function postStats(id: number): Promise<PostStats | null> {
  const { data, error } = await createClient().rpc("post_stats_v1", {
    post_id: id,
  });
  return error ? null : data;
}
