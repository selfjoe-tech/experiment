import "server-only";

export const maxDuration = 120;

import {after} from "next/server";
import {createVideoThumbnail} from "@/lib/server/videoThumbnail";
import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { revalidatePath } from "next/cache";
import { adminKey } from "@/lib/adminJwt";
import { requireAdmin } from "@/lib/server/requireAdmin";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { presignR2, r2PublicUrl } from "@/lib/server/r2";
import { MEDIA_MIME } from "@/lib/carousels";
import { slugify } from "@/lib/utils/text";
import { batchError, tagsFor, type Draft } from "@/lib/adminBatch";

async function canPublish(posts:Draft[]){
  const {data,error}=await getSupabaseAdmin().from("console_publishers").select("owner_id").eq("enabled",true);
  const allowed=new Set(data?.map(p=>p.owner_id));
  return !error && posts.every(p=>allowed.has(p.owner));
}
function manifest(posts:Draft[]){
  return JSON.stringify(posts.map(p=>[p.owner,!!p.story,p.files.map(f=>[f.type,f.size])]));
}
function objects(posts:Draft[],ids:string[]){
  let index=0;
  return posts.map(p=>p.files.map(file=>{
    const type=file.type.startsWith("video/")?"video":"image";
    const id=ids[index++];
    if(p.story)return {file,type,id,key:"stories/"+p.owner+"/"+id+"."+MEDIA_MIME[file.type],src:""};
    const prefix=p.files.length>1?"carousel-":"studio-";
    const key=type+"s/"+p.owner+"/"+prefix+id+"."+MEDIA_MIME[file.type];
    return {file,type,id,key,src:r2PublicUrl(key)};
  }));
}
async function prepareBatch(posts:Draft[]){
  const session=await requireAdmin();
  const problem=batchError(posts);
  if(problem) return {error:problem} as const;
  if(!await canPublish(posts)) return {error:"An account is unavailable. Refresh your list."} as const;
  const ids=posts.flatMap(p=>p.files.map(()=>randomUUID()));
  const ticket=await new SignJWT({ids,manifest:manifest(posts)}).setProtectedHeader({alg:"HS256"})
    .setAudience("gg-publish").setSubject(session.sub).setIssuedAt().setExpirationTime("1h").sign(adminKey());
  const urls=objects(posts,ids).flat().map(({file,key})=>presignR2({key,method:"PUT",contentType:file.type,expires:3600,isPrivate:!!posts[0].story}));
  return {ticket,urls};
}

async function publishBatch(posts:Draft[],ticket:string){
  const session=await requireAdmin();
  const problem=batchError(posts);
  if(problem) return {error:problem};
  const proof=await jwtVerify(ticket,adminKey(),{algorithms:["HS256"],subject:session.sub,audience:"gg-publish",maxTokenAge:"1h"}).catch(()=>null);
  const ids=proof?.payload.ids;
  if(!Array.isArray(ids)||proof?.payload.manifest!==manifest(posts)||ids.length!==posts.flatMap(p=>p.files).length)
    return {error:"The upload expired. Refresh and try again."};
  if(!await canPublish(posts)) return {error:"One of these accounts is disabled."};
  const db=getSupabaseAdmin();
  const groups=objects(posts,ids);
  // Verify on the storage origin in small groups before one atomic media insert.
  const files=groups.flat();
  for(let start=0;start<files.length;start+=4){
    const valid=await Promise.all(files.slice(start,start+4).map(async({file,key})=>{
      const r=await fetch(presignR2({key,method:"HEAD",isPrivate:!!posts[0].story}),{method:"HEAD",redirect:"error",
        cache:"no-store",signal:AbortSignal.timeout(6000)}).catch(()=>null);
      return r?.ok && Number(r.headers.get("content-length"))===file.size &&
        r.headers.get("content-type")?.split(";")[0]===file.type;
    }));
    if(valid.some(ok=>!ok)) return {error:"An upload could not be verified. Retry before publishing."};
  }

  if(posts[0].story){
    const batch=groups.map(([{id,file,type,key}],i)=>({
      id,owner_id:posts[i].owner,kind:type,body:posts[i].description.trim()||null,
      object_key:key,content_type:file.type,size_bytes:file.size,
    }));
    const {data,error}=await db.rpc("console_stories",{batch});
    if(error)return {error:error.code==="P0020"?"Each account can have up to 20 active stories.":"Could not publish stories. Retry this batch."};
    return {count:data};
  }

  const covers=groups.map(g=>g[0].src);
  const prior=await db.from("media").select("id,owner_id,storage_path").in("storage_path",covers);
  if(prior.error) return {error:"Could not check previous uploads. Retry."};
  if(prior.data.length){
    if(prior.data.length===posts.length && prior.data.every(r=>posts[covers.indexOf(r.storage_path)]?.owner===r.owner_id))
      return {count:prior.data.length};
    return {error:"Some files were already published. Check the profiles before retrying."};
  }

  const labels=new Map<string,string>();
  for(const p of posts) for(const tag of tagsFor(p.tags)) labels.set(slugify(tag),tag);
  const tags=await db.from("tags").upsert(Array.from(labels,([slug,label])=>({slug,label})),{onConflict:"slug",ignoreDuplicates:true});
  if(tags.error) return {error:"Could not save tags. Check your tags and retry."};
  const saved=await db.from("tags").select("label,slug").in("slug",Array.from(labels.keys()));
  if(saved.error) return {error:"Could not load saved tags."};
  for(const row of saved.data) labels.set(row.slug,row.label);
  const rows=groups.map((group,i)=>{
    const p=posts[i], single=group.length===1;
    return {
      owner_id:p.owner, audience:p.audience, description:p.description.trim(),
      title:p.description.trim().slice(0,80),tags:tagsFor(p.tags).map(t=>labels.get(slugify(t))!),
      storage_path:group[0].src,media_type:single?group[0].type:"carousel",
      duration_seconds:single && group[0].type==="video"?group[0].file.duration:null,
      carousel_items:single?null:group.map(({type,src,file})=>({type,src,...(file.caption.trim()?{caption:file.caption.trim()}:{})})),
    };
  });
  const result=await db.from("media").insert(rows).select("id,media_type,owner_id");
  if(result.error){
    console.error("[console] publish failed",result.error.code);
    return {error:"Could not publish. Retry this batch without selecting the files again."};
  }
  const videos=result.data.filter(row=>row.media_type==="video");
  if(videos.length)after(async()=>{
    const deadline=Date.now()+80000;
    const processNext=async()=>{
      while(videos.length&&Date.now()<deadline){
        const row=videos.shift()!;
        try{await createVideoThumbnail(row.id,row.owner_id);}
        catch{console.warn("[thumbnail] Admin upload deferred",{id:row.id});}
      }
    };
    await Promise.all([processNext(),processNext()]);
  });
  revalidatePath("/");
  return {count:result.data.length};
}


export async function POST(request: Request) {
  const host=process.env.ADMIN_HOST;
  if (!host || request.headers.get("host")!==host || request.headers.get("origin")!=="https://"+host)
    return new Response(null,{status:404});
  if (request.headers.get("content-type")?.split(";")[0]!=="application/json")
    return new Response(null,{status:415});
  const body=await request.json().catch(()=>null);
  if (!Array.isArray(body?.posts)) return new Response(null,{status:400});
  if (body.action==="prepare") return Response.json(await prepareBatch(body.posts));
  if (body.action==="publish" && typeof body.ticket==="string")
    return Response.json(await publishBatch(body.posts,body.ticket));
  return new Response(null,{status:400});
}
