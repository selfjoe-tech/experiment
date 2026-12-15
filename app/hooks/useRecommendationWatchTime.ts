"use client";
import { useEffect,type RefObject } from "react";
import { noteInterest } from "@/lib/client/homeInterests";
export function useRecommendationWatchTime(ref:RefObject<HTMLVideoElement|null>,viewer:string|null,id:number,active:boolean,preview=false,mediaKey?:string){
 useEffect(()=>{
 const v=ref.current;if(!active||!viewer||!v||!Number.isSafeInteger(id)||id<=0)return;
 let time=v.currentTime,wall=performance.now(),pending=0,total=0,visible=false;
 const flush=()=>{if(pending>=1){const duration=Math.min(preview?30:Infinity,v.duration);noteInterest(viewer,id,"watch",pending,Number.isFinite(duration)&&duration>0?total/duration:0);pending=0;}};
 const reset=()=>{time=v.currentTime;wall=performance.now();};
 const update=()=>{const now=performance.now(),d=v.currentTime-time,elapsed=(now-wall)/1000;
 if(visible&&document.visibilityState==="visible"&&!v.paused&&!v.seeking&&d>0&&d<=2&&elapsed>0&&elapsed<=3&&d<=elapsed*Math.max(1,v.playbackRate)+0.4){const n=Math.min(d,elapsed);pending+=n;total+=n;if(pending>=5)flush();}
 time=v.currentTime;wall=now;};
 const stop=()=>{flush();reset();};const obs=new IntersectionObserver(es=>{visible=!!es[0]?.isIntersecting&&es[0].intersectionRatio>=0.5;if(!visible)flush();reset();},{threshold:[0,0.5]});obs.observe(v);
 v.addEventListener("timeupdate",update);for(const e of ["pause","seeking","ended","playing"])v.addEventListener(e,stop);
 document.addEventListener("visibilitychange",stop);window.addEventListener("pagehide",stop);
 return()=>{flush();obs.disconnect();v.removeEventListener("timeupdate",update);for(const e of ["pause","seeking","ended","playing"])v.removeEventListener(e,stop);document.removeEventListener("visibilitychange",stop);window.removeEventListener("pagehide",stop);};
 },[ref,viewer,id,active,preview,mediaKey]);
}
