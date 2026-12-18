import { createHmac, timingSafeEqual } from "node:crypto";
import { readVideoTicket } from "@/lib/external-download/ticket";
import { parseExternalVideoUrl, parseVideoQuality } from "@/lib/external-download";
import {
  mediaFilename, EXTRACTOR_USER_AGENT, isSafeProxySource,
  selectSource,
} from "@/lib/external-download/resolve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_RELAY_BYTES = 150 * 1024 * 1024;

function validSignature(input: string, signature: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const a = Buffer.from(createHmac("sha256", secret).update(input).digest("hex"), "hex");
  const b = Buffer.from(signature, "hex");
  return a.length === b.length && timingSafeEqual(a,b);
}

function bad(message: string, status = 400) {
  return Response.json({ error: message }, {
    status, headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const raw = search.get("url") || "";
  const quality = search.get("quality") || "best";
  const expires = search.get("expires") || "";
  const signature = search.get("signature") || "";
  const ticket=search.get("ticket")||"";
  const parsed = parseExternalVideoUrl(raw);
  const selectedQuality = parseVideoQuality(quality);
  if (!parsed || selectedQuality === null) return bad("Invalid video request.");
  if (!/^\d{10}$/.test(expires) || Number(expires) < Date.now() / 1000 ||
      Number(expires) > Date.now() / 1000 + 120) return bad("Download link expired.", 403);
  const secret = process.env.VIDEO_DOWNLOADER_SECRET || process.env.SUPABASE_SECRET_KEY;
  if (!secret || !validSignature([parsed.url, quality, expires,ticket].join("\n"), signature, secret)) {
    return bad("Unauthorized download link.", 403);
  }

  try {
    const info = readVideoTicket(ticket,parsed.url);
    if (!info) return bad("Download expired. Select the item again.",403);
    const source = selectSource(info, selectedQuality);
    if (!isSafeProxySource(source.url, parsed.platform)) return bad("This media host does not support the download relay.", 422);

    let currentUrl = source.url;
    let response: Response | null = null;
    for (let redirects = 0; redirects < 3; redirects++) {
      response = await fetch(currentUrl, {
        headers: {
          "User-Agent": EXTRACTOR_USER_AGENT,
          Accept: info.kind === "image" ? "image/jpeg,image/png,image/webp,image/gif" : "video/mp4,video/webm,application/octet-stream,*/*",
          Referer: parsed.platform === "redgifs" ? "https://www.redgifs.com/" : "https://x.com/",
        },
        cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(90000),
      });
      if (response.status === 301 || response.status === 302 || response.status === 307 || response.status === 308) {
        const location = response.headers.get("location");
        if (!location) return bad("Media host returned an invalid redirect.", 502);
        const redirected = new URL(location, currentUrl).href;
        if (!isSafeProxySource(redirected, parsed.platform)) return bad("Media redirect was blocked.", 502);
        currentUrl = redirected;
        continue;
      }
      break;
    }
    if (!response || !response.ok || !response.body) return bad("Could not retrieve the media file from the source.", 502);
    const mime = (response.headers.get("content-type") || "").toLowerCase();
    if (/text\/html|application\/json|mpegurl|dash\+xml|text\/xml/.test(mime)) return bad("The source returned a webpage or playlist, not a video file.", 422);
    const image = info.kind === "image";
    if (image && !/^image\/(jpeg|png|webp|gif)(;|$)/.test(mime)) return bad("Unexpected image format.",422);
    const length = Number(response.headers.get("content-length") || "0");
    if (length > MAX_RELAY_BYTES) return bad("File exceeds the relay size limit.", 413);

    let transferred = 0;
    const limited = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        transferred += chunk.byteLength;
        if (transferred > MAX_RELAY_BYTES) {
          controller.error(new Error("Video exceeded the relay size limit."));
          return;
        }
        controller.enqueue(chunk);
      },
    }));

    const filename = mediaFilename(parsed.url,info,source);
    const headers = new Headers({
      "Content-Type": image || mime.startsWith("video/") ? mime : "application/octet-stream",
      "Content-Disposition": "attachment; filename=\"" + filename + "\"",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    if (length > 0) headers.set("Content-Length", String(length));
    return new Response(limited, { status: 200, headers });
  } catch {
    return bad("The media host could not stream this file. Try another public post.", 502);
  }
}
