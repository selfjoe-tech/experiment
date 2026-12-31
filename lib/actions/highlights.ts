"use server";

import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireAdmin } from "@/lib/server/requireAdmin";
import { copyHighlightMedia, presignR2 } from "@/lib/server/r2";
import { cleanHighlightFiles } from "@/lib/server/highlightCleanup";
import { MEDIA_MIME, validateSelection } from "@/lib/carousels";
import {
  validDraft,
  validId,
  type HighlightDraft,
  type Highlight,
  type Slide,
} from "@/lib/highlights";

type Stored = Omit<Slide, "src" | "liked"> & { object_key: string | null };
type Row = Omit<Highlight, "items"> & { items: Stored[] };

async function access(username: string, admin: boolean, write = false) {
  if (typeof username !== "string" || !/^[a-zA-Z0-9._]{1,40}$/.test(username))
    throw Error("Invalid profile");
  const db = getSupabaseAdmin();
  let viewer: string | null = null;
  if (admin) {
    await requireAdmin();
  } else {
    const session = await createClient();
    const {
      data: { user },
    } = await session.auth.getUser();
    if (!user || user.is_anonymous) throw Error("Sign in to view highlights");
    viewer = user.id;
  }
  const { data: owner } = await db
    .from("profiles")
    .select("id,username,avatar_url")
    .eq("username", username)
    .single();
  if (!owner) throw Error("Profile unavailable");
  if (admin) {
    const { data } = await db
      .from("console_publishers")
      .select("owner_id")
      .eq("owner_id", owner.id)
      .eq("enabled", true)
      .maybeSingle();
    if (!data) throw Error("Publisher unavailable");
  }
  const canEdit = !!admin || owner.id === viewer;
  if (write && !canEdit) throw Error("Owner access required");
  return { db, viewer, owner, canEdit };
}
function display(item: Stored, liked = false): Slide {
  const { object_key, ...rest } = item;
  return {
    ...rest,
    liked,
    src: object_key
      ? presignR2({
          key: object_key,
          method: "GET",
          isPrivate: true,
          expires: 3600,
        })
      : null,
  };
}
export async function listHighlights(username: string, admin = false) {
  const { db, owner, viewer, canEdit } = await access(username, admin);
  const { data, error } = await db
    .from("story_highlights")
    .select("id,title,revision,items")
    .eq("owner_id", owner.id)
    .order("created_at", { ascending: false });
  if (error) throw Error("Highlights unavailable");
  const rows = (data || []) as Row[];
  const likes =
    viewer && rows.length
      ? await db
          .from("highlight_likes")
          .select("item_id")
          .eq("user_id", viewer)
          .in(
            "highlight_id",
            rows.map((r) => r.id),
          )
      : null;
  const liked = new Set(likes?.data?.map((l) => l.item_id));
  const groups = rows.map((row) => ({
    ...row,
    items: row.items.map((s) => display(s, liked.has(s.id))),
  }));
  return { owner, canEdit, groups };
}
async function activeStories(owner: string) {
  const { data, error } = await getSupabaseAdmin()
    .from("stories")
    .select("id,kind,created_at,body,background,object_key")
    .eq("owner_id", owner)
    .eq("published", true)
    .gt("expires_at", new Date().toISOString())
    .order("created_at");
  if (error) throw Error("Could not load stories");
  return (data as Stored[]).filter((s) =>
    s.kind === "text"
      ? s.object_key === null
      : !!s.object_key &&
        s.object_key.startsWith("stories/" + owner + "/" + s.id + ".") &&
        /^stories\/[0-9a-f-]+\/[0-9a-f-]+\.(jpg|png|webp|gif|avif|mp4|webm|mov)$/.test(
          s.object_key,
        ),
  );
}
export async function highlightChoices(username: string, admin = false) {
  const { owner } = await access(username, admin, true);
  return (await activeStories(owner.id)).map((s) => display(s));
}
function uploadKey(
  owner: string,
  id: string,
  file: { type: string; size: number },
) {
  if (
    !validId(id) ||
    typeof file?.type !== "string" ||
    !Number.isSafeInteger(file.size) ||
    validateSelection([file])
  )
    throw Error("Unsupported file");
  return (
    "stories/highlight-staging/" +
    owner +
    "/" +
    id +
    "." +
    MEDIA_MIME[file.type]
  );
}
export async function startHighlightUpload(
  username: string,
  admin: boolean,
  file: { type: string; size: number },
) {
  const { owner } = await access(username, admin, true);
  const id = crypto.randomUUID();
  const key = uploadKey(owner.id, id, file);
  return {
    id,
    url: presignR2({
      key,
      method: "PUT",
      contentType: file.type,
      isPrivate: true,
      expires: 3600,
    }),
  };
}
export async function saveHighlight(
  username: string,
  admin: boolean,
  draft: HighlightDraft,
) {
  if (!validDraft(draft)) throw Error("Invalid highlight");
  const { db, owner } = await access(username, admin, true);
  const current = draft.id
    ? await db
        .from("story_highlights")
        .select("items")
        .eq("id", draft.id)
        .eq("owner_id", owner.id)
        .eq("revision", draft.revision)
        .single()
    : null;
  if (current && !current.data) throw Error("Refresh highlight");
  const prior = (current?.data?.items || []) as Stored[];
  const stories = await activeStories(owner.id);
  const copies: {
    source: string;
    key: string;
    file?: { type: string; size: number };
  }[] = [];
  const items = draft.items.map(({ id, upload }): Stored => {
    const saved = prior.find((s) => s.id === id);
    if (saved) return saved;
    const source: Stored | undefined = upload
      ? {
          id,
          kind: upload.type.startsWith("video/") ? "video" : "image",
          created_at: new Date().toISOString(),
          background: "#171717",
          body: null,
          object_key: uploadKey(owner.id, id, upload),
        }
      : stories.find((s) => s.id === id);
    if (!source) throw Error("Story unavailable");
    const nextId = crypto.randomUUID();
    let object_key = null;
    if (source.object_key) {
      object_key =
        "highlights/" +
        owner.id +
        "/" +
        nextId +
        "." +
        source.object_key.split(".").pop();
      copies.push({ source: source.object_key, key: object_key, file: upload });
    }
    return { ...source, id: nextId, object_key };
  });
  if (copies.length) {
    const { error } = await db
      .from("highlight_cleanup")
      .insert(copies.map((c) => ({ object_key: c.key })));
    if (error) throw Error("Could not reserve media");
    for (let i = 0; i < copies.length; i += 4)
      await Promise.all(
        copies.slice(i, i + 4).map(async ({ source, key, file }) => {
          await copyHighlightMedia(source, key);
          if (file) {
            const head = await fetch(
              presignR2({ key, method: "HEAD", isPrivate: true }),
              { method: "HEAD", cache: "no-store" },
            );
            if (
              !head.ok ||
              Number(head.headers.get("content-length")) !== file.size ||
              head.headers.get("content-type")?.split(";")[0] !== file.type
            )
              throw Error("Upload verification failed");
          }
        }),
      );
  }
  const values = {
    title: draft.title.trim(),
    items,
    revision: crypto.randomUUID(),
  };
  const table = db.from("story_highlights");
  const query = draft.id
    ? table
        .update(values)
        .eq("id", draft.id)
        .eq("owner_id", owner.id)
        .eq("revision", draft.revision)
    : table.insert({ ...values, owner_id: owner.id });
  const { data, error } = await query.select("id").single();
  if (error || !data) throw Error("Could not save highlight");
  if (current) await cleanHighlightFiles().catch(() => {});
  return data.id as string;
}
export async function removeHighlight(
  username: string,
  admin: boolean,
  id: string,
  revision: string,
) {
  if (!validId(id) || !validId(revision)) throw Error("Invalid highlight");
  const { db, owner } = await access(username, admin, true);
  const { error } = await db
    .from("story_highlights")
    .delete()
    .eq("owner_id", owner.id)
    .eq("id", id)
    .eq("revision", revision)
    .select("id")
    .single();
  if (error) throw Error("Could not delete highlight");
  await cleanHighlightFiles().catch(() => {});
}
export async function likeHighlight(
  username: string,
  id: string,
  itemId: string,
  liked: boolean,
) {
  if (!validId(id) || !validId(itemId)) throw Error("Invalid highlight");
  const { db, viewer, owner } = await access(username, false);
  const { data } = await db
    .from("story_highlights")
    .select("items")
    .eq("id", id)
    .eq("owner_id", owner.id)
    .single();
  if (!data || !(data.items as Stored[]).some((s) => s.id === itemId))
    throw Error("Item unavailable");
  const row = { highlight_id: id, item_id: itemId, user_id: viewer };
  const likes = db.from("highlight_likes");
  const { error } = await (liked
    ? likes.upsert(row, { ignoreDuplicates: true })
    : likes.delete().match(row));
  if (error) throw Error("Could not update like");
}
