import { createHmac } from "node:crypto";
import { readVideoTicket, issueVideoTicket } from "@/lib/external-download/ticket";
import { NextResponse } from "next/server";
import { parseExternalVideoUrl, parseVideoQuality } from "@/lib/external-download";
import { mediaFilename, ExtractorError, isSafeProxySource, resolveExternalVideo, selectSource } from "@/lib/external-download/resolve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function getLink(url: unknown, rawQuality: unknown, ticket?: unknown, itemId?: unknown) {
  const parsed = parseExternalVideoUrl(url);
  if (!parsed) return NextResponse.json({ error: "Invalid video post link." }, { status: 400 });
  const quality = parseVideoQuality(rawQuality);
  if (quality === null) return NextResponse.json({ error: "Invalid resolution." }, { status: 400 });
  try {
    const id = typeof itemId === "string" ? itemId : undefined;
    const cached = readVideoTicket(ticket, parsed.url);
    const video = cached && (!id || cached.itemId === id) ? cached : await resolveExternalVideo(parsed.url,id);
    const source = selectSource(video, quality);
    const filename = mediaFilename(parsed.url,video,source);

    // Existing Supabase server secret is used only to authenticate the
    // short-lived optional fallback. It is never exposed to the browser.
    // No new downloader environment variables are required.
    const secret = process.env.VIDEO_DOWNLOADER_SECRET || process.env.SUPABASE_SECRET_KEY;
    let fallbackUrl: string | null = null;
    if (secret && isSafeProxySource(source.url, parsed.platform)) {
      const expires = Math.floor(Date.now() / 1000) + 120;
      const relayTicket=issueVideoTicket(parsed.url,{...video,title:"",uploader:null,thumbnail:null,qualityOptions:[],qualities:[],sources:[source]});
      const message = [parsed.url, String(quality), String(expires),relayTicket||""].join("\n");
      const signature = createHmac("sha256", secret).update(message).digest("hex");
      const params = new URLSearchParams({
        url: parsed.url, quality: String(quality),
        expires: String(expires), signature,
        ...(relayTicket?{ticket:relayTicket}:{}),
      });
      fallbackUrl = "/api/external-download/file?" + params.toString();
    }

    return NextResponse.json({
      downloadUrl: source.url, filename, fallbackUrl,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof ExtractorError ? error.message : "Unable to prepare this download.",
    }, { status: error instanceof ExtractorError ? error.status : 502 });
  }
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  return getLink(data?.url, data?.quality,data?.ticket,data?.itemId);
}

// Preview-only extraction probe, disabled on live production.
export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 405 });
  const params = new URL(request.url).searchParams;
  return getLink(params.get("url"), params.get("quality"));
}
