import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getCatalog } from "@/lib/seo/search";
import { bucket, cleanQuery } from "@/lib/seo/topics";

let minute = 0,
  submissions = 0;
export async function POST(request: Request) {
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json") ||
    !(
      Number(request.headers.get("content-length")) > 0 &&
      Number(request.headers.get("content-length")) <= 1024
    )
  )
    return new Response(null, { status: 400 });
  const now = Math.floor(Date.now() / 60000);
  if (minute !== now) {
    minute = now;
    submissions = 0;
  }
  if (++submissions > 300) return new Response(null, { status: 429 });
  const body = await request.json().catch(() => null);
  const q = cleanQuery(body?.q);
  if (q.length < 2) return new Response(null, { status: 400 });
  try {
    const result = (await getCatalog()).search(q);
    const [p_first, p_second] = bucket(q, result.queryTopics);
    const { error } = await getSupabaseAdmin().rpc("gg_count_search", {
      p_first,
      p_second,
      p_missing: result.total === 0,
    });
    if (error) throw error;
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
