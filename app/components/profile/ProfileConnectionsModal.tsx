"use client";
import { useEffect,useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Dialog,DialogContent,DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { VerifiedBadgeIcon } from "@/app/components/icons/VerifiedBadgeIcon";
import { toggleFollowUser } from "@/lib/actions/social";
import { createClient } from "@/lib/supabase/client";
export type ConnectionTab="verified"|"followers"|"following";
type Person={id:string;username:string;avatar_url:string|null;bio:string|null;verified:boolean;following:boolean;followsYou:boolean};
const tabs:{key:ConnectionTab;label:string}[]=[{key:"verified",label:"Verified Followers"},{key:"followers",label:"Followers"},{key:"following",label:"Following"}];
const pageSize=30;
async function fetchPage(profileId:string,tab:ConnectionTab,offset:number,viewerId:string|null){
 const db=createClient(),follower=tab!=="following";
 const relation=follower?"follows_follower_id_fkey":"follows_followee_id_fkey";
 let query=db.from("follows").select("id,person:profiles!"+relation+"!inner(id,username,avatar_url,bio,verified)").eq(follower?"followee_id":"follower_id",profileId).order("id",{ascending:false});
 if(tab==="verified")query=query.eq("person.verified",true);
 const {data,error}=await query.range(offset,offset+pageSize);
 if(error)throw Error("Could not load connections.");
 const rows=(data??[]).slice(0,pageSize).map((r:any)=>Array.isArray(r.person)?r.person[0]:r.person).filter(Boolean) as Omit<Person,"following"|"followsYou">[];
 const ids=rows.map(r=>r.id),out=new Set<string>(),incoming=new Set<string>();
 if(viewerId&&ids.length){
  const [a,b]=await Promise.all([db.from("follows").select("followee_id").eq("follower_id",viewerId).in("followee_id",ids),db.from("follows").select("follower_id").eq("followee_id",viewerId).in("follower_id",ids)]);
  if(a.error||b.error)throw Error("Could not load follow status.");
  for(const row of a.data??[])out.add(row.followee_id);for(const row of b.data??[])incoming.add(row.follower_id);
 }
 return {people:rows.map(r=>({...r,following:out.has(r.id),followsYou:incoming.has(r.id)})),more:(data??[]).length>pageSize};
}
export default function ProfileConnectionsModal({username,profileId,viewerId,initialTab,onClose,onFollowChange}:{username:string;profileId:string;viewerId:string|null;initialTab:ConnectionTab;onClose:()=>void;onFollowChange:()=>void}){
 const [tab,setTab]=useState(initialTab);
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}><DialogContent showCloseButton={false} aria-describedby={undefined} className="flex h-[min(76dvh,680px)] max-h-[90dvh] w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden rounded-xl border-white/15 bg-black p-0 text-white sm:max-w-[600px]">
 <header className="relative flex shrink-0 items-center justify-center border-b border-white/10 px-12 py-3"><button type="button" onClick={onClose} aria-label="Close connections" className="absolute left-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full hover:bg-white/10"><ChevronLeft size={22}/></button><div className="min-w-0 text-center"><DialogTitle className="truncate text-base font-semibold">{username}</DialogTitle><p className="truncate text-xs text-white/55">@{username}</p></div></header>
 <div role="tablist" aria-label="Connections" className="grid shrink-0 grid-cols-3 border-b border-white/15">{tabs.map(t=><button key={t.key} type="button" role="tab" aria-selected={tab===t.key} onClick={()=>setTab(t.key)} className={"relative min-w-0 px-1 py-4 text-xs sm:text-sm "+(tab===t.key?"font-semibold text-white after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-full after:bg-[#4266d8]":"text-white/55 hover:bg-white/5")}>{t.label}</button>)}</div>
 <ConnectionList key={tab+":"+profileId+":"+viewerId} tab={tab} profileId={profileId} viewerId={viewerId} onFollowChange={onFollowChange}/></DialogContent></Dialog>;
}
function ConnectionList({tab,profileId,viewerId,onFollowChange}:{tab:ConnectionTab;profileId:string;viewerId:string|null;onFollowChange:()=>void}){
 const [people,setPeople]=useState<Person[]>([]),[loading,setLoading]=useState(true),[more,setMore]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState<string|null>(null);
 const offset=useRef(0),alive=useRef(true),running=useRef(false);const router=useRouter();
 const load=async()=>{if(running.current)return;running.current=true;setLoading(true);setError("");try{const result=await fetchPage(profileId,tab,offset.current,viewerId);if(!alive.current)return;offset.current+=result.people.length;setPeople(prev=>[...prev,...result.people.filter(p=>!prev.some(x=>x.id===p.id))]);setMore(result.more);}catch(e){if(alive.current)setError(e instanceof Error?e.message:"Could not load connections.");}finally{running.current=false;if(alive.current)setLoading(false);}};
 useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;};},[]);
 const toggle=async(p:Person)=>{if(!viewerId){router.push("/auth/login");return;}if(busy||p.id===viewerId)return;setBusy(p.id);setError("");try{const result=await toggleFollowUser(p.id);if(alive.current)setPeople(prev=>prev.map(row=>row.id===p.id?{...row,following:result.following}:row));onFollowChange();}catch{if(alive.current)setError("Could not update follow status.");}finally{if(alive.current)setBusy(null);}};
 return <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
 {people.map(p=><div key={p.id} className="flex items-start gap-3 px-3 py-3 sm:px-4"><a href={"/"+encodeURIComponent(p.username)} aria-label={"View "+p.username} className="shrink-0"><img src={p.avatar_url||"/avatar-placeholder.png"} onError={e=>{if(!e.currentTarget.src.endsWith("/avatar-placeholder.png"))e.currentTarget.src="/avatar-placeholder.png";}} loading="lazy" alt="" className="h-10 w-10 rounded-full bg-white/10 object-cover"/></a><div className="min-w-0 flex-1"><a href={"/"+encodeURIComponent(p.username)} className="flex min-w-0 items-center gap-1 font-semibold hover:underline"><span className="truncate text-sm">{p.username}</span>{p.verified&&<span className="shrink-0"><VerifiedBadgeIcon/></span>}</a><div className="flex flex-wrap items-center gap-1.5 text-xs text-white/55"><span className="max-w-full truncate">@{p.username}</span>{p.followsYou&&<span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">Follows you</span>}</div>{p.bio&&<p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm leading-5 text-white/85">{p.bio}</p>}</div>{p.id!==viewerId&&<button type="button" disabled={busy!==null} onClick={()=>void toggle(p)} className={"mt-1 min-w-[76px] shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-55 "+(p.following?"border border-white/20 bg-transparent text-white hover:bg-white/10":"bg-[#4266d8] text-white hover:bg-[#3555bd]")}>{busy===p.id?"Saving…":p.following?"Following":"Follow"}</button>}</div>)}
 {loading&&<div role="status" aria-label="Loading connections">{Array.from({length:people.length?3:7},(_,i)=><div key={i} className="flex items-start gap-3 px-4 py-3"><Skeleton className="h-10 w-10 shrink-0 rounded-full bg-white/10"/><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3 w-28 bg-white/10"/><Skeleton className="h-3 w-20 bg-white/10"/><Skeleton className="h-3 w-full max-w-[220px] bg-white/10"/></div><Skeleton className="h-8 w-20 shrink-0 rounded-full bg-white/10"/></div>)}</div>}
 {!loading&&!error&&!people.length&&<p className="px-6 py-12 text-center text-sm text-white/55">{tab==="following"?"Not following anyone yet.":tab==="verified"?"No verified followers yet.":"No followers yet."}</p>}
 {error&&<p role="alert" className="px-4 py-3 text-sm text-red-300">{error}</p>}
 {!loading&&(more||error)&&<button type="button" onClick={()=>void load()} className="mx-auto mb-4 mt-2 block rounded-full border border-white/15 px-5 py-2 text-sm text-[#8ea4ff]">{error?"Retry":"Load more"}</button>}</div>;
}
