import { AD_SCRIPT_URL } from "@/lib/adAccess";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
let cached: { healthy: boolean; expires: number } | undefined;
let pending: Promise<boolean> | undefined;
async function checkProvider() {
  try {
    // Only fetch the public loader, never an ad zone or impression endpoint.
    const response = await fetch(AD_SCRIPT_URL, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500),
    });
    const healthy = response.ok;
    await response.body?.cancel().catch(() => {});
    return healthy;
  } catch { return false; }
}
export async function GET() {
  if (!cached || cached.expires <= Date.now()) {
    pending ??= checkProvider().then(healthy => {
      cached = { healthy, expires: Date.now() + 60_000 };
      return healthy;
    }).finally(() => { pending = undefined; });
    await pending;
  }
  return Response.json({ healthy: cached?.healthy === true }, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=30" },
  });
}
