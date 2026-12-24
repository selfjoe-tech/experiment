"use client";
import {videoPath} from "@/lib/videoPath";
import {useEffect,useState,useRef} from "react";
import {fetchWatchSuggestions} from "@/lib/actions/mediaFeed";
import {Bell} from "lucide-react";
const date=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
type Pick={day:string;id:number;path:string};
function get(key:string){try{return localStorage.getItem(key)}catch{return null}}
function set(key:string,value:string){try{localStorage.setItem(key,value);return true}catch{return false}}
const inflight=new Map<string,Promise<Pick|null>>();
function pickForDay(viewer:string):Promise<Pick|null>{const key="gg:daily:pick:"+viewer,day=date();try{const p=JSON.parse(get(key)||"null");if(p?.day===day&&Number.isSafeInteger(p.id)&&p.id>0&&typeof p.path==="string"&&/^\/watch\/[a-z0-9-]+$/.test(p.path))return Promise.resolve(p);}catch{}
 const workKey=key+":"+day;const existing=inflight.get(workKey);if(existing)return existing;
 const promise=fetchWatchSuggestions({excludeMediaId:0,limit:1}).then(rows=>{const id=rows[0]?.mediaId;if(!id)return null;const p={day,id,path:videoPath(id,rows[0])};set(key,JSON.stringify(p));return p;}).catch(()=>null);inflight.set(workKey,promise);return promise;
}
export default function DailyRecommendation({viewer,show}:{viewer:string;show:boolean}){
 const pref="gg:daily:enabled:"+viewer,sent="gg:daily:sent:"+viewer;
 const [enabled,setEnabled]=useState(()=>get(pref)==="true"),[pick,setPick]=useState<Pick|null>(null),[status,setStatus]=useState("");const running=useRef(false);
 const available=typeof window!=="undefined"&&"Notification" in window&&"serviceWorker" in navigator;
 async function deliver(p:Pick){if(running.current||!available||Notification.permission!=="granted"||get(pref)!=="true"||get(sent)===p.day)return;running.current=true;try{const registration=await navigator.serviceWorker.getRegistration();if(!registration?.active)return;if(!set(sent,p.day))return;try{await registration.showNotification("Your daily recommendation",{body:"A new recommendation is ready. Open Goongram to view it.",tag:"gg-daily-"+p.day,data:{path:p.path}});}catch{set(sent,"");}}finally{running.current=false;}}
 useEffect(()=>{if(!show&&!enabled)return;let live=true;void pickForDay(viewer).then(p=>{if(live&&p){setPick(p);if(enabled)void deliver(p);}});return()=>{live=false;};},[viewer,show,enabled]);
 async function toggle(){if(enabled){set(pref,"false");setEnabled(false);return;}if(!available){setStatus("Notifications require a supported browser or installed app.");return;}const permission=await Notification.requestPermission();if(permission!=="granted"){setStatus("Notifications are not enabled in this browser.");return;}if(!set(pref,"true")){setStatus("Could not save the preference on this device.");return;}setEnabled(true);setStatus("");}
 if(!show)return null;return <div className="shrink-0 border-t border-white/10 p-4"><div className="flex items-center gap-3"><Bell size={20}/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">Daily video recommendation</p><p className="text-xs text-white/50">One device notification per day when you open Goongram.</p></div><button onClick={()=>void toggle()} className="rounded bg-[#4266d8] px-3 py-2 text-xs font-semibold">{enabled?"Turn off":"Enable"}</button></div>{pick&&<a href={pick.path} className="mt-2 block text-xs text-[#8ea4ff]">View today's recommendation</a>}{status&&<p className="mt-2 text-xs text-white/60">{status}</p>}</div>;
}
