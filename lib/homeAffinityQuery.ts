import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAffinity,type Signal } from "./homeRanking";
export async function loadHomeAffinity(db:SupabaseClient,viewer:string|null,session:Signal[]=[]){
 if(!viewer)return buildAffinity([],[],[]);
 try{
 const cutoff=new Date(Date.now()-30*86400000).toISOString();
 const [likes,saves]=await Promise.all([db.from("media_likes").select("media_id,created_at").eq("user_id",viewer).gte("created_at",cutoff).order("created_at",{ascending:false}).limit(24),db.from("media_bookmarks").select("media_id,created_at").eq("user_id",viewer).gte("created_at",cutoff).order("created_at",{ascending:false}).limit(24)]);
 const history:Signal[]=[...(likes.data||[]).map(r=>({id:Number(r.media_id),at:Date.parse(r.created_at),kind:"like" as const})),...(saves.data||[]).map(r=>({id:Number(r.media_id),at:Date.parse(r.created_at),kind:"bookmark" as const}))];
 const ids=[...new Set([...session,...history].map(s=>s.id))].filter(id=>Number.isSafeInteger(id)&&id>0).slice(0,128);
 const rows=ids.length?await db.from("media").select("id,owner_id,tags").in("id",ids):{data:[]};
 return buildAffinity(rows.data||[],history,session);
 }catch{return buildAffinity([],[],[]);}
}
