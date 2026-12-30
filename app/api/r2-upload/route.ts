import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { presignR2, r2PublicUrl } from "@/lib/server/r2";
import { MAX_IMAGE_BYTES, MEDIA_MIME } from "@/lib/carousels";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json() as { contentType?: string; size?: number; carousel?: boolean };
    const contentType = typeof body.contentType === "string" ? body.contentType : "";
    const extension = Object.hasOwn(MEDIA_MIME, contentType) ? MEDIA_MIME[contentType] : null;
    const size = Number(body.size);
    if (!extension || !Number.isSafeInteger(size) || size < 1) {
      return NextResponse.json({ error: "Unsupported file type or size." }, { status: 400 });
    }
    if (contentType.startsWith("image/") && size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "File exceeds allowed size." }, { status: 413 });

    const key = (contentType.startsWith("video/") ? "videos" : "images") +
      "/" + user.id + "/" + (body.carousel === true ? "carousel-" : "") + crypto.randomUUID() + "." + extension;
    const signedUrl = presignR2({ key, method: "PUT", contentType, expires: contentType.startsWith("video/") ? 3600 : 300 });
    const publicUrl = r2PublicUrl(key);
    return NextResponse.json({ signedUrl, publicUrl, key, contentType }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("r2-upload signing error", error);
    return NextResponse.json({ error: "Failed to prepare R2 upload." }, { status: 503 });
  }
}
