import {createClient} from "@/lib/supabase/server";
import {presignR2,r2KeyFromPublicUrl} from "@/lib/server/r2";
import {parseCarouselItems,MEDIA_MIME,validateSelection} from "@/lib/carousels";
export const runtime="nodejs";
export const maxDuration=60;
const audiences=["straight","gay","trans","bisexual","lesbian","animated"];
const json=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request:Request){
 try{
  const db=await createClient();const {data:{user},error}=await db.auth.getUser();
  if(error||!user||user.is_anonymous)return json({error:"Sign in to upload."},401);
  const body=await request.json().catch(()=>null);
  const items=parseCarouselItems(body?.items),description=body?.description??"",audience=body?.audience,tags=body?.tags;
  if(!items.length||typeof description!=="string"||description.length>5000||!audiences.includes(audience)||!Array.isArray(tags)||tags.length<3||tags.length>10||tags.some(t=>typeof t!=="string"||!t.trim()||t.length>80))return json({error:"Invalid carousel details."},400);
  const room=body?.community;
  if(room!==undefined && (!room || typeof room.slug!=="string" || !room.slug || (room.flair!==null&&typeof room.flair!=="string")))return json({error:"Invalid community."},400);
  const keys=items.map(item=>r2KeyFromPublicUrl(item.src));
  if(keys.some((key,i)=>!key||!key.startsWith((items[i].type==="video"?"videos/":"images/")+user.id+"/")||!/^\w+\/[0-9a-f-]+\/carousel-[0-9a-f-]+\.(mp4|webm|mov|jpg|png|webp|gif|avif)$/i.test(key)))return json({error:"Invalid media ownership."},403);
  // Idempotent retry when the response from a completed publish was lost.
  const existing=await db.from("media").select("id,carousel_items,community_slug").eq("owner_id",user.id).eq("media_type","carousel").eq("storage_path",items[0].src).maybeSingle();
  if(existing.error)return json({error:"Carousel storage is not available."},503);
  if(existing.data){
   if(existing.data.community_slug!==(room?.slug??null)||JSON.stringify(parseCarouselItems(existing.data.carousel_items))!==JSON.stringify(items))return json({error:"This cover is already used by another carousel."},409);
   return json({id:existing.data.id});
  }
  for(let i=0;i<keys.length;i++){
   const response=await fetch(presignR2({key:keys[i]!,method:"HEAD"}),{method:"HEAD",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(3000)});
   const type=response.headers.get("content-type")?.split(";")[0]||"",size=Number(response.headers.get("content-length"));
   if(!response.ok||validateSelection([{type,size}])||!type.startsWith(items[i].type+"/")||!keys[i]!.endsWith("."+MEDIA_MIME[type]))return json({error:"A media file could not be verified."},409);
  }
  const saved=await db.from("media").insert({...(room&&{community_slug:room.slug,community_flair:room.flair}),owner_id:user.id,media_type:"carousel",audience,title:description.slice(0,80),description,tags,storage_path:items[0].src,carousel_items:items,duration_seconds:null}).select("id").single();
  if(saved.error){console.error("[carousel] publish failed",saved.error.code);return json({error:"Could not publish carousel. Please retry."},503);}
  return json({id:saved.data.id},201);
 }catch{return json({error:"Could not publish carousel. Please retry."},503);}
}
