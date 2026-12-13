import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { identifyVisitor, verifySameOrigin } from "@/lib/server/watchMonetization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) return NextResponse.json({ counted: false }, { status: 403 });
  let mediaId: number;
  try { mediaId = Number((await request.json()).mediaId); }
  catch { return NextResponse.json({ counted: false }, { status: 400 }); }
  if (!Number.isSafeInteger(mediaId) || mediaId < 1) return NextResponse.json({ counted: false }, { status: 400 });
  try {
    const identity = await identifyVisitor();
    const { data, error } = await getSupabaseAdmin().rpc("credit_watch_page_load", {
      p_media_id: mediaId, p_viewer_id: identity.viewerId,
      p_visitor_hash: identity.visitorHash, p_network_hash: identity.networkHash,
    });
    if (error) throw error;
    console.info("[watch earnings] page load", { counted: data === true });
    return NextResponse.json({ counted: data === true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[watch earnings] page-load credit failed", error);
    return NextResponse.json({ counted: false }, { status: 503 });
  }
}
