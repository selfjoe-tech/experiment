import {unstable_cache} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {publicMediaUrl} from "@/lib/seo/public";

const cdn="https://media.goongram.com";
function publicClip(raw:string|null) {
  try {
    const url=new URL(publicMediaUrl(raw) || "");
    return url.origin===cdn && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

// The public media view has duration but no byte count. Compare only the
// shortest clips, cache metadata, and never download video bodies on the server.
const fileBytes=unstable_cache(async (url:string) => {
  const res=await fetch(url,{method:"HEAD",redirect:"error",signal:AbortSignal.timeout(1200)});
  if(!res.ok || !res.headers.get("content-type")?.startsWith("video/"))return null;
  const bytes=Number(res.headers.get("content-length"));
  return Number.isSafeInteger(bytes) && bytes>0 ? bytes : null;
},["break-clip-bytes-v1"],{revalidate:3600});

export async function getBreakPreview(){
  try {
    const db=await createClient();
    const {data}=await db.from("public_seo_media")
      .select("id,storage_path,thumbnail_path,duration_seconds")
      .eq("media_type","video").gt("duration_seconds",0).lte("duration_seconds",15)
      .order("duration_seconds").order("id").limit(8).abortSignal(AbortSignal.timeout(1400));
    const candidates=await Promise.all((data??[]).map(async row=>{
      const src=publicClip(row.storage_path);
      if(!src)return null;
      const bytes=await fileBytes(src).catch(()=>null);
      return {src,poster:publicClip(row.thumbnail_path),bytes};
    }));
    const clips=candidates.filter(c=>c!==null).sort((a,b)=>(a.bytes??Infinity)-(b.bytes??Infinity));
    const small=clips.filter(c=>c.bytes!==null).slice(0,3);
    return small.length ? small[Math.floor(Math.random()*small.length)] : clips[0]??null;
  }catch{return null;}
}
