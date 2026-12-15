"use client";
import {useEffect,useState} from "react";
import {ChevronLeft,ChevronRight,ArrowUp,ArrowDown,Images} from "lucide-react";
export default function CarouselUploadPreview({files,onBack,onNext}:{files:File[];onBack:()=>void;onNext:(files:File[])=>void}){
 const [ordered,setOrdered]=useState(files),[index,setIndex]=useState(0),[url,setUrl]=useState("");
 const active=ordered[index];
 useEffect(()=>{if(!active)return;const src=URL.createObjectURL(active);setUrl(src);return()=>URL.revokeObjectURL(src);},[active]);
 const move=(step:number)=>{const next=index+step;if(next<0||next>=ordered.length)return;const copy=[...ordered];[copy[index],copy[next]]=[copy[next],copy[index]];setOrdered(copy);setIndex(next);};
 return <div className="mx-auto min-h-[100dvh] max-w-lg px-4 pb-12 pt-6 text-white">
  <header className="mb-5 flex items-center justify-between"><button type="button" onClick={onBack} aria-label="Back"><ChevronLeft/></button><h1 className="font-semibold">Preview carousel</h1><button type="button" onClick={()=>onNext(ordered)} className="font-semibold text-pink-400">Next</button></header>
  <div className="relative flex aspect-[4/5] max-h-[60dvh] items-center justify-center overflow-hidden rounded-xl bg-black">
   {url&&(active.type.startsWith("video/")?<video key={url} src={url} controls muted playsInline preload="metadata" className="h-full w-full object-contain"/>:<img src={url} alt={"Item "+(index+1)} className="h-full w-full object-contain"/>)}
   <span className="absolute right-3 top-3 rounded-full bg-black/70 px-3 py-1 text-xs">{index+1}/{ordered.length}</span>
   {index>0&&<button type="button" onClick={()=>setIndex(index-1)} aria-label="Previous item" className="absolute left-2 rounded-full bg-black/70 p-2"><ChevronLeft/></button>}
   {index+1<ordered.length&&<button type="button" onClick={()=>setIndex(index+1)} aria-label="Next item" className="absolute right-2 rounded-full bg-black/70 p-2"><ChevronRight/></button>}
  </div>
  <div className="mt-4 flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm">{active.name}</p><p className="text-xs text-white/50">Item {index+1} · {index===0?"Cover":active.type.startsWith("video/")?"Video":"Photo"}</p></div><div className="flex gap-2"><button disabled={index===0} onClick={()=>move(-1)} aria-label="Move item earlier" className="rounded-lg border border-white/20 p-2 disabled:opacity-30"><ArrowUp size={18}/></button><button disabled={index===ordered.length-1} onClick={()=>move(1)} aria-label="Move item later" className="rounded-lg border border-white/20 p-2 disabled:opacity-30"><ArrowDown size={18}/></button></div></div>
  <div className="mt-4 grid grid-cols-5 gap-2">{ordered.map((f,i)=><button key={i} type="button" onClick={()=>setIndex(i)} aria-label={"Select item "+(i+1)} className={"rounded-lg border p-3 text-xs "+(i===index?"border-pink-400 bg-pink-500/10":"border-white/15")}><Images size={17} className="mx-auto mb-1"/>{i+1}<span className="block text-[10px] text-white/60">{f.type.startsWith("video/")?"Video":"Photo"}</span></button>)}</div>
  <p className="mt-4 text-xs text-white/50">The first item is your cover. Change the order using the arrows.</p>
 </div>;
}
