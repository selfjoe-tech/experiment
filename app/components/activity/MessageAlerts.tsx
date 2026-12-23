"use client";
import {useEffect,useState} from "react";
import {createClient} from "@/lib/supabase/client";

export const countLabel=(n:number)=>n>20?"20+":String(n);
export function CountBadge({count}:{count:number}){
 if(!count)return null;
 return <span aria-hidden="true" className="pointer-events-none absolute -right-2 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#4266d8] px-1 text-[10px] font-bold leading-none tabular-nums text-white ring-2 ring-[#0b0d10]">{countLabel(count)}</span>;
}
type Counts={total:number;alerts:number;latest:string};
const empty:Counts={total:0,alerts:0,latest:"0"};
const pref=(id:string)=>"dm-alerts:"+id;
function enabled(id:string){try{return localStorage.getItem(pref(id))==="on"}catch{return false}}
export function useMessageAlerts(){
 const [background,setBackground]=useState("");
 const [counts,setCounts]=useState(empty);
 const [toast,setToast]=useState(false);
 useEffect(()=>{
  if(process.env.NEXT_PUBLIC_DM_ENABLED==="false")return;
  const db=createClient();
  let stopped=false,viewer="",epoch=0,high:string|undefined,serial=0;
  let channel:ReturnType<typeof db.channel>|undefined;
  let hide:number|undefined;
  async function update(){
   if(!viewer||stopped)return;
   const seq=++serial,id=viewer;
   const {data,error}=await db.rpc("dm_unread_counts_v1");
   if(stopped||seq!==serial||viewer!==id||error||!data)return;
   // Enrolled browsers can supply encrypted history even with an empty outbox.
   // A history-only frame must never create a new device or send queued messages.
   setBackground(data.background ? id : id + ".history");
   const next=data as Counts;
   setCounts(old=>old.total===next.total&&old.latest===next.latest&&old.alerts===next.alerts?old:next);
   if(!next.alerts)setToast(false);
   const fresh=high!==undefined&&BigInt(next.latest)>BigInt(high);
   if(high===undefined||fresh)high=next.latest;
   if(!fresh||!next.alerts)return;
   if(!document.hidden){
    setToast(true);window.clearTimeout(hide);hide=window.setTimeout(()=>setToast(false),5000);
   }
   if(enabled(id)&&"Notification" in window&&Notification.permission==="granted"&&"serviceWorker" in navigator){
    const registration=await navigator.serviceWorker.getRegistration();
    if(!stopped&&id===viewer&&seq===serial&&registration?.active)
     await registration.showNotification("Goongram",{body:"You have a new message.",tag:"goongram-dm",data:{kind:"messages"}}).catch(()=>{});
   }
  }
  function connect(id:string){
   if(stopped||id===viewer)return;
   setBackground("");viewer=id;epoch++;serial++;high=undefined;setCounts(empty);setToast(false);
   if(channel)void db.removeChannel(channel);
   if(!id)return;
   const run=epoch;
   window.setTimeout(()=>{
    if(stopped||epoch!==run)return;
    void update();
    channel=db.channel("dm-account:"+id,{config:{private:true}}).on("broadcast",{event:"refresh"},()=>void update()).subscribe();
   },0);
  }
  const {data:{subscription}}=db.auth.onAuthStateChange((_,session)=>connect(session&&!session.user.is_anonymous?session.user.id:""));
  const resume=()=>{if(!document.hidden)void update();};
  const timer=window.setInterval(resume,30000);
  window.addEventListener("pageshow",resume);
  window.addEventListener("focus",resume);
  document.addEventListener("visibilitychange",resume);
  return ()=>{stopped=true;subscription.unsubscribe();if(channel)void db.removeChannel(channel);
   clearTimeout(hide);clearInterval(timer);window.removeEventListener("pageshow",resume);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);};
 },[]);
 return {counts,toast,background};
}
export function MessageAlertSetting({viewer}:{viewer:string}){
 const [on,setOn]=useState(false),[hint,setHint]=useState("");
 useEffect(()=>setOn(enabled(viewer)&&"Notification" in window&&Notification.permission==="granted"),[viewer]);
 async function toggle(){
  try{
   if(!on&&(!("Notification" in window)||!("serviceWorker" in navigator)||await Notification.requestPermission()!=="granted")){
    setHint("Allow notifications in your browser settings to enable alerts.");return;
   }
   localStorage.setItem(pref(viewer),on?"off":"on");setOn(!on);setHint("");
  }catch{setHint("Notifications are unavailable in this browser.");}
 }
 return <div className="flex items-center gap-3 border-t border-white/10 p-4"><div className="flex-1"><p className="text-sm font-semibold">Message alerts</p><p className="text-xs text-white/60">{hint||"Get device alerts while Goongram is open. Message content stays private."}</p></div><button onClick={()=>void toggle()} className="rounded bg-[#4266d8] px-3 py-2 text-xs font-semibold">{on?"Turn off":"Enable"}</button></div>;
}

