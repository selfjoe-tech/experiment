"use client";
import { useEffect,useState,type RefObject } from "react";
// At most one temporary decoder. No base64 frames or persistent media cache.
let busy=false;
export function useNearVideoPoster(ref:RefObject<HTMLDivElement|null>,src:string|null,existing?:string|null){
 const [poster,setPoster]=useState<string|null>(null);
 const [nearby,setNearby]=useState(false);
 useEffect(()=>{
 if(!src||!ref.current)return;
 const mobile=window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;
 let near=false,hidden=false,cancelled=false,objectUrl="",timer:ReturnType<typeof setTimeout>|undefined,stop:(()=>void)|undefined;
 const clear=()=>{clearTimeout(timer);stop?.();stop=undefined;if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl="";}setPoster(null);};
 const run=()=>{
 if(hidden||cancelled||!near||objectUrl||existing)return;
 if(busy){timer=setTimeout(run,350);return;}
 busy=true;const v=document.createElement("video");let ended=false;
 const finish=()=>{if(ended)return;ended=true;clearTimeout(timer);v.onloadedmetadata=null;v.onloadeddata=null;v.onseeked=null;v.onerror=null;v.pause();v.removeAttribute("src");v.load();busy=false;stop=undefined;};
 stop=finish;timer=setTimeout(finish,8000);v.crossOrigin="anonymous";v.muted=true;v.playsInline=true;v.preload="metadata";
 let capturing=false;
 const capture=()=>{if(capturing||ended||!v.videoWidth||v.readyState<2)return;capturing=true;
 try{const scale=Math.min(1,480/Math.max(v.videoWidth,v.videoHeight));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(v.videoWidth*scale));canvas.height=Math.max(1,Math.round(v.videoHeight*scale));const ctx=canvas.getContext("2d");if(!ctx){finish();return;}ctx.drawImage(v,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{canvas.width=canvas.height=1;if(blob&&!ended&&!cancelled&&near){objectUrl=URL.createObjectURL(blob);setPoster(objectUrl);}finish();},"image/jpeg",0.7);}catch{finish();}
 };
 v.onloadedmetadata=()=>{if(!Number.isFinite(v.duration)){finish();return;}const t=Math.min(1,Math.max(0,v.duration-0.05));if(t>0)v.currentTime=t;};
 v.onseeked=capture;v.onloadeddata=()=>{if(!v.seeking&&(v.currentTime>=0.9||v.duration<=1.05))capture();};v.onerror=finish;v.src=src;v.load();
 };
 const observer=new IntersectionObserver(es=>{near=!!es[0]?.isIntersecting;setNearby(near);if(!near)clear();else if(!mobile)run();},{rootMargin:mobile?"60px 0px":"250px 0px"});observer.observe(ref.current);
 // A page retained in the back/forward cache can keep its object URLs alive.
 const hide=()=>{hidden=true;clear();};
 const show=()=>{if(!hidden)return;hidden=false;if(near&&!mobile)run();};
 if(!mobile&&!existing){
   window.addEventListener("pagehide",hide);
   window.addEventListener("pageshow",show);
 }
 return()=>{
   cancelled=true;
   window.removeEventListener("pagehide",hide);
   window.removeEventListener("pageshow",show);
   observer.disconnect();
   clear();
 };
 },[ref,src,existing]);return { poster:nearby?(existing||poster||undefined):undefined, nearby };
}
