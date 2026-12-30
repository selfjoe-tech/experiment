"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/server/requireAdmin";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { putR2Object, r2PublicUrl } from "@/lib/server/r2";
import { socials, socialUrl, websiteUrl } from "@/lib/profileSocials";
import { PROVIDER_KEYS } from "@/app/components/verify/providers";
import { consoleThread, openThread } from "@/lib/server/consoleThread";
import { encryptAccountMessage } from "@/services/private-messaging/crypto.mjs";

const reserved = new Set(
  "about admin ads api app auth carousel cookies copyright creators download earn embed explore history image images indexnow inventory leaderboard liked monetization post preferences privacy reels rewards saved sitemap store stories terms trending upload verify videos watch watermark messages login signup".split(
    " ",
  ),
);

export async function createAccount(value: string) {
  await requireAdmin();
  const handle = value.trim().toLowerCase().replace(/^@/, "");
  if (
    !/^[a-z0-9._]{1,30}$/.test(handle) ||
    /^\.+$/.test(handle) ||
    reserved.has(handle) ||
    /\.(js|css|png|gif|jpeg|jpg|webp|svg|ico)$/.test(handle)
  )
    return { error: "Choose an available username with 1–30 letters, numbers, underscores or dots." };
  const { data, error } = await getSupabaseAdmin().rpc("console_create_account", { handle });
  if (error)
    return { error: error.code === "23505" ? "That username is taken." : "Could not create this account." };
  revalidatePath("/admin/accounts");
  revalidatePath("/admin/publish");
  return { id: String(data) };
}

export async function saveAccount(owner: string, form: FormData) {
  await requireAdmin();
  const db = getSupabaseAdmin();
  const { data } = await db.from("console_accounts").select("owner_id").eq("owner_id", owner).single();
  if (!data) return { error: "Managed account unavailable." };
  const links: Record<string, string> = {};
  const website = String(form.get("website") ?? "").trim();
  if (website) {
    const url = websiteUrl(website);
    if (!url) return { error: "Enter a valid website address, such as example.com." };
    links.website = url;
  }
  for (const key of [...PROVIDER_KEYS, ...socials.map((s) => s.key)]) {
    const raw = String(form.get(key) ?? "").trim();
    if (!raw) continue;
    try {
      const social = socials.some((s) => s.key === key);
      const url = new URL(social ? socialUrl(key, raw) : raw);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href.length > 2048)
        throw Error();
      links[key] = url.href;
    } catch {
      return { error: "Check the " + key + " link." };
    }
  }
  const bio = String(form.get("bio") ?? "").trim();
  if (bio.length > 500) return { error: "Limit your bio to 500 characters." };
  const file = form.get("avatar");
  let avatar: string | null | undefined;
  if (file instanceof File && file.size) {
    if (file.size > 750000 || file.type !== "image/jpeg") return { error: "Choose a smaller photo." };
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return { error: "Invalid profile photo." };
    const path = "avatars/" + owner + "/" + crypto.randomUUID() + ".jpg";
    await putR2Object(path, bytes, file.type);
    avatar = r2PublicUrl(path);
  } else if (form.has("remove")) avatar = null;
  const { error, data: profile } = await db
    .from("profiles")
    .update({ bio, links, avatar_url: avatar })
    .eq("id", owner)
    .is("email", null)
    .select("username")
    .single();
  if (error) return { error: "Could not update profile." };
  revalidatePath("/" + profile.username);
  revalidatePath("/admin/accounts");
  return { ok: true };
}

export async function inbox(offset: number) {
  await requireAdmin();
  const { data, error } = await getSupabaseAdmin().rpc("console_inbox", { skip_count: offset });
  if (error) throw Error("Inbox unavailable");
  return data as {
    id: string;
    owner_id: string;
    username: string;
    status: string;
    unread: boolean;
    updated_at: string;
  }[];
}
export async function messages(owner: string, room: string, before?: number) {
  await requireAdmin();
  const { items, peer, key } = await openThread(owner, room, before);
  const rows = await Promise.all(
    items.map(async (row) => {
      const summary = { seq: row.seq, mine: row.sender === owner, time: row.created_at };
      if (row.unsent_at) return { ...summary, text: "Message unsent", photos: 0 };
      try {
        if (row.sender !== owner && row.sender !== peer) throw Error();
        const { decryptAccountMessage } = await import("@/services/private-messaging/crypto.mjs");
        const body = await decryptAccountMessage(key, row, row.envelope);
        return {
          ...summary,
          text: body.text as string,
          photos: body.photos.length as number,
          story: !!body.storyId,
        };
      } catch {
        return { ...summary, text: "Message unavailable", photos: 0, locked: true };
      }
    }),
  );
  if (!before && rows.length && !rows.some((r) => "locked" in r))
    await consoleThread(owner, room, "read", { seq: rows[rows.length - 1].seq });
  return rows;
}
export async function reply(owner: string, room: string, value: string) {
  await requireAdmin();
  const text = value.trim();
  if (!text || Buffer.byteLength(text) > 12000) return { error: "Enter a shorter message." };
  const { key } = await openThread(owner, room, undefined, true);
  const id = crypto.randomUUID();
  const envelope = await encryptAccountMessage(
    key,
    { conversation_id: room, id, sender: owner, version: 1 },
    { text },
  );
  await consoleThread(owner, room, "reply", { id, envelope });
  return { ok: true };
}
