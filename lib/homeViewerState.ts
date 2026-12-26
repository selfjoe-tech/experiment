import type { SupabaseClient } from "@supabase/supabase-js";

// Use the authenticated viewer already resolved for the page. Do not run
// getUser and two more network requests inside each individual card.
export async function homeViewerState(db: SupabaseClient, viewer: string | null,
  ids: number[], owners: (string | null | undefined)[]) {
  const liked = new Set<number>(), saved = new Set<number>(), following = new Set<string>();
  const creators = [...new Set(owners.filter((id): id is string => !!id && id !== viewer))];
  if (viewer && ids.length) {
    const [likes, bookmarks, follows] = await Promise.all([
      db.from("media_likes").select("media_id").eq("user_id", viewer).in("media_id", ids),
      db.from("media_bookmarks").select("media_id").eq("user_id", viewer).in("media_id", ids),
      creators.length
        ? db.from("follows").select("followee_id").eq("follower_id", viewer).in("followee_id", creators)
        : {data: []},
    ]);
    for (const row of likes.data ?? []) liked.add(Number(row.media_id));
    for (const row of bookmarks.data ?? []) saved.add(Number(row.media_id));
    for (const row of follows.data ?? []) following.add(row.followee_id);
  }
  return (id: number, owner?: string | null) => ({
    likedByMe: liked.has(id), bookmarkedByMe: saved.has(id), followedByMe: !!owner && following.has(owner),
  });
}
