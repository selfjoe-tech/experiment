import {dispatchDiscovery} from "@/lib/seo/indexNow";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Called by a trusted scheduler using Authorization: Bearer <CRON_SECRET>.
// Database publication triggers queue URLs without slowing an upload.
export async function GET(request: Request) {
  const token = process.env.CRON_SECRET;
  if (!token || token.length < 20 ||
      request.headers.get("authorization") !== `Bearer ${token}`) {
    return new Response("Unauthorized", { status: 401, headers: {"Cache-Control":"no-store"} });
  }

  try{
    return Response.json({ok:true,submitted:await dispatchDiscovery()});
  }catch{
    return Response.json({ok:false},{status:503});
  }
}
