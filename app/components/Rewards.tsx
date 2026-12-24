"use client";
import {createContext,useContext,useState,useEffect,type ReactNode} from "react";
import {Heart, Star, Sparkles, Flower2, Gem, Crown, Zap, Flame, Snowflake, Eclipse, Orbit, Award, Droplets, HeartHandshake} from "lucide-react";
import {usePathname} from "next/navigation";
export async function reward(op:string,args:Record<string,unknown>={}){
 const res=await fetch("/api/rewards",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...args,op})});
 const data=await res.json();
 if(!res.ok)throw new Error(data.error||"Please try again.");
 return data;
}
type Session={code?:string;sharing?:boolean;until?:string;unopened?:number};
const Context=createContext<Session>({});
export function useAdFree(){return !!useContext(Context).until}
export function useShare(){
 const {code,sharing}=useContext(Context);
 return (href:string,track=sharing)=>{
  if(!href.startsWith("http")&&!href.startsWith("/"))return href;
  const url=new URL(href,"https://www.goongram.com");
  url.searchParams.delete("ref");
  if(code&&track)url.searchParams.set("ref",code);
  return href.startsWith("/")?url.pathname+url.search+url.hash:url.href;
 };
}
export function RewardsProvider({session,children}:{session:Session;children:ReactNode}){
 const [gifts,setGifts]=useState(session.unopened);
 const [until,setUntil]=useState(session.until);
 const path=usePathname();
 useEffect(()=>{
  if(!until)return;
  let timer=0;
  const check=()=>{
   clearTimeout(timer);
   const left=Date.parse(until)-Date.now();
   if(left>0)timer=window.setTimeout(check,Math.min(left,86400000));
   else setUntil(undefined);
  };
  check();
  return ()=>clearTimeout(timer);
 },[until]);
 useEffect(()=>{
  if(!session.code)return;
  try{document.cookie="gg_owner="+session.code+"; Secure; SameSite=Lax; Path=/; Max-Age=2592000"}catch{}
  const sync=()=>{if(!document.hidden&&!location.pathname.startsWith("/upload")&&!document.querySelector("dialog[open]"))reward("session").then(data=>{
   const next=Date.parse(data.until)>Date.now()?data.until:undefined;
   if(next!==until||session.code!==data.code)location.reload();else setGifts(data.unopened);
  }).catch(()=>{});};
  const timer=setInterval(sync,120000);
  window.addEventListener("focus",sync);
  const changed=(e:StorageEvent)=>{if(e.key==="gg:session")sync()};
  window.addEventListener("storage",changed);
  return ()=>{clearInterval(timer);window.removeEventListener("focus",sync);window.removeEventListener("storage",changed)};
 },[session.code,session.unopened,until]);
 return <Context.Provider value={{...session,until}}>
  {children}
  {!!gifts&&path!=="/inventory"&&!path.startsWith("/admin")&&!path.startsWith("/auth")&&<a data-skip-ad-break="true" className="fixed right-3 bottom-24 z-40 rounded-full bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xl" href="/inventory">Open gifts ({gifts})</a>}
 </Context.Provider>
}

