"use client";
import {useStyle} from "@/app/components/Rewards";
import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {Plus} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
type Ring={owner_id:string;username:string;avatar_url:string|null;latest:string;unseen:boolean;following:boolean};
const Context=createContext<{rings:Ring[];viewer:string|null}>({rings:[],viewer:null});
export const useStories=()=>useContext(Context);
export default function StoryProvider({children}:{children:ReactNode}){
 const pathname=usePathname(),[state,setState]=useState<{rings:Ring[];viewer:string|null}>({rings:[],viewer:null});
 useEffect(()=>{let active=true;setState({rings:[],viewer:null});void (async()=>{try{const {data:{user}}=await createClient().auth.getUser();if(!user||user.is_anonymous)return;const r=await fetch("/api/stories?mode=rings",{cache:"no-store"});if(!r.ok)return;const data=await r.json();if(active)setState(data);}catch{}})();return()=>{active=false;};},[pathname]);
 return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function StoryAvatar({username,src,size=40,ownerId,className="",profilePage=false}:{username:string;src?:string|null;size?:number;ownerId?:string|null;className?:string;profilePage?:boolean}){
 const style=useStyle(username);const {rings}=useStories();const story=rings.find(r=>ownerId?r.owner_id===ownerId:r.username===username);const href=story?"/stories/"+encodeURIComponent(username):"/"+encodeURIComponent(username);
 return <a data-ring={style.Avatar} href={href} aria-label={story?"View "+username+"'s stories":"View "+username+"'s profile"} className={"inline-flex shrink-0 items-center justify-center rounded-full "+className} style={{width:size,height:size,padding:story?2:0,background:story?(story.unseen?"linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)":"#4a4a4a"):"transparent"}}><img src={src||"/avatar-placeholder.png"} alt={profilePage?username:""} className="h-full w-full rounded-full object-cover" style={{border:story?"2px solid #0b0d10":"none"}}/></a>;
}
export function StoryTray(){const {rings,viewer}=useStories();const items=rings.filter(r=>r.following&&r.owner_id!==viewer);const own=rings.find(r=>r.owner_id===viewer);return viewer?<div className="flex items-start gap-4 overflow-x-auto border-b border-white/10 px-2 py-4 [scrollbar-width:none]"><div className="flex w-[72px] shrink-0 flex-col items-center gap-1"><a href="/upload?story=1" aria-label="Add story" className="flex h-[64px] w-[64px] shrink-0 items-center justify-center rounded-full border border-white/20 p-0 text-white/80"><Plus aria-hidden="true" size={30} strokeWidth={1.8} className="block shrink-0"/></a><span className="text-xs">Add story</span></div>{own&&<div className="flex w-[72px] shrink-0 flex-col items-center gap-1"><StoryAvatar username={own.username} src={own.avatar_url} ownerId={own.owner_id} size={64}/><span className="text-xs">Your story</span></div>}{items.map(r=><div key={r.owner_id} className="flex w-[72px] shrink-0 flex-col items-center gap-1"><StoryAvatar username={r.username} src={r.avatar_url} ownerId={r.owner_id} size={64}/><span className="w-full truncate text-center text-xs">{r.username}</span></div>)}</div>:null;}
