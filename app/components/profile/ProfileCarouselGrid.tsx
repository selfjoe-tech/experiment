"use client";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";
import {parseCarouselItems,type CarouselItem} from "@/lib/carousels";
import {Layers} from "lucide-react";
import type {SortKey} from "@/app/components/explore/SortDropdown";
const db=createClient();
type Row={id:number;items:CarouselItem[]};
export default function ProfileCarouselGrid({username,sortBy}:{username:string;sortBy:SortKey}){
 const [rows,setRows]=useState<Row[]>([]),[page,setPage]=useState(0),[loading,setLoading]=useState(true),[more,setMore]=useState(false),[error,setError]=useState("");
 useEffect(()=>{setPage(0);setRows([]);},[username,sortBy]);
 useEffect(()=>{let active=true;setLoading(true);setError("");
 (async()=>{const profile=await db.from("profiles").select("id").eq("username",username).maybeSingle();if(profile.error)throw profile.error;if(!profile.data){if(active)setMore(false);return;}
 let query=db.from("media").select("id,carousel_items").eq("owner_id",profile.data.id).eq("media_type","carousel");
 query=query.order(String(sortBy)==="trending"?"view_count":"created_at",{ascending:String(sortBy)==="oldest"}).order("id",{ascending:false});
 const result=await query.range(page*12,page*12+11);if(result.error)throw result.error;if(!active)return;
 const next=(result.data||[]).map(r=>({id:Number(r.id),items:parseCarouselItems(r.carousel_items)})).filter(r=>r.items.length>1);
 setRows(prev=>page===0?next:[...prev,...next.filter(r=>!prev.some(p=>p.id===r.id))]);setMore((result.data||[]).length===12);
 })().catch(()=>{if(active)setError("Could not load carousels.");}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[username,sortBy,page]);
 return <div><div className="grid grid-cols-3 gap-1 lg:grid-cols-4">{rows.map(r=><a key={r.id} href={"/carousel/"+r.id} className="relative aspect-square overflow-hidden bg-white/5">
 {r.items[0].type==="image"?<img src={r.items[0].src} alt="Carousel cover" loading="lazy" className="h-full w-full object-cover"/>:<div className="grid h-full place-items-center text-white/50"><Layers size={25}/></div>}
 <span className="absolute right-2 top-2 flex items-center gap-1 rounded bg-black/60 px-2 py-1 text-xs"><Layers size={13}/>{r.items.length}</span></a>)}</div>
 {loading&&<p className="py-8 text-center text-sm text-white/50">Loading carousels…</p>}
 {error&&<p role="alert" className="py-8 text-center text-sm text-red-300">{error}</p>}
 {!loading&&!error&&!rows.length&&<p className="py-10 text-center text-sm text-white/50">No carousels yet.</p>}
 {!loading&&more&&<button type="button" onClick={()=>setPage(p=>p+1)} className="mx-auto my-4 block rounded-lg border border-white/20 px-5 py-2 text-sm">Load more</button>}</div>;
}
