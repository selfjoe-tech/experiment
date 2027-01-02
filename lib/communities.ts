import type { SupabaseClient } from "@supabase/supabase-js";

export type Community = {
  slug: string;
  icon_id: string | null;
  banner_id: string | null;
  name: string;
  description: string;
  rules: string;
  member_count: number;
  flairs: string[];
  restricted: boolean;
  created_at: string;
};
export type CommunityRef = Pick<Community, "slug" | "name" | "icon_id"> & {
  flair: string | null;
  pinned: boolean;
};
export type Role = "owner" | "moderator" | "member" | "banned" | null;
export type Destination = { slug: string; flair: string | null };
export const staff = (role: Role) => role === "owner" || role === "moderator";
export const active = (role: Role) => staff(role) || role === "member";
export const canPost = (role: Role, room: Community) =>
  staff(role) || (!room.restricted && role === "member");
export const roomUrl = (slug: string) => "/communities/" + encodeURIComponent(slug);
export const slugPattern = "^[a-z0-9][a-z0-9_]{2,29}$";

export async function getRoom(db: SupabaseClient, slug: string) {
  if (!new RegExp(slugPattern).test(slug)) return null;
  const [result, auth] = await Promise.all([
    db.from("communities").select("*").eq("slug", slug).maybeSingle<Community>(),
    db.auth.getUser(),
  ]);
  if (result.error) throw result.error;
  if (!result.data) return null;
  const viewer = auth.data.user;
  const viewerId = viewer && !viewer.is_anonymous ? viewer.id : null;
  const membership = viewerId
    ? await db.from("community_members").select("role").eq("slug", slug).eq("user_id", viewerId).maybeSingle()
    : null;
  if (membership?.error) throw membership.error;
  return { room: result.data, viewerId, role: (membership?.data?.role ?? null) as Role };
}

export type Artwork = "icon" | "banner";
export const artSize = { icon: [384, 384], banner: [1920, 320] } as const;
export const artKey = (slug: string, kind: Artwork, id: string) => `communities/${slug}/${kind}/${id}.webp`;
export function artUrl(slug: string, kind: Artwork, id?: string | null) {
  const base = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/$/, "") || "https://media.goongram.com";
  return id ? base + "/" + artKey(slug, kind, id) : undefined;
}
