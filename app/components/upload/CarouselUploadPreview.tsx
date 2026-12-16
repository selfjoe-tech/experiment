"use client";
import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent,type DragEvent as ReactDragEvent} from "react";
import {ArrowLeft,ArrowRight,ChevronLeft,ChevronRight,Grip,ImageIcon,Plus,Video,Trash2} from "lucide-react";
import {MAX_CAROUSEL_ITEMS,MEDIA_MIME} from "@/lib/carousels";
import {appendSelection,moveSelection} from "@/lib/carouselSelection";

type Item={id:number;file:File};
type Drag={id:number;pointer:number;x:number;y:number;active:boolean;target:number;timer:ReturnType<typeof setTimeout>|null;thumb:string;width:number};
type DragView={id:number;target:number;x:number;y:number;thumb:string;width:number};
function useObjectUrl(file:File|undefined){
 const [value,setValue]=useState<{file:File;url:string}|null>(null);
 useEffect(()=>{if(!file)return;const url=URL.createObjectURL(file);setValue({file,url});return()=>URL.revokeObjectURL(url);},[file]);
 return value?.file===file?value?.url||"":"";
}
function MediaThumbnail({file}:{file:File}){
 const url=useObjectUrl(file),video=file.type.startsWith("video/");
 const [frame,setFrame]=useState("");
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  setFrame("");setFailed(false);
  if(!video||!url)return;
  const v=document.createElement("video");
  let done=false;
  const finish=(src?:string)=>{if(done)return;done=true;clearTimeout(timeout);v.pause();v.removeAttribute("src");v.load();if(src)setFrame(src);else setFailed(true);};
  const capture=()=>{if(!v.videoWidth||!v.videoHeight)return;try{const canvas=document.createElement("canvas");const scale=Math.min(1,240/Math.max(v.videoWidth,v.videoHeight));canvas.width=Math.max(1,Math.round(v.videoWidth*scale));canvas.height=Math.max(1,Math.round(v.videoHeight*scale));const ctx=canvas.getContext("2d");if(!ctx){finish();return;}ctx.drawImage(v,0,0,canvas.width,canvas.height);finish(canvas.toDataURL("image/jpeg",0.78));}catch{finish();}};
  const timeout=setTimeout(()=>finish(),8000);
  v.muted=true;v.playsInline=true;v.preload="auto";
  v.onloadeddata=()=>{try{if(Number.isFinite(v.duration)&&v.duration>0.2&&v.currentTime<0.1)v.currentTime=Math.min(0.3,v.duration/3);else capture();}catch{capture();}};
  v.onseeked=capture;v.onerror=()=>finish();v.src=url;v.load();
  return()=>{done=true;clearTimeout(timeout);v.onloadeddata=null;v.onseeked=null;v.onerror=null;v.pause();v.removeAttribute("src");v.load();};
 },[url,video]);
 return <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#202126]">
  {video?(frame?<img src={frame} alt="" draggable={false} className="pointer-events-none h-full w-full object-cover"/>:<Video className="text-white/45" aria-label={failed?"Video thumbnail unavailable":"Loading video thumbnail"}/>):url?<img src={url} alt="" draggable={false} className="pointer-events-none h-full w-full object-cover"/>:<ImageIcon className="text-white/35"/>}
  {video&&<span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded bg-black/70 p-1"><Video size={13}/></span>}
 </div>;
}
export default function CarouselUploadPreview({files,onBack,onChange,onNext}:{files:File[];onBack:()=>void;onChange:(files:File[])=>void;onNext:(files:File[])=>void}){
 const [items,setItems]=useState<Item[]>(()=>files.map((file,id)=>({file,id})));
 const [selected,setSelected]=useState(0),[error,setError]=useState(""),[dropActive,setDropActive]=useState(false),[dragView,setDragView]=useState<DragView|null>(null);
 const nextId=useRef(files.length),fileInput=useRef<HTMLInputElement>(null),grid=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null),depth=useRef(0);
 const index=Math.max(0,items.findIndex(i=>i.id===selected)),active=items[index],url=useObjectUrl(active?.file);
 const commit=(next:Item[])=>{setItems(next);onChange(next.map(i=>i.file));};
 const addFiles=(added:File[])=>{
  if(!added.length)return;
  const result=appendSelection(items.map(i=>i.file),added);
  if(result.error){setError(result.error);return;}
  setError("");commit([...items,...added.map(file=>({file,id:nextId.current++}))]);
 };
 const reorder=(id:number,target:number)=>{const from=items.findIndex(i=>i.id===id),to=items.findIndex(i=>i.id===target);if(from<0||to<0||from===to)return;commit(moveSelection(items,from,to));setSelected(id);};
 const move=(step:number)=>{const next=index+step;if(next>=0&&next<items.length)reorder(active.id,items[next].id);};
 const remove=(id:number)=>{if(items.length<2)return;const removed=items.findIndex(i=>i.id===id),next=items.filter(i=>i.id!==id);if(selected===id)setSelected(next[Math.min(removed,next.length-1)].id);commit(next);setError("");};
 function cancelDrag(){const d=drag.current;if(d?.timer)clearTimeout(d.timer);drag.current=null;setDragView(null);if(d&&grid.current?.hasPointerCapture(d.pointer))grid.current.releasePointerCapture(d.pointer);}
 useEffect(()=>()=>{if(drag.current?.timer)clearTimeout(drag.current.timer);},[]);
 function begin(e:ReactPointerEvent<HTMLButtonElement>,id:number){
  if(!e.isPrimary||e.button!==0||drag.current)return;
  const thumb=e.currentTarget.querySelector("img")?.src||"";
  const d:Drag={id,pointer:e.pointerId,x:e.clientX,y:e.clientY,active:false,target:id,timer:null,thumb,width:e.currentTarget.getBoundingClientRect().width};drag.current=d;
  grid.current?.setPointerCapture(e.pointerId);
  if(e.pointerType!=="mouse")d.timer=setTimeout(()=>{if(drag.current!==d)return;d.active=true;setSelected(id);setDragView({id,target:id,x:d.x,y:d.y,thumb:d.thumb,width:d.width});},250);
 }
 function pointerMove(e:ReactPointerEvent<HTMLDivElement>){
  const d=drag.current;if(!d||d.pointer!==e.pointerId)return;
  const distance=Math.hypot(e.clientX-d.x,e.clientY-d.y);
  if(!d.active&&distance>7){if(e.pointerType!=="mouse"){cancelDrag();return;}d.active=true;setSelected(d.id);}
  if(!d.active)return;
  e.preventDefault();
  const tile=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-carousel-item]");
  if(tile&&grid.current?.contains(tile))d.target=Number(tile.dataset.carouselItem);
  setDragView({id:d.id,target:d.target,x:e.clientX,y:e.clientY,thumb:d.thumb,width:d.width});
  if(e.clientY<48)window.scrollBy({top:-14,behavior:"instant"});else if(e.clientY>window.innerHeight-48)window.scrollBy({top:14,behavior:"instant"});
 }
 function pointerUp(e:ReactPointerEvent<HTMLDivElement>){
  const d=drag.current;if(!d||d.pointer!==e.pointerId)return;
  if(d.active){const tile=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-carousel-item]");if(tile&&grid.current?.contains(tile))reorder(d.id,Number(tile.dataset.carouselItem));}else setSelected(d.id);
  cancelDrag();
 }
 const isFiles=(e:ReactDragEvent)=>Array.from(e.dataTransfer.types).includes("Files");
 const multiple=items.length>1;
 return <div className="mx-auto min-h-[100dvh] max-w-2xl px-4 pb-12 pt-6 text-white">
  <header className="mb-5 flex items-center justify-between gap-4"><button type="button" onClick={onBack} aria-label="Back" className="rounded-full p-2 hover:bg-white/10"><ChevronLeft/></button><h1 className="text-base font-semibold">{multiple?"Preview carousel":"Preview post"}</h1><button type="button" disabled={!items.length||!!dragView} onClick={()=>onNext(items.map(i=>i.file))} className="rounded-lg px-2 py-2 font-semibold text-pink-400 disabled:opacity-40">Next</button></header>
  <input ref={fileInput} type="file" multiple accept={Object.keys(MEDIA_MIME).join(",")} hidden onChange={e=>{addFiles(Array.from(e.currentTarget.files||[]));e.currentTarget.value="";}}/>
  <section aria-label="Selected media and drop zone" onDragEnter={e=>{if(!isFiles(e))return;e.preventDefault();depth.current++;setDropActive(true);}} onDragOver={e=>{if(!isFiles(e))return;e.preventDefault();e.dataTransfer.dropEffect="copy";}} onDragLeave={e=>{if(!isFiles(e))return;depth.current=Math.max(0,depth.current-1);if(!depth.current)setDropActive(false);}} onDrop={e=>{if(!isFiles(e))return;e.preventDefault();e.stopPropagation();depth.current=0;setDropActive(false);addFiles(Array.from(e.dataTransfer.files));}} className={"relative rounded-2xl border p-3 sm:p-4 "+(dropActive?"border-pink-400 bg-pink-500/10":"border-white/10 bg-[#111216]")}>
   <div className="relative flex aspect-[4/5] max-h-[52dvh] items-center justify-center overflow-hidden rounded-xl bg-black">
    {url&&active&&(active.file.type.startsWith("video/")?<video key={url} src={url} controls muted playsInline preload="metadata" className="h-full w-full object-contain"/>:<img src={url} alt={active.file.name} draggable={false} className="h-full w-full object-contain"/>)}
    <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/70 px-3 py-1 text-xs">{index+1}/{items.length}</span>
    {index>0&&<button type="button" onClick={()=>setSelected(items[index-1].id)} aria-label="Previous item" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/70 p-2"><ChevronLeft/></button>}
    {index+1<items.length&&<button type="button" onClick={()=>setSelected(items[index+1].id)} aria-label="Next item" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/70 p-2"><ChevronRight/></button>}
   </div>
   {active&&<div className="mt-4 flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{active.file.name}</p><p className="mt-1 text-xs text-white/50">{index===0?"Cover · ":""}{active.file.type.startsWith("video/")?"Video":"Photo"}</p></div><div className="flex shrink-0 gap-1"><button type="button" disabled={index===0} onClick={()=>move(-1)} aria-label="Move item earlier" className="rounded-lg border border-white/15 p-2 disabled:opacity-25"><ArrowLeft size={17}/></button><button type="button" disabled={index===items.length-1} onClick={()=>move(1)} aria-label="Move item later" className="rounded-lg border border-white/15 p-2 disabled:opacity-25"><ArrowRight size={17}/></button><button type="button" disabled={items.length===1} onClick={()=>remove(active.id)} aria-label="Remove selected item" className="rounded-lg border border-white/15 p-2 disabled:opacity-25"><Trash2 size={17}/></button></div></div>}
   <div className="mt-5 flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Media <span className="font-normal text-white/45">({items.length}/{MAX_CAROUSEL_ITEMS})</span></h2><button type="button" disabled={items.length>=MAX_CAROUSEL_ITEMS} onClick={()=>fileInput.current?.click()} className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-pink-400 disabled:opacity-30"><Plus size={17}/> Add more</button></div>
   <div ref={grid} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={cancelDrag} onLostPointerCapture={e=>{if(e.target===e.currentTarget&&drag.current)cancelDrag();}} className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
    {items.map((item,i)=><button key={item.id} data-carousel-item={item.id} type="button" aria-label={"Item "+(i+1)+": "+item.file.name+(i===0?", cover":"")} aria-pressed={selected===item.id} title={item.file.name} onPointerDown={e=>begin(e,item.id)} onContextMenu={e=>e.preventDefault()} onClick={e=>{if(e.detail===0)setSelected(item.id);}} onKeyDown={e=>{if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();const j=i+((e.key==="ArrowLeft"||e.key==="ArrowUp")?-1:1);if(items[j])reorder(item.id,items[j].id);}}} className={"relative aspect-square min-w-0 touch-none select-none overflow-hidden rounded-lg border-2 text-left outline-offset-2 [-webkit-touch-callout:none] "+(dragView?.id===item.id?"scale-95 border-pink-400 opacity-60":dragView?.target===item.id?"border-pink-300 ring-2 ring-pink-400":selected===item.id?"border-pink-400":"border-transparent")} >
     <MediaThumbnail file={item.file}/><span className="pointer-events-none absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px]">{i+1}</span><span className="pointer-events-none absolute right-1 top-1 rounded bg-black/70 p-0.5"><Grip size={13}/></span>{i===0&&<span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/75 px-1 py-0.5 text-[9px]">Cover</span>}
    </button>)}
    {items.length<MAX_CAROUSEL_ITEMS&&<button type="button" onClick={()=>fileInput.current?.click()} aria-label="Add photos or videos" className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/25 bg-white/[.035] text-white/65 hover:border-pink-400 hover:text-pink-300"><Plus size={24}/><span className="text-[10px] font-medium">Add</span></button>}
   </div>
   <p className="mt-3 text-xs leading-5 text-white/50">Click and drag, or press and hold a thumbnail on mobile to reorder. The first item becomes the cover. You can drop more photos or videos anywhere in this preview.</p>
   {error&&<p role="alert" className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
   {dropActive&&<div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl border-2 border-pink-400 bg-black/65"><div className="rounded-xl bg-[#202126] px-5 py-4 text-sm font-semibold">Drop to add to this post</div></div>}
  </section>
  {dragView&&<div aria-hidden="true" className="pointer-events-none fixed z-[220] flex -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-xl border-2 border-pink-400 bg-[#202126] shadow-2xl" style={{left:dragView.x,top:dragView.y,width:dragView.width,height:dragView.width}}>{dragView.thumb?<img src={dragView.thumb} alt="" draggable={false} className="h-full w-full object-cover"/>:<Video className="text-white/60"/>}</div>}
 </div>;
}
