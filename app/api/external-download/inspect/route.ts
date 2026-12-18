import { NextResponse } from "next/server";
import { ExtractorError, resolveExternalMedia } from "@/lib/external-download/resolve";
import { issueVideoTicket } from "@/lib/external-download/ticket";
import { parseExternalVideoUrl } from "@/lib/external-download";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function inspect(input: unknown) {
  try {
    const media = await resolveExternalMedia(input);
    const parsed = parseExternalVideoUrl(input);
    const items = media.map(info => {
      const {sources: _sources, ...details} = info;
      return {...details, ticket:parsed ? issueVideoTicket(parsed.url,info) : null};
    });
    return NextResponse.json({...items[0], items}, {
      headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    const status = error instanceof ExtractorError ? error.status : 502;
    const message = error instanceof ExtractorError ? error.message : "Media extraction is currently unavailable.";
    const code = error instanceof ExtractorError ? error.code : "INTERNAL_ERROR";
    console.warn("[external-download/inspect] lookup failed", { code, status, upstreamStatus: error instanceof ExtractorError ? error.upstreamStatus ?? null : null });
    return NextResponse.json({ error: message, code }, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  }
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  return inspect(data?.url);
}

// Preview-only integration probe. Not available on production domains.
export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 405 });
  return inspect(new URL(request.url).searchParams.get("url"));
}
