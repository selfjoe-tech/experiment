import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const headers={"Cache-Control":"no-store"};
const pathPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.enc$/;
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret||secret.length<20||request.headers.get("authorization")!=="Bearer "+secret)return Response.json({error:"Unauthorized"},{status:401,headers});
 const db=getSupabaseAdmin();
 const result=await db.rpc("dm_cleanup_candidates_v1");
 if(result.error||!Array.isArray(result.data))return Response.json({ok:false},{status:503,headers});
 const paths=result.data.filter((p:unknown):p is string=>typeof p==="string"&&pathPattern.test(p)).slice(0,100);
 if(!paths.length)return Response.json({ok:true,removed:0},{headers});
 const removed=await db.storage.from("dm-encrypted-photos").remove(paths);
 if(removed.error)return Response.json({ok:false},{status:503,headers});
 return Response.json({ok:true,removed:removed.data?.length??0},{headers});
}