const progress="gg:visit";
export function ReferralConsent(){
 const {code}=useContext(Context);
 const [invite,setInvite]=useState("");
 const [active,setActive]=useState(false);
 useEffect(()=>{
  const url=new URL(location.href),ref=url.searchParams.get("ref");
  if(ref){
   url.searchParams.delete("ref"); history.replaceState(history.state,"",url);
  }
  try{
   const saved=localStorage.getItem(progress);
   if(saved&&Number(saved)>=0&&Number(saved)<30)setActive(true);
   else if(!code&&ref&&/^[a-f0-9]{16}$/.test(ref)&&!saved&&navigator.doNotTrack!=="1"&&!navigator.webdriver)setInvite(ref);
  }catch{}
 },[code]);
 useEffect(()=>{
  if(!active)return;
  let last=performance.now(),elapsed=Number(localStorage.getItem(progress)||0);
  const timer=setInterval(()=>{
   const now=performance.now(),delta=Math.min(1,(now-last)/1000);last=now;
   if(document.hidden||!document.querySelector('[data-age-confirmed="true"]'))return;
   if(localStorage.getItem(progress)==="off"){clearInterval(timer);return}
   elapsed+=delta;
   if(elapsed>=30){
    clearInterval(timer);
    reward("visit").then(()=>localStorage.setItem(progress,"done")).catch(()=>{});
   }else localStorage.setItem(progress,String(elapsed));
  },1000);
  return ()=>clearInterval(timer);
 },[active]);
 if(!invite)return null;
 return <aside className="fixed inset-x-3 bottom-20 z-[245] mx-auto max-w-md rounded-2xl border border-white/15 bg-[#161b27] p-4 text-sm text-white shadow-2xl">
  Allow referral credit? We use a 30-day cookie and a network hash to count visits and signup milestones. The inviter sees totals only. <a href="/cookies" className="underline">Details</a>
  <div className="mt-3 flex gap-3">{[true,false].map(yes=><button key={String(yes)} className="flex-1 rounded-xl bg-white/10 py-2" onClick={async()=>{
    setInvite("");
    if(!yes){try{localStorage.setItem(progress,"off")}catch{}}
    if(yes){
     const data=await reward("begin",{code:invite}).catch(()=>null);
     if(data?.started){localStorage.setItem(progress,"0");setActive(true)}
    }
  }}>{yes?"Allow":"Decline"}</button>)}</div>
 </aside>
}

export type Style={Avatar?:string;Nameplate?:string;Effect?:string};
const known=new Map<string,Style>();
const queue=new Set<string>();
let scheduled=false;
function requestStyle(name:string){
 queue.add(name);
 if(scheduled)return;
 scheduled=true;
 setTimeout(async()=>{
  scheduled=false;
  const users=Array.from(queue).slice(0,60);
  users.forEach(u=>queue.delete(u));
  if(queue.size)requestStyle(Array.from(queue)[0]);
  const styles=await reward("styles",{users}).catch(()=>({}));
  for(const u of users)known.set(u,Object.hasOwn(styles,u)?styles[u]:{});
  window.dispatchEvent(new Event("gg:styles"));
 },60);
}
export function useStyle(name:string){
 const [,change]=useState(0);
 useEffect(()=>{
  if(!name)return;
  const update=()=>change(n=>n+1);
  if(!known.has(name))requestStyle(name);else update();
  window.addEventListener("gg:styles",update);
  return ()=>window.removeEventListener("gg:styles",update);
 },[name]);
 return known.get(name)||{};
}


const icons={love:Heart,hearts:Heart,roses:Flower2,galaxy:Orbit,entrance:Crown,rain:Droplets,ice:Gem,frost:Snowflake,fire:Flame,void:Eclipse,god:Star,bolt:Zap,crown:Crown,first:Award,second:Award,third:Award,cherry:Flower2,kisses:HeartHandshake};
export function Emblem({sku,size=24}:{sku:string;size?:number}){
 const Icon=Object.hasOwn(icons,sku)?icons[sku as keyof typeof icons]:Sparkles;
 return <Icon size={size} aria-hidden="true"/>;
}
export function Effect({sku,preview=false}:{sku?:string;preview?:boolean}){
 if(!sku)return null;
 return <div aria-hidden="true" data-fx={sku} className={"gc-fx "+(preview?"absolute":"fixed")}>
 {Array.from({length:preview?7:22},(_,i)=><i key={i} style={{left:(i*37+4)%97+"%",animationDelay:(i%8)*.14+"s",animationIterationCount:preview?"infinite":1}}><Emblem sku={sku} size={preview?16:20+i%4*7}/></i>)}
 </div>
}
export function ForgetReferral(){
 const [message,set]=useState("Withdraw referral tracking");
 return <button className="mt-4 block text-blue-300 underline" onClick={()=>reward("forget").then(()=>{localStorage.setItem(progress,"off");set("Referral tracking disabled")}).catch(()=>set("Try again"))}>{message}</button>
}
