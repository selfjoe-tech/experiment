"use client";
import {createContext,useContext,useEffect,useState,useCallback,useRef,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {Heart,Check,X} from "lucide-react";
import {Dialog,DialogContent,DialogTitle} from "@/components/ui/dialog";
import {createClient} from "@/lib/supabase/client";
import {toggleFollowUser} from "@/lib/actions/social";
import {relativePostTime} from "@/lib/postTime";
import {CountBadge,countLabel,useMessageAlerts,MessageAlertSetting} from "./MessageAlerts";
import DailyRecommendation from "./DailyRecommendation";
type Event={event_id:string;kind:"follow"|"like"|"post";actor_id:string;username:string;avatar_url:string|null;media_id:number|null;media_type:string|null;preview:string|null;created_at:string;unread:boolean};
type Suggestion={id:string;username:string;avatar_url:string|null;verified:boolean};
type Removal={media_id:number;media_type:string;reason:string;posted_at:string|null;created_at:string;unread:boolean};
type Payload={removals:Removal[];events:Event[];suggestions:Suggestion[];viewer:string|null;checkedAt:string};
const Context=createContext({suggestions:[] as Suggestion[],followed:[] as string[],busy:null as string|null,follow:async (_p:Suggestion)=>{},suggestionsReady:false,followError:false,unread:0,messages:0,open:()=>{}});
export const useActivity=()=>useContext(Context);
const path=(e:Event)=>e.kind==="follow"?"/"+encodeURIComponent(e.username):"/"+(e.media_type==="carousel"?"carousel":e.media_type==="image"?"image":"watch")+"/"+e.media_id;
const avatar=(url:string|null)=>url||"/avatar-placeholder.png";
export function ActivityButton(){const a=useActivity();return <button type="button" onClick={a.open} aria-label={a.unread?"Notifications, "+countLabel(a.unread)+" unread":"Notifications"} className="relative grid h-9 w-8 place-items-center"><Heart size={23} strokeWidth={1.8}/><CountBadge count={a.unread}/></button>}
export default function ActivityProvider({children}:{children:ReactNode}){
 const pathname=usePathname(),[data,setData]=useState<Payload|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(false),[visible,setVisible]=useState(false),[followed,setFollowed]=useState<string[]>([]),[busy,setBusy]=useState<string|null>(null);
 const {counts,toast,background}=useMessageAlerts();
 const [followError,setFollowError]=useState(false);
 const generation=useRef(0);
 const load=useCallback(async()=>{const run=++generation.current;setLoading(true);setError(false);setData(null);setFollowed([]);
  try{const db=createClient();const {data:{user}}=await db.auth.getUser();if(!user||user.is_anonymous){if(run===generation.current)setData({events:[],removals:[],suggestions:[],viewer:null,checkedAt:""});return;}const {data:result,error}=await db.rpc("load_activity_v2");if(error)throw error;if(run===generation.current)setData(result as Payload);}
  catch{if(run===generation.current)setError(true);}finally{if(run===generation.current)setLoading(false);}
 },[]);
 useEffect(()=>{setVisible(false);void load();return()=>{generation.current++;};},[pathname,load]);
 useEffect(()=>{if(!visible||!data?.viewer||![...data.events,...data.removals].some(e=>e.unread))return;const db=createClient();
  void db.from("activity_read_state").upsert({user_id:data.viewer,read_through:data.checkedAt},{onConflict:"user_id"}).then(({error})=>{if(!error)setData(d=>d&&d.checkedAt===data.checkedAt?{...d,removals:d.removals.map(e=>({...e,unread:false})),events:d.events.map(e=>({...e,unread:false}))}:d);});
 },[visible,data]);
 const unread=(data?.events.filter(e=>e.unread).length||0)+(data?.removals.filter(e=>e.unread).length||0)+counts.alerts;
 useEffect(()=>{
  if(!data?.viewer||visible)return;
  let active=true;
  const sync=async()=>{
   if(document.hidden)return;
   const {data:next,error}=await createClient().rpc("load_activity_v2");
   if(active&&!error&&next?.viewer===data.viewer)setData(next as Payload);
  };
  const timer=window.setInterval(sync,60000);
  document.addEventListener("visibilitychange",sync);
  return()=>{active=false;clearInterval(timer);document.removeEventListener("visibilitychange",sync);};
 },[data?.viewer,visible]);
 async function follow(p:Suggestion){if(busy)return;setFollowError(false);setBusy(p.id);try{const r=await toggleFollowUser(p.id);setFollowed(v=>r.following?[...v,p.id]:v.filter(i=>i!==p.id));}catch{setFollowError(true);}finally{setBusy(null);}}
 return <Context.Provider value={{suggestions:data?.suggestions??[],suggestionsReady:!!data||error,followed,busy,follow,followError,unread,messages:counts.total,open:()=>{setVisible(true);void load();}}}>{children}
 {background&&<iframe key={background} hidden aria-hidden="true" tabIndex={-1} title="Encrypted message delivery"
   referrerPolicy="no-referrer" src={"https://messages.goongram.com/delivery.html#"+encodeURIComponent(background)}/>}
 {toast&&!visible&&<a role="status" href="https://messages.goongram.com/" rel="noreferrer" className="fixed left-1/2 top-16 z-[150] -translate-x-1/2 whitespace-nowrap rounded-full bg-[#4266d8] px-5 py-3 text-sm font-semibold text-white shadow-lg">New message · Open Messages</a>}<Dialog open={visible} onOpenChange={setVisible}><DialogContent showCloseButton={false} className="flex max-h-[85dvh] w-[calc(100%-1rem)] max-w-[460px] flex-col overflow-hidden rounded-xl border border-white/10 bg-[#111216] p-0 text-white"><header className="flex items-center justify-between border-b border-white/10 px-5 py-4"><DialogTitle className="text-xl font-bold">Notifications</DialogTitle><button aria-label="Close" onClick={()=>setVisible(false)}><X size={23}/></button></header><div className="min-h-0 overflow-y-auto px-4 pb-5">
 {loading?<div className="space-y-4 py-5">{Array.from({length:5},(_,i)=><div key={i} className="flex animate-pulse items-center gap-3"><div className="h-11 w-11 rounded-full bg-white/10"/><div className="flex-1 space-y-2"><div className="h-3 w-3/4 rounded bg-white/10"/><div className="h-2 w-1/2 rounded bg-white/10"/></div></div>)}</div>:error?<div className="py-8 text-center text-sm">Could not load activity. <button onClick={()=>void load()} className="text-[#8ea4ff]">Retry</button></div>:!data?.viewer?<a href="/auth/login" className="block py-8 text-center text-[#8ea4ff]">Log in to see notifications</a>:<>
 {counts.alerts>0&&<a href="https://messages.goongram.com/" rel="noreferrer" className="block rounded-xl bg-white/5 p-3 text-sm font-semibold">{countLabel(counts.alerts)} unread {counts.alerts===1?"message":"messages"}</a>}
 {process.env.NEXT_PUBLIC_DM_ENABLED!=="false"&&<MessageAlertSetting viewer={data.viewer}/>}
 {data.removals.length>0&&<section aria-label="Post removals" className="mt-3 space-y-2">
   {data.removals.map(n=><article key={n.media_id} className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-sm">
     <div className="flex items-center justify-between gap-2"><strong>Goongram removed your {n.media_type==="image"?"photo":n.media_type==="carousel"?"carousel":"video"}</strong>
       <span className="shrink-0 text-xs text-white/60">{relativePostTime(n.created_at)}</span></div>
     <p className="mt-1 text-xs text-white/60">Post #{n.media_id}{n.posted_at&&" · Posted "+new Date(n.posted_at).toLocaleDateString()}</p>
     <p className="mt-2 whitespace-pre-wrap break-words">{n.reason}</p>
   </article>)}
 </section>}
 <h3 className="pb-3 pt-4 font-semibold">Recent activity</h3>{!data.events.length&&!data.removals.length&&<p className="py-5 text-sm text-white/50">No recent notifications.</p>}{data.events.map(e=><div key={e.event_id} className="flex items-center gap-3 py-3"><a href={"/"+encodeURIComponent(e.username)}><img src={avatar(e.avatar_url)} alt="" className="h-11 w-11 rounded-full object-cover"/></a><a href={path(e)} className="min-w-0 flex-1 text-sm"><b>{e.username}</b> {e.kind==="follow"?"started following you.":e.kind==="like"?"liked your "+(e.media_type==="image"?"photo":e.media_type==="carousel"?"post":"video")+".":"shared a new "+(e.media_type==="image"?"photo":e.media_type==="carousel"?"post":"video")+"."} <span className="text-white/45">{relativePostTime(e.created_at)}</span></a>{e.preview&&/^https:\/\/media\.goongram\.com\//.test(e.preview)&&<a href={path(e)}><img src={e.preview} alt="" className="h-11 w-11 rounded object-cover"/></a>}{e.unread&&<div className="h-2 w-2 rounded-full bg-[#4266d8]"/>}</div>)}
 <h3 className="border-t border-white/10 pb-3 pt-4 font-semibold">Suggested for you</h3>{followError&&<p role="alert">Could not update your follow. Try again.</p>}{data.suggestions.map(p=><div className="flex items-center gap-3 py-2" key={p.id}><a href={"/"+encodeURIComponent(p.username)}><img src={avatar(p.avatar_url)} alt="" className="h-10 w-10 rounded-full object-cover"/></a><a href={"/"+encodeURIComponent(p.username)} className="min-w-0 flex-1 truncate text-sm font-semibold">{p.username} {p.verified&&<Check size={13} className="inline text-[#8ea4ff]"/>}</a><button disabled={!!busy} onClick={()=>void follow(p)} className="rounded-md bg-[#4266d8] px-3 py-1.5 text-xs font-semibold">{followed.includes(p.id)?"Following":"Follow"}</button></div>)}</>}
 </div>{data?.viewer&&<DailyRecommendation key={data.viewer} viewer={data.viewer} show/>}</DialogContent></Dialog>{data?.viewer&&!visible&&<DailyRecommendation key={"background:"+data.viewer} viewer={data.viewer} show={false}/>}</Context.Provider>;
}

