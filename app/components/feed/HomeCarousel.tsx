"use client";
import {useHomeVideoAds} from "@/app/components/ads/useHomeVideoAds";
import {useEffect,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,Volume2,VolumeX,Play,Pause,Maximize,Download,X,ArrowUpRight} from "lucide-react";
import {Dialog,DialogContent,DialogTitle} from "@/components/ui/dialog";
import {clampSeek,formatPlaybackTime,carouselStartIndex,carouselWatchHref,shouldStopCarouselPreview,CAROUSEL_PREVIEW_SECONDS} from "@/lib/carouselDownloads";
import type {CarouselItem} from "@/lib/carousels";
import {noteInterest} from "@/lib/client/homeInterests";
import {useRecommendationWatchTime} from "@/app/hooks/useRecommendationWatchTime";
export default function HomeCarousel({onVideoPlaying,items,visible,viewerId,id,onLike,detail=false,onIndexChange,onDownload,initialIndex=0,initialSeconds=0,onPlaybackChange}:{onVideoPlaying?:()=>void;items:CarouselItem[];visible:boolean;viewerId:string|null;id:number;onLike:()=>void;detail?:boolean;onIndexChange?:(index:number)=>void;onDownload?:(index:number)=>void;initialIndex?:number;initialSeconds?:number;onPlaybackChange?:(index:number,seconds:number)=>void}){
 const [index,setIndex]=useState(()=>carouselStartIndex(initialIndex,items.length)),[muted,setMuted]=useState(true),[playing,setPlaying]=useState(false);
 const [duration,setDuration]=useState(0),[current,setCurrent]=useState(0),[fullscreen,setFullscreen]=useState(false);
 const [previewEnded,setPreviewEnded]=useState(false);
 const stopped=useRef(false),resume=useRef(detail&&carouselStartIndex(initialIndex,items.length)===initialIndex?initialSeconds:0);
 const fullVideo=useRef<HTMLVideoElement>(null),fullState=useRef({time:0,playing:false,muted:true});
 const videoRef=useRef<HTMLVideoElement>(null),start=useRef<{x:number;y:number}|null>(null),lastTap=useRef(0),swipeAt=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const item=items[index]||items[0];
 const videoAd=useHomeVideoAds(videoRef,id,index,visible&&!detail&&!previewEnded&&item?.type==="video");
 const showVideo=visible&&!videoAd.preroll;
 const clear=()=>{if(timer.current)clearTimeout(timer.current);timer.current=null;lastTap.current=0;};
 useEffect(()=>{clear();return clear;},[index]);
 useRecommendationWatchTime(videoRef,viewerId,id,showVideo&&!fullscreen&&!previewEnded&&item?.type==="video",false,item?.src);
 useEffect(()=>{if(detail&&!visible&&!fullscreen)videoRef.current?.pause();},[detail,visible,fullscreen]);
 const change=(next:number)=>{const target=Math.max(0,Math.min(items.length-1,next));if(target===index)return;clear();stopped.current=false;resume.current=0;setPreviewEnded(false);setPlaying(false);setDuration(0);setCurrent(0);setIndex(target);onIndexChange?.(target);onPlaybackChange?.(target,0);};
 const updateTime=(v:HTMLVideoElement)=>{if(shouldStopCarouselPreview(detail,v.currentTime,v.duration)){stopped.current=true;v.pause();if(v.currentTime!==CAROUSEL_PREVIEW_SECONDS)v.currentTime=CAROUSEL_PREVIEW_SECONDS;setPreviewEnded(true);}const time=Number.isFinite(v.currentTime)?v.currentTime:0;setDuration(Number.isFinite(v.duration)&&v.duration>0?v.duration:0);setCurrent(time);onPlaybackChange?.(index,time);};
 const loaded=(v:HTMLVideoElement)=>{if(detail&&resume.current>0){v.currentTime=clampSeek(resume.current,v.duration);resume.current=0;}if(stopped.current&&!detail){v.currentTime=CAROUSEL_PREVIEW_SECONDS;v.pause();}updateTime(v);};
 const openFullscreen=()=>{clear();const v=videoRef.current;fullState.current={time:v?.currentTime||0,playing:!!v&&!v.paused,muted:v?.muted??muted};v?.pause();setFullscreen(true);};
 const closeFullscreen=()=>{const v=fullVideo.current,state=fullState.current,base=videoRef.current;const position=v?.currentTime??state.time,wasPlaying=v?!v.paused:state.playing,isMuted=v?.muted??state.muted;v?.pause();setMuted(isMuted);setFullscreen(false);if(base){base.currentTime=clampSeek(position,base.duration);base.muted=isMuted;updateTime(base);if(wasPlaying&&visible)void base.play().catch(()=>{});}};
 const toggle=()=>{
   if(videoAd.preroll || (stopped.current&&!detail))return;
   const v=videoRef.current;
   if(!v)return;
   if(v.paused)void v.play().catch(()=>{});
   else {v.pause();videoAd.pausedByViewer();}
 };
 const tap=()=>{const now=Date.now();if(now-swipeAt.current<400)return;if(now-lastTap.current<320){clear();onLike();return;}lastTap.current=now;if(item?.type==="video")timer.current=setTimeout(()=>{clear();toggle();},320);};
 if(!item)return null;
 return <div className="absolute inset-0 overflow-hidden bg-black" role="region" aria-roledescription="carousel" aria-label="Post media">
 <div className={detail?"absolute inset-x-0 top-0 bottom-8 overflow-hidden touch-pan-y":"absolute inset-0 overflow-hidden touch-pan-y"} aria-label={"Carousel item "+(index+1)+" of "+items.length} tabIndex={detail?0:undefined} onKeyDown={e=>{if(e.target instanceof HTMLInputElement||fullscreen)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();change(index+(e.key==="ArrowLeft"?-1:1));}}}
 onTouchStart={e=>{if((e.target as HTMLElement).closest("[data-player-control]")){start.current=null;return;}start.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}}
 onTouchEnd={e=>{const s=start.current;start.current=null;if(!s)return;const dx=e.changedTouches[0].clientX-s.x,dy=e.changedTouches[0].clientY-s.y;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.3){swipeAt.current=Date.now();clear();change(index+(dx<0?1:-1));}}}>
  {item.type==="image"?<img key={item.src} src={item.src} loading="lazy" alt={"Photo "+(index+1)+" of "+items.length} className="h-full w-full object-contain"/>:(showVideo||detail)?<video key={item.src} ref={videoRef} src={item.src} muted={muted} playsInline autoPlay={visible&&!fullscreen&&!previewEnded} loop={detail||duration<=CAROUSEL_PREVIEW_SECONDS} preload="metadata" onLoadedMetadata={e=>loaded(e.currentTarget)} onTimeUpdate={e=>updateTime(e.currentTarget)} onDurationChange={e=>updateTime(e.currentTarget)} onPlaying={onVideoPlaying} onPlay={e=>{videoAd.onPlay();if(stopped.current&&!detail)e.currentTarget.pause();else setPlaying(true);}} onPause={()=>setPlaying(false)} className="h-full w-full object-contain"/>:<div className="h-full w-full bg-neutral-900"/>}
  {videoAd.overlay}
  <button type="button" disabled={videoAd.preroll} aria-label={item.type==="video"?(playing?"Pause video; double tap to like":"Play video; double tap to like"):"Double tap to like"} onClick={tap} className="absolute inset-0 touch-pan-y"/>
  <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-xs">{index+1}/{items.length}</span>
  {index>0&&<button onClick={()=>change(index-1)} type="button" aria-label="Previous item" className={detail?"absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white ring-1 ring-white/20 hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-white":"absolute z-20 left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2"}><ChevronLeft size={20}/></button>}
  {index<items.length-1&&<button onClick={()=>change(index+1)} type="button" aria-label="Next item" className={detail?"absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white ring-1 ring-white/20 hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-white":"absolute z-20 right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2"}><ChevronRight size={20}/></button>}
  {item.type==="video"&&showVideo&&!detail&&!previewEnded&&<><button type="button" onClick={toggle} aria-label={playing?"Pause":"Play"} className="absolute bottom-4 left-3 rounded-full bg-black/60 p-2.5">{playing?<Pause size={19}/>:<Play size={19}/>}</button><button type="button" onClick={()=>setMuted(v=>!v)} aria-label={muted?"Unmute":"Mute"} className="absolute bottom-4 right-3 rounded-full bg-black/60 p-2.5">{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button></>}
  {detail&&<div data-player-control className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-2 bg-gradient-to-t from-black/90 to-black/20 px-3 pb-3 pt-5 text-white">
    {item.type==="video"&&<><button type="button" onClick={toggle} aria-label={playing?"Pause":"Play"} className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-white/15">{playing?<Pause size={19}/>:<Play size={19}/>}</button><span className="shrink-0 text-[10px] tabular-nums">{formatPlaybackTime(current)}</span><input aria-label="Seek video" type="range" min={0} max={duration||1} step={0.1} value={clampSeek(current,duration)} disabled={!duration} onChange={e=>{const v=videoRef.current;if(v){v.currentTime=clampSeek(Number(e.target.value),v.duration);updateTime(v);}}} className="min-w-0 flex-1 cursor-pointer touch-none accent-white disabled:opacity-30"/><span className="shrink-0 text-[10px] tabular-nums">{formatPlaybackTime(duration)}</span><button type="button" onClick={()=>setMuted(v=>!v)} aria-label={muted?"Unmute":"Mute"} className="grid h-9 w-8 shrink-0 place-items-center rounded-full hover:bg-white/15">{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button></>}
    {item.type==="image"&&<span className="flex-1"/>}
    {onDownload&&<button type="button" onClick={()=>onDownload(index)} aria-label="Download this carousel item" title="Download this item" className="grid h-9 w-8 shrink-0 place-items-center rounded-full hover:bg-white/15"><Download size={19}/></button>}
    <button type="button" onClick={openFullscreen} aria-label="View fullscreen" title="Fullscreen" className="grid h-9 w-8 shrink-0 place-items-center rounded-full hover:bg-white/15"><Maximize size={19}/></button>
  </div>}
  {!detail&&previewEnded&&item.type==="video"&&<div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-black/75 px-14 text-center backdrop-blur-sm" data-player-control>
   <h3 className="text-xl font-semibold text-white">Keep watching</h3>
   <a href={carouselWatchHref(id,index,CAROUSEL_PREVIEW_SECONDS)} onClick={()=>noteInterest(viewerId,id,"open")} className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-white/90">Watch full video <ArrowUpRight size={15}/></a>
  </div>}
  {!detail&&<div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center gap-1.5">{items.map((_,i)=><span key={i} className={"h-1.5 w-1.5 rounded-full "+(i===index?"bg-white":"bg-white/40")}/>)}</div>}
 </div>
 {detail&&<div className="absolute inset-x-0 bottom-0 flex h-8 items-center justify-center gap-0.5 border-t border-white/10 bg-[#111317]" aria-label="Choose carousel item">
   {items.map((_,i)=><button key={i} type="button" aria-label={"Go to item "+(i+1)} aria-current={i===index?"true":undefined} onClick={()=>change(i)} className="grid h-8 w-6 place-items-center rounded focus-visible:outline-2 focus-visible:outline-white"><span className={"rounded-full transition-all "+(i===index?"h-2 w-2 bg-[#8ea4ff]":"h-1.5 w-1.5 bg-white/35")}/></button>)}
 </div>}
 {detail&&fullscreen&&<Dialog open={fullscreen} onOpenChange={v=>{if(!v)closeFullscreen();}}>
   <DialogContent showCloseButton={false} aria-describedby={undefined} className="flex h-[96dvh] w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden rounded-xl border-white/10 bg-black p-0 text-white sm:max-w-[calc(100vw-2rem)]">
    <header className="flex h-12 shrink-0 items-center justify-between px-4"><DialogTitle className="text-sm font-medium">Item {index+1} of {items.length}</DialogTitle><button type="button" onClick={closeFullscreen} aria-label="Close fullscreen" className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10"><X size={23}/></button></header>
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
     {item.type==="image"?<img src={item.src} alt={"Photo "+(index+1)} className="max-h-full max-w-full object-contain"/>:<video ref={fullVideo} src={item.src} controls controlsList="nodownload" playsInline loop preload="metadata" muted={fullState.current.muted} onLoadedMetadata={e=>{const v=e.currentTarget;v.currentTime=clampSeek(fullState.current.time,v.duration);if(fullState.current.playing)void v.play().catch(()=>{});}} className="h-full w-full object-contain"/>}
    </div>
   </DialogContent>
 </Dialog>}
 </div>;
}
