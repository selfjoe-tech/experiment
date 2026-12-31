import "server-only";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { deleteR2Object } from "@/lib/server/r2";

export async function cleanHighlightFiles() {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from("highlight_cleanup")
    .select("object_key")
    .lt("remove_after", new Date().toISOString())
    .order("remove_after")
    .limit(12);
  await Promise.allSettled(
    (data || []).map(async ({ object_key }) => {
      if (
        !/^highlights\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|gif|avif|mp4|webm|mov)$/.test(
          object_key,
        )
      )
        return;
      await deleteR2Object(object_key, true);
      await db.from("highlight_cleanup").delete().eq("object_key", object_key);
    }),
  );
}
