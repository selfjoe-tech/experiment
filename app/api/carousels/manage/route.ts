import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { parseCarouselItems } from "@/lib/carousels";
import { selectExistingCarouselItems } from "@/lib/manageCarousel";

export const runtime = "nodejs";
const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const validId = (id: unknown): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0;

async function ownedCarousel(id: number) {
  const db = await createClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user || user.is_anonymous) return { error: json({ error: "Sign in to edit this carousel." }, 401) } as const;
  const { data: row, error } = await db.from("media")
    .select("id,owner_id,carousel_items,storage_path,description,tags")
    .eq("id", id).eq("owner_id", user.id).eq("media_type", "carousel").maybeSingle();
  if (error) return { error: json({ error: "Could not load carousel." }, 503) } as const;
  if (!row) return { error: json({ error: "Carousel not found." }, 404) } as const;
  const items = parseCarouselItems(row.carousel_items);
  if (!items.length) return { error: json({ error: "This carousel has invalid media data." }, 409) } as const;
  return { row, items, user } as const;
}

export async function GET(request: Request) {
  try {
    const id = Number(new URL(request.url).searchParams.get("id"));
    if (!validId(id)) return json({ error: "Invalid carousel." }, 400);
    const result = await ownedCarousel(id);
    if ("error" in result) return result.error;
    return json({ items: result.items, description: result.row.description, tags: result.row.tags });
  } catch { return json({ error: "Could not load carousel." }, 503); }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!validId(body?.id) || !Array.isArray(body.original) ||
        !(body.description === null || (typeof body.description === "string" && body.description.length <= 5000)) ||
        !Array.isArray(body.tags) || body.tags.some((tag: unknown) => typeof tag !== "string" || tag.length > 80) ||
        body.tags.length > 10) return json({ error: "Invalid carousel details." }, 400);
    const result = await ownedCarousel(body.id);
    if ("error" in result) return result.error;
    const { row, items, user } = result;
    if (JSON.stringify(body.original) !== JSON.stringify(items.map(item => item.src)))
      return json({ error: "This carousel changed elsewhere. Close the editor and reopen it." }, 409);
    const next = selectExistingCarouselItems(items, body.order);
    if (!next) return json({ error: "Keep at least two distinct existing carousel items." }, 400);

    // Single conditional update: retain the post ID and engagement; replace its cover and order together.
    // Do not delete R2 objects here: another post may reference the same object.
    const payload = {
      carousel_items: next,
      storage_path: next[0].src,
      ...(next[0].src !== row.storage_path ? { thumbnail_path: null } : {}),
      description: body.description,
      tags: body.tags,
    };
    // The authenticated role can only update description/tags. Use the existing
    // server-only privileged client after verified authentication, ownership and
    // existing-item validation. Never grant broad client writes to media paths.
    const admin = getSupabaseAdmin();
    const { data: saved, error } = await admin.from("media").update(payload)
      .eq("id", row.id).eq("owner_id", user.id).eq("media_type", "carousel")
      .eq("carousel_items", JSON.stringify(row.carousel_items))
      .select("id,storage_path,description,tags").maybeSingle();
    if (error) {
      console.error("[manage-carousel] update failed", error.code);
      if (error.code === "23505") return json({ error: "The selected cover is already used by another carousel." }, 409);
      if (error.code === "23514") return json({ error: "The updated carousel does not meet the media requirements." }, 422);
      return json({ error: "Could not save carousel changes. Please try again." }, 503);
    }
    if (!saved) return json({ error: "Carousel changed elsewhere or is no longer editable. Reopen the editor." }, 409);
    return json({ ok: true, items: next, storagePath: saved.storage_path, description: saved.description, tags: saved.tags });
  } catch { return json({ error: "Could not save carousel changes." }, 503); }
}
