import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {parseCarouselItems} from "@/lib/carousels";
import { deleteR2Object, r2KeyFromPublicUrl } from "@/lib/server/r2";

export const runtime = "nodejs";

/** Only delete the authenticated user's own media/ad objects. */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { id, isAd } = await request.json() as { id?: number; isAd?: boolean };
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || typeof isAd !== "boolean") {
      return NextResponse.json({ error: "Invalid media." }, { status: 400 });
    }
    const table = isAd ? "ads" : "media";
    const { data: row, error: readError } = await supabase
      .from(table).select(isAd ? "id,storage_path,owner_id" : "id,storage_path,owner_id,thumbnail_path,carousel_items").eq("id", id).eq("owner_id", user.id).maybeSingle();
    if (readError || !row) return NextResponse.json({ error: "Media not found." }, { status: 404 });

    const { error: deleteError } = await supabase.from(table).delete()
      .eq("id", id).eq("owner_id", user.id);
    if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 403 });

    let cleanupWarning: string | undefined;
    if (row.storage_path) {
      const r2Key = r2KeyFromPublicUrl(row.storage_path);
      try {
        if (r2Key && (!("carousel_items" in row) || !row.carousel_items || r2Key.startsWith("images/"+user.id+"/carousel-") || r2Key.startsWith("videos/"+user.id+"/carousel-"))) {
          await deleteR2Object(r2Key);
        } else if (!/^https?:\/\//i.test(row.storage_path)) {
          const { error } = await supabase.storage.from("media").remove([row.storage_path]);
          if (error) throw new Error(error.message);
        }
      } catch (error) {
        console.error("Media deleted; storage cleanup requires retry", error);
        cleanupWarning = "Media removed. Storage cleanup will require an administrator.";
      }
    }
    if(!isAd && "carousel_items" in row){
      for(const item of parseCarouselItems(row.carousel_items)){
        if(item.src===row.storage_path)continue;
        const key=r2KeyFromPublicUrl(item.src);
        if(key?.startsWith((item.type==="video"?"videos/":"images/")+user.id+"/carousel-")){
          try{await deleteR2Object(key);}catch{cleanupWarning="Post removed. Some file cleanup requires an administrator.";}
        }
      }
    }
    if (!isAd && "thumbnail_path" in row && typeof row.thumbnail_path === "string") {
      const key = r2KeyFromPublicUrl(row.thumbnail_path);
      if (key?.startsWith("thumbnails/" + user.id + "/" + id + "-")) {
        try { await deleteR2Object(key); } catch { cleanupWarning = "Media removed. Thumbnail cleanup requires an administrator."; }
      }
    }
    return NextResponse.json({ ok: true, warning: cleanupWarning }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("media-delete error", error);
    return NextResponse.json({ error: "Could not delete media." }, { status: 500 });
  }
}
