import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { createVideoThumbnail } from "@/lib/server/videoThumbnail";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=120;
const options={headers:{"Cache-Control":"no-store"}};
const idValid=(n:number)=>Number.isSafeInteger(n)&&n>0;

// New uploads are already persisted. No video data is sent through this endpoint.
export async function POST(request:Request){
 const client=await createClient();
 const {data:{user},error}=await client.auth.getUser();
 if(error||!user||user.is_anonymous)return Response.json({error:"Unauthorized"},{status:401,...options});
 const body=await request.json().catch(()=>null);
 const id=body?.id;
 if(typeof id!=="number"||!idValid(id))return Response.json({error:"Invalid media"},{status:400,...options});
 const row=await client.from("public_seo_media").select("id,thumbnail_path").eq("id",id).eq("owner_id",user.id).eq("media_type","video").maybeSingle();
 if(row.error||!row.data)return Response.json({error:"Media not eligible"},{status:404,...options});
 if(row.data.thumbnail_path?.trim())return Response.json({status:"already-present"},options);
 after(async()=>{try{await createVideoThumbnail(id,user.id);}catch{console.warn("[thumbnail] Generation failed",{id});}});
 return Response.json({status:"accepted"},{status:202,...options});
}

// Cron or administrator backfill: a bounded batch; no public access.
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret||secret.length<20||request.headers.get("authorization")!=="Bearer "+secret)return Response.json({error:"Unauthorized"},{status:401,...options});
 const raw=new URL(request.url).searchParams.get("after");
 const cursor=raw===null?null:Number(raw);
 if(cursor!==null&&(!Number.isSafeInteger(cursor)||cursor<0))return Response.json({error:"Invalid cursor"},{status:400,...options});
 const db=getSupabaseAdmin();
 let query=db.from("public_seo_media").select("id").eq("media_type","video").or("thumbnail_path.is.null,thumbnail_path.eq.").order("id",{ascending:true});
 if(cursor!==null)query=query.gt("id",cursor);
 // A rotating window over the whole backlog gives new and old rows a turn,
 // even if individual files are permanently unreadable.
 const result=await query.limit(cursor===null?1000:2);
 if(result.error)return Response.json({error:"Lookup failed"},{status:503,...options});
 const candidates=result.data||[];
 const start=cursor===null&&candidates.length?(Math.floor(Date.now()/86400000)*31)%candidates.length:0;
 const selected=cursor===null?[...candidates.slice(start),...candidates.slice(0,start)].slice(0,32):candidates;
 const deadline=Date.now()+85000;
 let created=0,skipped=0,failed=0;
 const failedIds:number[]=[];
 for(const row of selected){if(Date.now()>=deadline)break;try{const outcome=await createVideoThumbnail(Number(row.id));if(outcome==="created")created++;else skipped++;}catch{failed++;failedIds.push(Number(row.id));console.warn("[thumbnail] Backfill failed",{id:row.id});}}
 return Response.json({created,skipped,failed,failedIds,nextCursor:selected.length?Number(selected[selected.length-1].id):null},options);
}
