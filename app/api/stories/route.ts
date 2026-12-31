import { cleanHighlightFiles } from "@/lib/server/highlightCleanup";
import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {getSupabaseAdmin} from "@/lib/supabaseAdmin";
import {presignR2,deleteR2Object} from "@/lib/server/r2";
import {MEDIA_MIME,validateSelection} from "@/lib/carousels";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{"Cache-Control":"private, no-store"}});
type Row={id:string;owner_id:string;kind:string;body:string|null;background:string;object_key:string|null;content_type:string|null;size_bytes:number|null;created_at:string;expires_at:string;published:boolean};
function safeKey(row:Row){return !!row.object_key&&row.object_key.startsWith("stories/"+row.owner_id+"/"+row.id+".")&&/^stories\/[0-9a-f-]+\/[0-9a-f-]+\.(jpg|png|webp|gif|avif|mp4|webm|mov)$/i.test(row.object_key);}
async function removeExpired(){
 try{const admin=getSupabaseAdmin();const {data,error}=await admin.from("stories").select("*").lt("expires_at",new Date().toISOString()).order("expires_at").limit(8);if(error)return;
 for(const row of (data||[]) as Row[]){try{if(row.object_key){if(!safeKey(row))continue;await deleteR2Object(row.object_key,true);}await admin.from("stories").delete().eq("id",row.id).lt("expires_at",new Date().toISOString());}catch{/* Retry on another page load; R2 lifecycle is the fallback. */}}
 }catch{/* A cleanup failure must not prevent reading active stories. */}
}
async function auth(){const db=await createClient();const {data:{user}}=await db.auth.getUser();return {db,user:user&&!user.is_anonymous?user:null};}
// Only the isolated messages origin can read cross-origin story previews.
// The caller's Supabase session and story RLS still determine visibility.
async function storyReference(id:string) {
 const send=(body:unknown,status=200)=>{
   const result=response(body,status);
   result.headers.set("Access-Control-Allow-Origin","https://messages.goongram.com");
   result.headers.set("Access-Control-Allow-Credentials","true");
   return result;
 };
 try{
   if(!uuid.test(id))return send({},400);
   const {db,user}=await auth();
   if(!user)return send({},401);
   const {data,error}=await db.from("stories").select("*").eq("id",id)
     .eq("published",true).gt("expires_at",new Date().toISOString()).maybeSingle();
   if(error)return send({},503);
   const row=data as Row|null;
   if(!row || (row.object_key&&!safeKey(row)))return send({},404);
   const seconds=Math.floor((Date.parse(row.expires_at)-Date.now())/1000);
   if(seconds<1)return send({},404);
   const {data:profile}=await db.from("profiles").select("username").eq("id",row.owner_id).maybeSingle();
   if(!profile?.username)return send({},404);
   const src=row.object_key?presignR2({key:row.object_key,method:"GET",expires:Math.min(900,seconds),isPrivate:true}):null;
   return send({id:row.id,owner:row.owner_id,username:profile.username,viewer:user.id,kind:row.kind,
     expires:row.expires_at,src,body:row.kind==="text"?row.body:null});
 }catch{return send({},503);}
}
export async function GET(req:NextRequest){
 const reference=req.nextUrl.searchParams.get("reference");
 if(reference!==null)return storyReference(reference);
 try{const {db,user}=await auth();if(!user)return response({error:"Sign in to view stories."},401);
 const mode=req.nextUrl.searchParams.get("mode");
 if(mode==="rings"){await Promise.allSettled([removeExpired(),cleanHighlightFiles()]);const {data,error}=await db.rpc("story_rings_v1");if(error)throw error;return response({rings:data||[],viewer:user.id});}
 const username=req.nextUrl.searchParams.get("username");const {data:follows,error:fe}=mode==="profile"?{data:[],error:null}:await db.from("follows").select("followee_id").eq("follower_id",user.id).limit(500);if(fe)throw fe;
 const ids=new Set<string>([user.id,...(follows||[]).map(f=>String(f.followee_id))]);
 let selectedId:string|null=null;if(username&&username.length<=100){const {data}=await db.from("profiles").select("id").eq("username",username).maybeSingle();if(data){selectedId=data.id;ids.add(data.id);}}
 if(mode==="profile"){ids.clear();if(!selectedId)return response({stories:[]});ids.add(selectedId);}
 const {data:rows,error}=await db.from("stories").select("id,owner_id,kind,body,background,object_key,content_type,size_bytes,created_at,expires_at,published").in("owner_id",[...ids]).eq("published",true).gt("expires_at",new Date().toISOString()).order("created_at",{ascending:true}).limit(200);
 if(error)throw error;const active=(rows||[]) as Row[];const owners=[...new Set(active.map(r=>r.owner_id))];const storyIds=active.map(r=>r.id);
 const [people,views,likes]=await Promise.all([owners.length?db.from("profiles").select("id,username,avatar_url,verified").in("id",owners):Promise.resolve({data:[]}),storyIds.length?db.from("story_views").select("story_id").eq("user_id",user.id).in("story_id",storyIds):Promise.resolve({data:[]}),storyIds.length?db.from("story_likes").select("story_id").eq("user_id",user.id).in("story_id",storyIds):Promise.resolve({data:[]})]);
 const profiles=new Map((people.data||[]).map(p=>[p.id,p]));const seen=new Set((views.data||[]).map(v=>v.story_id)),liked=new Set((likes.data||[]).map(v=>v.story_id));
 return response({viewer:user.id,selectedId,stories:active.flatMap(row=>{const owner=profiles.get(row.owner_id);const seconds=Math.floor((Date.parse(row.expires_at)-Date.now())/1000);if(!owner||seconds<1)return [];if(row.object_key&&!safeKey(row))return [];const src=row.object_key?presignR2({key:row.object_key,method:"GET",expires:Math.min(3600,seconds),isPrivate:true}):null;return [{id:row.id,owner_id:row.owner_id,kind:row.kind,body:row.body,background:row.background,created_at:row.created_at,expires_at:row.expires_at,src,owner,seen:seen.has(row.id),liked:liked.has(row.id)}];})});
 }catch(e){console.error("story load failed",e instanceof Error?e.message:"database error");return response({error:"Could not load stories."},503);}
}
export async function POST(req:NextRequest){
 try{const {db,user}=await auth();if(!user)return response({error:"Sign in to create stories."},401);
 const b=await req.json().catch(()=>null);if(!b||typeof b.action!=="string")return response({error:"Invalid request."},400);
 if(b.action==="view"||b.action==="like"){
  if(typeof b.id!=="string"||!uuid.test(b.id))return response({error:"Invalid story."},400);
  const {data:s}=await db.from("stories").select("id").eq("id",b.id).maybeSingle();if(!s)return response({error:"Story expired or unavailable."},404);
  const table=b.action==="view"?"story_views":"story_likes";
  if(b.action==="like"&&b.liked===false){const {error}=await db.from(table).delete().eq("story_id",b.id).eq("user_id",user.id);if(error)throw error;}
  else{const {error}=await db.from(table).upsert({story_id:b.id,user_id:user.id},{onConflict:"story_id,user_id",ignoreDuplicates:true});if(error)throw error;}
  return response({ok:true});
 }
 const admin=getSupabaseAdmin();
 if(b.action==="reserve"||b.action==="text"){
  const {count,error:countError}=await admin.from("stories").select("id",{count:"exact",head:true}).eq("owner_id",user.id).gt("expires_at",new Date().toISOString());if(countError)throw countError;if((count||0)>=20)return response({error:"You can add up to 20 stories in 24 hours."},429);
  const body=typeof b.body==="string"?b.body.trim().slice(0,500):null,background=typeof b.background==="string"&&/^#[0-9a-f]{6}$/i.test(b.background)?b.background:"#202124";
  if(b.action==="text"){if(!body)return response({error:"Enter story text."},400);const {error}=await admin.from("stories").insert({owner_id:user.id,kind:"text",body,background,published:true});if(error)throw error;return response({ok:true});}
  const type=typeof b.contentType==="string"?b.contentType:"",size=Number(b.size),ext=MEDIA_MIME[type];const kind=type.startsWith("video/")?"video":"image";if(validateSelection([{type,size}]))return response({error:"Unsupported file or size."},400);
  const id=crypto.randomUUID(),key="stories/"+user.id+"/"+id+"."+ext;
  const signedUrl=presignR2({key,method:"PUT",contentType:type,expires:kind==="video"?3600:600,isPrivate:true});
  const {error}=await admin.from("stories").insert({id,owner_id:user.id,kind,body,background,object_key:key,content_type:type,size_bytes:size});if(error)throw error;return response({id,signedUrl,contentType:type});
 }
 if(typeof b.id!=="string"||!uuid.test(b.id))return response({error:"Invalid story."},400);
 const {data:found,error}=await admin.from("stories").select("*").eq("id",b.id).eq("owner_id",user.id).maybeSingle();if(error)throw error;if(!found)return response({error:"Story not found."},404);const row=found as Row;
 if(b.action==="publish"){
  if(row.published)return response({ok:true});if(!safeKey(row)||Date.parse(row.expires_at)<=Date.now())return response({error:"Upload expired."},409);
  const head=await fetch(presignR2({key:row.object_key!,method:"HEAD",isPrivate:true}),{method:"HEAD",cache:"no-store"});
  if(!head.ok||Number(head.headers.get("content-length"))!==row.size_bytes||head.headers.get("content-type")?.split(";")[0]!==row.content_type)return response({error:"Story upload could not be verified."},409);
  const {error}=await admin.from("stories").update({published:true}).eq("id",row.id).eq("owner_id",user.id).gt("expires_at",new Date().toISOString());if(error)throw error;return response({ok:true});
 }
 if(b.action==="delete"){
  // Hide first, then remove object. Expired row remains retryable if storage deletion fails.
  const {error}=await admin.from("stories").update({published:false,expires_at:new Date().toISOString()}).eq("id",row.id).eq("owner_id",user.id);if(error)throw error;
  if(row.object_key&&safeKey(row))await deleteR2Object(row.object_key,true);
  const {error:del}=await admin.from("stories").delete().eq("id",row.id).eq("owner_id",user.id);if(del)throw del;return response({ok:true});
 }
 return response({error:"Unknown action."},400);
 }catch(e){console.error("story write failed",e instanceof Error?e.message:"database error");return response({error:"Could not save story. Try again."},503);}
}
