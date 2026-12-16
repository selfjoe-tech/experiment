"use client";
import {useEffect,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,Volume2,VolumeX,Play,Pause} from "lucide-react";
import type {CarouselItem} from "@/lib/carousels";
import {useRecommendationWatchTime} from "@/app/hooks/useRecommendationWatchTime";
export default function HomeCarousel({items,visible,viewerId,id,onLike,detail=false}:{items:CarouselItem[];visible:boolean;viewerId:string|null;id:number;onLike:()=>void;detail?:boolean}){
 const [index,setIndex]=useState(0),[muted,setMuted]=useState(true),[playing,setPlaying]=useState(false);
 const videoRef=useRef<HTMLVideoElement>(null),start=useRef<{x:number;y:number}|null>(null),lastTap=useRef(0),swipeAt=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const item=items[index]||items[0];
 const clear=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;lastTap.current=0;};
 useEffect(()=>{clear();return clear;},[index]);
 useRecommendationWatchTime(videoRef,viewerId,id,visible&&item?.type==="video",false,item?.src);
 const change=(next:number)=>{clear();setPlaying(false);setIndex(Math.max(0,Math.min(items.length-1,next)));};
 const toggle=()=>{const v=videoRef.current;if(v){if(v.paused)void v.play().catch(()=>{});else v.pause();}};
 const tap=()=>{const now=Date.now();if(now-swipeAt.current<400)return;if(now-lastTap.current<320){clear();onLike();return;}lastTap.current=now;if(item?.type==="video")timer.current=setTimeout(()=>{clear();toggle();},320);};
 if(!item)return null;
 return <div className="absolute inset-0 overflow-hidden bg-black" role="region" aria-roledescription="carousel" aria-label="Post media">
 <div className={detail?"absolute inset-x-0 top-0 bottom-8 overflow-hidden touch-pan-y":"absolute inset-0 overflow-hidden touch-pan-y"} aria-label={"Carousel item "+(index+1)+" of "+items.length} tabIndex={detail?0:undefined} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();change(index+(e.key==="ArrowLeft"?-1:1));}}}
 onTouchStart={e=>{start.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}}
 onTouchEnd={e=>{const s=start.current;start.current=null;if(!s)return;const dx=e.changedTouches[0].clientX-s.x,dy=e.changedTouches[0].clientY-s.y;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.3){swipeAt.current=Date.now();clear();change(index+(dx<0?1:-1));}}}>
  {item.type==="image"?<img key={item.src} src={item.src} loading="lazy" alt={"Photo "+(index+1)+" of "+items.length} className="h-full w-full object-contain"/>:visible?<video key={item.src} ref={videoRef} src={item.src} muted={muted} playsInline autoPlay loop preload="metadata" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} className="h-full w-full object-contain"/>:<div className="h-full w-full bg-neutral-900"/>}
  <button type="button" aria-label={item.type==="video"?(playing?"Pause video; double tap to like":"Play video; double tap to like"):"Double tap to like"} onClick={tap} className="absolute inset-0 touch-pan-y"/>
  <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-xs">{index+1}/{items.length}</span>
  {index>0&&<button onClick={()=>change(index-1)} type="button" aria-label="Previous item" className={detail?"absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white ring-1 ring-white/20 hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-white":"absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2"}><ChevronLeft size={20}/></button>}
  {index<items.length-1&&<button onClick={()=>change(index+1)} type="button" aria-label="Next item" className={detail?"absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white ring-1 ring-white/20 hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-white":"absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2"}><ChevronRight size={20}/></button>}
  {item.type==="video"&&visible&&<><button type="button" onClick={toggle} aria-label={playing?"Pause":"Play"} className="absolute bottom-4 left-3 rounded-full bg-black/60 p-2.5">{playing?<Pause size={19}/>:<Play size={19}/>}</button><button type="button" onClick={()=>setMuted(v=>!v)} aria-label={muted?"Unmute":"Mute"} className="absolute bottom-4 right-3 rounded-full bg-black/60 p-2.5">{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button></>}
  {!detail&&<div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center gap-1.5">{items.map((_,i)=><span key={i} className={"h-1.5 w-1.5 rounded-full "+(i===index?"bg-white":"bg-white/40")}/>)}</div>}
 </div>
 {detail&&<div className="absolute inset-x-0 bottom-0 flex h-8 items-center justify-center gap-0.5 border-t border-white/10 bg-[#111317]" aria-label="Choose carousel item">
   {items.map((_,i)=><button key={i} type="button" aria-label={"Go to item "+(i+1)} aria-current={i===index?"true":undefined} onClick={()=>change(i)} className="grid h-8 w-6 place-items-center rounded focus-visible:outline-2 focus-visible:outline-white"><span className={"rounded-full transition-all "+(i===index?"h-2 w-2 bg-[#8ea4ff]":"h-1.5 w-1.5 bg-white/35")}/></button>)}
 </div>}
 </div>;
}
