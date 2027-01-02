import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";
import { deleteR2Object, putR2Object } from "@/lib/server/r2";
import { artKey, artSize, slugPattern, staff, type Artwork } from "@/lib/communities";

export const runtime = "nodejs";
const kinds = ["icon", "banner"] as const;
const error = (message: string, status = 400) => Response.json({ error: message }, { status });
const discard = async (key: string) => {
  try {
    await deleteR2Object(key);
  } catch {
    console.warn("Community image cleanup failed", key);
  }
};

export async function POST(request: Request) {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user || user.is_anonymous) return error("Please sign in again.", 401);
  if (Number(request.headers.get("content-length")) > 4000000) return error("Choose smaller images.", 413);
  const form = await request.formData().catch(() => null);
  if (!form) return error("Unable to read these settings.");
  const room = String(form.get("slug") ?? "");
  const creating = form.get("action") === "create";
  if (!new RegExp(slugPattern).test(room)) return error("Check your community address.");
  if (!creating) {
    const { data } = await db
      .from("community_members")
      .select("role")
      .eq("slug", room)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!staff(data?.role)) return error("Only the owner or a moderator can change this community.", 403);
  }
  const details = {
    name: String(form.get("name") ?? "").trim(),
    description: String(form.get("description") ?? "").trim(),
    rules: String(form.get("rules") ?? "").trim(),
    flairs: String(form.get("flairs") ?? "").split(","),
    restricted: form.has("restricted"),
  };
  if (
    !details.name ||
    details.name.length > 50 ||
    details.rules.length > 2000 ||
    details.description.length > 500
  )
    return error("Check your community name, description and rules.");
  const artwork: Partial<Record<Artwork, string | null>> = {};
  const pending: { key: string; data: Buffer }[] = [];
  for (const kind of kinds) {
    const input = form.get(kind);
    if (input === null) continue;
    if (input === "remove") {
      artwork[kind] = null;
      continue;
    }
    if (!(input instanceof File) || input.size > 1800000 || !input.size)
      return error("Choose a smaller image.");
    try {
      const [width, height] = artSize[kind];
      const image = sharp(Buffer.from(await input.arrayBuffer()), {
        limitInputPixels: 4000000,
        failOn: "warning",
      });
      const meta = await image.metadata();
      if (!["jpeg", "png", "webp"].includes(meta.format) || meta.width !== width || meta.height !== height)
        return error("Please crop the image again.");
      const data = await image.webp({ quality: 90 }).toBuffer();
      const id = crypto.randomUUID();
      artwork[kind] = id;
      pending.push({ key: artKey(room, kind, id), data });
    } catch {
      return error("Please choose a valid JPG, PNG or WebP image.");
    }
  }
  try {
    for (const p of pending) await putR2Object(p.key, p.data, "image/webp");
  } catch {
    await Promise.all(pending.map((p) => discard(p.key)));
    return error("Image upload failed. Your changes haven’t been saved. Try again.", 503);
  }
  const result = await db.rpc("save_community_settings", { room, creating, details, artwork });
  if (result.error) {
    // A lost response may follow a successful commit. Only discard new objects on a confirmed rejection.
    if (result.status >= 400 && result.status < 500) await Promise.all(pending.map((p) => discard(p.key)));
    if (result.error.code === "23505") return error("This community address is taken.", 409);
    return error(
      result.error.code === "P0001"
        ? result.error.message
        : "Couldn’t save the community. Refresh and try again.",
      result.status >= 500 ? 503 : 400,
    );
  }
  await Promise.all(
    kinds.map(async (kind) => {
      const previous = result.data?.[kind];
      if (kind in artwork && previous) await discard(artKey(room, kind, previous));
    }),
  );
  return Response.json({ slug: room });
}
