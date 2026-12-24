import {getSupabaseAdmin} from "@/lib/supabaseAdmin";
import {SITE} from "./metadata";

// Published at the site root for IndexNow ownership verification. This key
// is public by design and is never used for authenticating maintenance jobs.
const key="a68dc17b41b940be92432271ca5ba265";

export async function dispatchDiscovery(){
 const db=getSupabaseAdmin();
 const now=new Date().toISOString();
 const cutoff=new Date(Date.now()-6*3600000).toISOString();
 const eligible="last_attempt_at.is.null,last_attempt_at.lt."+cutoff;
 const {data:pending,error}=await db.from("seo_discovery_events")
   .select("id").in("status",["queued","failed"]).lt("attempts",5)
   .or(eligible).order("updated_at").limit(500);
 if(error)throw Error("Discovery lookup unavailable");
 if(!pending?.length)return 0;
 // Atomically reserve the batch against concurrent sitemap refreshes and cron.
 const claim=await db.from("seo_discovery_events").update({last_attempt_at:now})
   .in("id",pending.map(row=>row.id)).in("status",["queued","failed"]).lt("attempts",5)
   .or(eligible).select("id,kind,canonical_url,attempts");
 if(claim.error)throw Error("Discovery reservation failed");
 const rows=claim.data??[];
 if(!rows.length)return 0;
 // Legacy queue rows and its DB constraint use the apex host. Always submit
 // the final www URL and ignore unrecognized origins and non-public paths.
 const ids=rows.filter(r=>r.kind==="video").map(r=>Number(r.canonical_url.split("/").pop())).filter(Number.isSafeInteger);
 const lookup=ids.length?await db.from("public_seo_media").select("id,public_video_id").in("id",ids):null;
 if(lookup?.error)throw Error("Public video lookup unavailable");
 const slugs=new Map((lookup?.data||[]).map(r=>[Number(r.id),r.public_video_id]));
 const urls=new Map<number,string>();
 for(const row of rows){
   const match=/^https:\/\/(?:www\.)?goongram\.com(\/[^?#]+)$/.exec(row.canonical_url);
   if(!match)continue;
   const path=match[1];
   if(row.kind==="video"&&/^\/watch\/[1-9]\d*$/.test(path)){
     const slug=slugs.get(Number(path.slice(7)));
     if(slug)urls.set(row.id,SITE+"/watch/"+slug);
     continue;
   }
   if(
      (row.kind==="image"&&/^\/image\/[1-9]\d*$/.test(path))||
      (row.kind==="profile"&&/^\/[a-zA-Z0-9._]{1,40}$/.test(path)&&!["/.","/.."].includes(path)))
      urls.set(row.id,SITE+path);
 }
 if(!urls.size)return 0;
 const save=async(ids:number[],values:Record<string,unknown>)=>{
   const saved=await db.from("seo_discovery_events").update({...values,updated_at:new Date().toISOString()})
     .in("id",ids).eq("last_attempt_at",now);
   if(saved.error)throw Error("Discovery status unavailable");
 };
 try{
   const response=await fetch("https://api.indexnow.org/indexnow",{
     method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({host:new URL(SITE).hostname,key,keyLocation:SITE+"/"+key+".txt",urlList:[...new Set(urls.values())]}),
     signal:AbortSignal.timeout(10000),cache:"no-store",redirect:"error",
   });
   if(![200,202].includes(response.status))throw Error("IndexNow HTTP "+response.status);
 }catch(err){
   for(const attempts of new Set(rows.map(r=>r.attempts))){
     await save(rows.filter(r=>r.attempts===attempts).map(r=>r.id),{
       status:"failed",attempts:attempts+1,last_error:err instanceof Error?err.message.slice(0,120):"IndexNow failed",
     });
   }
   throw err;
 }
 await save([...urls.keys()],{status:"sent",last_error:null});
 return urls.size;
}
