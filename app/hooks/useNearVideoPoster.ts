"use client";
import { useEffect,useState,type RefObject } from "react";
// At most one temporary decoder. No base64 frames or persistent media cache.
let busy=false;
export function useNearVideoPoster(ref:RefObject<HTMLDivElement|null>,src:string|null,existing?:string|null){
 const [poster,setPoster]=useState<string|null>(null);
 useEffect(()=>{
 if(!src||existing||!ref.current)return;
 let near=false,cancelled=false,objectUrl="",timer:ReturnType<typeof setTimeout>|undefined,stop:(()=>void)|undefined;
 const clear=()=>{clearTimeout(timer);stop?.();stop=undefined;if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl="";}setPoster(null);};
 const run=()=>{
 if(cancelled||!near||objectUrl)return;
 if(busy){timer=setTimeout(run,350);return;}
 busy=true;const v=document.createElement("video");let ended=false;
 const finish=()=>{if(ended)return;ended=true;clearTimeout(timer);v.onloadedmetadata=null;v.onseeked=null;v.onerror=null;v.pause();v.removeAttribute("src");v.load();busy=false;stop=undefined;};
 stop=finish;timer=setTimeout(finish,8000);v.crossOrigin="anonymous";v.muted=true;v.playsInline=true;v.preload="metadata";
 v.onloadedmetadata=()=>{v.currentTime=Math.min(1,Math.max(0,v.duration-0.05));};
 v.onseeked=()=>{
 try{const scale=Math.min(1,480/Math.max(v.videoWidth,v.videoHeight));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(v.videoWidth*scale));canvas.height=Math.max(1,Math.round(v.videoHeight*scale));const ctx=canvas.getContext("2d");if(!ctx){finish();return;}ctx.drawImage(v,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{canvas.width=canvas.height=1;if(blob&&!cancelled&&near){objectUrl=URL.createObjectURL(blob);setPoster(objectUrl);}finish();},"image/jpeg",0.7);}catch{finish();}
 };v.onerror=finish;v.src=src;v.load();
 };
 const observer=new IntersectionObserver(es=>{near=!!es[0]?.isIntersecting;if(near)run();else clear();},{rootMargin:"250px 0px"});observer.observe(ref.current);
 return()=>{cancelled=true;observer.disconnect();clear();};
 },[ref,src,existing]);return existing||poster||undefined;
}
