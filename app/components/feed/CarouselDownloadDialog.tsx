"use client";
import BrowseWhileWaiting from "@/app/components/BrowseWhileWaiting";
import {useEffect,useRef,useState} from "react";
import {Check,Download,Film,LoaderCircle,ImageIcon} from "lucide-react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import type {CarouselItem} from "@/lib/carousels";
import {selectedCarouselIndices} from "@/lib/carouselDownloads";
type Props={items:CarouselItem[];id:number;username:string;initialIndex:number;open:boolean;onClose:()=>void};
export default function CarouselDownloadDialog({items,id,username,initialIndex,open,onClose}:Props){
 const [selected,setSelected]=useState<number[]>([initialIndex]),[queue,setQueue]=useState<number[]>([]),[position,setPosition]=useState(0),[working,setWorking]=useState(false),[progress,setProgress]=useState(0),[stage,setStage]=useState(""),[error,setError]=useState(""),[ready,setReady]=useState<{url:string;name:string}|null>(null),[complete,setComplete]=useState(false);
 const abort=useRef<AbortController|null>(null),objectUrl=useRef<string|null>(null);
 const release=()=>{if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current=null;};
 useEffect(()=>()=>{abort.current?.abort();release();},[]);
 function close(){abort.current?.abort();onClose();}
 async function prepare(indices:number[],at:number){
  if(abort.current)return;
  release();setReady(null);setComplete(false);setError("");setProgress(0);setStage("Preparing download…");setPosition(at);setWorking(true);
  const controller=new AbortController();abort.current=controller;
  try{
   const {prepareCarouselDownload}=await import("@/lib/client/carouselDownload");
   const index=indices[at];const result=await prepareCarouselDownload(items[index],id,index,username,{signal:controller.signal,onProgress:setProgress,onStage:setStage});
   controller.signal.throwIfAborted();const url=URL.createObjectURL(result.blob);objectUrl.current=url;setReady({url,name:result.name});
  }catch{if(!controller.signal.aborted)setError("Unable to prepare this item. Please try again.");else setError("Preparation cancelled.");}
  finally{if(abort.current===controller){abort.current=null;setWorking(false);}}
 }
 function start(){const indices=selectedCarouselIndices(selected,items.length);if(!indices.length)return;setQueue(indices);void prepare(indices,0);}
 function next(){if(position+1<queue.length)void prepare(queue,position+1);else{setComplete(true);setQueue([]);setSelected([]);setReady(null);}}
 const toggle=(index:number)=>setSelected(current=>current.includes(index)?current.filter(i=>i!==index):[...current,index]);
 return <Dialog open={open} onOpenChange={v=>{if(!v)close();}}>
  <DialogContent className="flex max-h-[88dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col gap-0 overflow-y-auto rounded-2xl border-white/10 bg-[#151619] p-0 text-white" showCloseButton>
   <div className="border-b border-white/10 px-5 py-5 pr-12"><DialogTitle>Download carousel</DialogTitle><DialogDescription className="mt-2 text-xs leading-5 text-white/55">Choose the photos and videos you want to download.</DialogDescription></div>
   {!queue.length?<div className="space-y-4 p-5">
    {complete&&<p role="status" className="rounded-lg bg-white/5 p-3 text-sm">Download selection finished. Choose more items to prepare another download.</p>}
    <div className="flex items-center justify-between text-xs"><span className="text-white/60">{selected.length} of {items.length} selected</span><button type="button" onClick={()=>setSelected(selected.length===items.length?[]:items.map((_,i)=>i))} className="font-medium text-[#8ea4ff]">{selected.length===items.length?"Deselect all":"Select all"}</button></div>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{items.map((item,index)=><button key={item.src} type="button" aria-pressed={selected.includes(index)} aria-label={"Select "+(item.type==="video"?"video ":"photo ")+(index+1)} onClick={()=>toggle(index)} className={"relative aspect-square overflow-hidden rounded-lg border-2 bg-black "+(selected.includes(index)?"border-[#8ea4ff]":"border-white/10")}>
     {item.type==="image"?<img src={item.src} alt="" loading="lazy" className="h-full w-full object-cover"/>:<video src={item.src} preload="metadata" muted playsInline aria-hidden="true" className="pointer-events-none h-full w-full object-cover"/>}
     <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px]">{index+1}</span>
     <span className={"absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full border "+(selected.includes(index)?"border-[#8ea4ff] bg-[#4266d8]":"border-white/60 bg-black/55")}>{selected.includes(index)&&<Check size={14}/>}</span>
     <span className="absolute bottom-1 right-1 rounded bg-black/70 p-1">{item.type==="video"?<Film size={14}/>:<ImageIcon size={14}/>}</span>
    </button>)}</div>
    <p className="text-xs leading-5 text-white/45">Files are prepared one at a time. Animated images are saved as still images. Large files may take longer on mobile.</p>
    <button type="button" disabled={!selected.length} onClick={start} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#4266d8] text-sm font-semibold disabled:opacity-40"><Download size={18}/> Download selected ({selected.length})</button>
   </div>:<div className="space-y-4 p-5">
    <p className="text-sm font-semibold">Item {queue[position]+1} · {position+1} of {queue.length}</p>
    {working&&<div role="status" className="space-y-3"><div className="flex items-center justify-between gap-2 text-sm text-white/75"><span className="flex items-center gap-2"><LoaderCircle size={16} className="animate-spin"/>{stage}</span><span>{progress}%</span></div><progress value={progress} max={100} className="h-2 w-full accent-[#8ea4ff]"/>{items[queue[position]].type==="video" ? <BrowseWhileWaiting /> : <p className="text-xs text-white/50">Keep this page open until the file is ready.</p>}<button type="button" className="text-sm underline" onClick={()=>abort.current?.abort()}>Cancel preparation</button></div>}
    {ready&&<div className="space-y-3"><p role="status" className="text-sm text-white/70">Your file is ready to download.</p><a href={ready.url} download={ready.name} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#4266d8] text-sm font-semibold"><Download size={18}/> Save {items[queue[position]].type==="video"?"video":"photo"}</a><button type="button" onClick={next} className="min-h-11 w-full rounded-lg border border-white/15 text-sm">{position+1<queue.length?"Prepare next selected item":"Done"}</button></div>}
    {error&&!working&&<div role="alert" className="space-y-3 text-sm text-red-300"><p>{error}</p><div className="flex gap-3"><button type="button" onClick={()=>void prepare(queue,position)} className="rounded-lg border border-white/20 px-3 py-2 text-white">Retry</button><button type="button" onClick={next} className="rounded-lg border border-white/20 px-3 py-2 text-white">Skip item</button></div></div>}
    {!working&&<button type="button" onClick={()=>{release();setReady(null);setQueue([]);setError("");}} className="text-xs text-white/60 underline">Back to selection</button>}
   </div>}
  </DialogContent>
 </Dialog>;
}
