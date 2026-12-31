"use client";
import Image from "next/image";
import {useEffect,useState,useRef,useMemo} from "react";
import {ChevronLeft,ChevronRight,X,Heart,Send,Pause,Play,Volume2,VolumeX,Trash2} from "lucide-react";
import {relativePostTime} from "@/lib/postTime";
type Story={id:string;owner_id:string;kind:"text"|"image"|"video";body:string|null;background:string;created_at:string;expires_at:string;src:string|null;seen:boolean;liked:boolean;owner:{id:string;username:string;avatar_url:string|null;verified:boolean}};
type Data={viewer:string;selectedId:string|null;stories:Story[]};
async function action(v:Record<string,unknown>){const r=await fetch("/api/stories",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(v)});if(!r.ok)throw Error("Could not update story.");}
import {useShare} from "@/app/components/Rewards";
export default function StoriesViewer({username}:{username:string}){
 const tracked=useShare();
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[group,setGroup]=useState(0),[index,setIndex]=useState(0),[paused,setPaused]=useState(false),[muted,setMuted]=useState(true),[progress,setProgress]=useState(0),[liked,setLiked]=useState(false),[busy,setBusy]=useState(false);const video=useRef<HTMLVideoElement>(null),progressRef=useRef(0);
 const groups=useMemo(()=>{const map=new Map<string,Story[]>();for(const s of data?.stories||[]){if(!map.has(s.owner_id))map.set(s.owner_id,[]);map.get(s.owner_id)!.push(s);}const all=[...map.values()];if(data?.selectedId){const i=all.findIndex(g=>g[0].owner_id===data.selectedId);if(i>0)all.unshift(...all.splice(i,1));}return all;},[data]);
 const current=groups[group]?.[index];
 useEffect(()=>{let active=true;fetch("/api/stories?username="+encodeURIComponent(username),{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error(r.status===401?"Sign in to view stories.":"Could not load stories.");return r.json();}).then(d=>{if(active){
 const id=new URLSearchParams(window.location.search).get("story");
 if(id){
   const items=(d as Data).stories.filter(story=>story.owner_id===d.selectedId);
   const position=items.findIndex(story=>story.id===id);
   if(position<0){setError("This story is no longer available.");return;}
   setIndex(position);
 }
 setData(d);
}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[username]);
 const replyFrame=useRef<HTMLIFrameElement>(null);
 const [draftStory,setDraftStory]=useState("");
 const [notice,setNotice]=useState("");
 const replying=!!current && draftStory===current.id;
 useEffect(()=>{
   let timeout:number|undefined;
   setNotice("");setDraftStory("");
   const receive=(event:MessageEvent)=>{
     if(event.origin!=="https://messages.goongram.com" || event.source!==replyFrame.current?.contentWindow ||
        event.data?.type!=="story-reply"||event.data.id!==current?.id)return;
     setDraftStory(event.data.active?event.data.id:"");
     window.clearTimeout(timeout);
     setNotice(typeof event.data.status==="string"?event.data.status:"");
     timeout=window.setTimeout(()=>setNotice(""),4000);
   };
   window.addEventListener("message",receive);
   return()=>{window.removeEventListener("message",receive);window.clearTimeout(timeout);};
 },[current?.id]);
 const press=useRef<{id:number;story:string;x:number;y:number;time:number}|null>(null);
 const [holding,setHolding]=useState(false);
 const finishPress=(event:React.PointerEvent<HTMLButtonElement>,cancel=false)=>{
   const start=press.current;
   if(!start||start.id!==event.pointerId)return;
   press.current=null;
   setHolding(false);
   if(cancel||start.story!==current?.id||performance.now()-start.time>=250||
      Math.hypot(event.clientX-start.x,event.clientY-start.y)>14)return;
   const rect=event.currentTarget.getBoundingClientRect();
   if(start.x<rect.left+rect.width/2)previous();else next();
 };
 function jump(g:number,i=0){if(g>=0&&g<groups.length){setGroup(g);setIndex(i);setPaused(false);}}
 function next(){if(index+1<(groups[group]?.length||0))jump(group,index+1);else if(group+1<groups.length)jump(group+1);else window.location.assign("/");}
 function previous(){if(index>0)jump(group,index-1);else if(group>0)jump(group-1,groups[group-1].length-1);}
 useEffect(()=>{if(!current)return;progressRef.current=0;setProgress(0);setLiked(current.liked);if(current.owner_id!==data?.viewer)void action({action:"view",id:current.id}).catch(()=>{});},[current?.id,data?.viewer]);
 useEffect(()=>{if(!current)return;const timer=setInterval(()=>{if(Date.parse(current.expires_at)<=Date.now()){next();return;}if(replying||holding||paused||current.kind==="video")return;progressRef.current+=1.25;setProgress(Math.min(100,progressRef.current));if(progressRef.current>=100)next();},100);return()=>clearInterval(timer);},[replying,holding,current?.id,paused,group,index,groups]);
 useEffect(()=>{if(!video.current)return;if(replying||paused||holding)video.current.pause();else void video.current.play().catch(()=>{});},[replying,paused,holding,current?.id]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==="ArrowRight")next();if(e.key==="ArrowLeft")previous();if(e.key==="Escape")window.location.assign("/");if(e.key===" "){e.preventDefault();setPaused(p=>!p);}};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);},[group,index,groups]);
 async function like(){if(!current||busy)return;setBusy(true);try{await action({action:"like",id:current.id,liked:!liked});setLiked(v=>!v);}catch{setError("Could not update like.");}finally{setBusy(false);}}
 async function remove(){if(!current||!confirm("Delete this story?"))return;setBusy(true);try{await action({action:"delete",id:current.id});window.location.assign("/");}catch{setError("Could not delete story.");}finally{setBusy(false);}}
 async function share(){if(!current)return;const url=tracked(location.origin+"/stories/"+encodeURIComponent(current.owner.username));try{if(navigator.share)await navigator.share({url});else await navigator.clipboard.writeText(url);}catch{}}
 if(!current)return <div className="grid min-h-dvh place-items-center bg-[#171717] p-6 text-center text-white"><div><p>{error||(data?"No active stories.":"Loading stories...")}</p><a href="/" className="mt-4 inline-block text-[#8ea4ff]">Back to Home</a>{error?.startsWith("Sign in")&&<a href="/auth/login" className="ml-4 text-[#8ea4ff]">Log in</a>}</div></div>;
 const preview=(g:number)=>{const item=groups[g]?.[0];return item?<button key={item.owner_id} onClick={()=>jump(g)} className="hidden w-[138px] shrink-0 flex-col items-center justify-center gap-2 rounded-lg bg-[#282828] px-2 py-12 text-center lg:flex"><img src={item.owner.avatar_url||"/avatar-placeholder.png"} alt="" className="h-14 w-14 rounded-full object-cover"/><b className="w-full truncate text-sm">{item.owner.username}</b><span className="text-xs text-white/60">{relativePostTime(item.created_at)}</span></button>:<div className="hidden w-[138px] lg:block"/>;};
 return <div className="fixed inset-0 z-[100] flex items-center justify-center gap-4 overflow-hidden bg-[#171717] text-white"><a href="/" aria-label="Goongram home" className="absolute left-5 top-4 z-10 hidden lg:block">
   <Image unoptimized src="/icons/goon.png" width={150} height={65} alt="Goongram" className="h-auto max-h-14 w-[145px] object-contain object-left"/>
 </a><a href="/" aria-label="Close stories" className="hidden lg:block absolute right-4 top-4 z-[120] rounded-full bg-black/40 p-2"><X size={26}/></a>{preview(group-1)}<button aria-label="Previous story" onClick={previous} className="hidden rounded-full bg-white/10 p-1 lg:block"><ChevronLeft/></button><main className="relative h-full max-h-[100dvh] w-full max-w-[420px] overflow-hidden rounded-lg sm:h-[96dvh]" style={{background:current.background}}>
 {current.kind==="video"&&current.src?<video key={current.id} ref={video} onClick={()=>setPaused(p=>!p)} src={current.src} autoPlay muted={muted} playsInline className="h-full w-full object-contain" onEnded={next} onTimeUpdate={e=>{const v=e.currentTarget;if(v.duration)setProgress(Math.min(100,v.currentTime/v.duration*100));}} onError={()=>setError("Video unavailable.")}/>:current.kind==="image"&&current.src?<img key={current.id} src={current.src} alt="" className="h-full w-full object-contain" onError={()=>setError("Photo unavailable.")}/>:<div className="flex h-full items-center justify-center p-6 text-center text-xl font-bold whitespace-pre-wrap break-words">{current.body}</div>}
 <button type="button" aria-label="Tap left for previous, right for next, hold to pause"
   className="absolute inset-x-0 inset-y-20 touch-none select-none lg:hidden"
   onContextMenu={e=>e.preventDefault()}
   onPointerDown={e=>{
     if(!e.isPrimary||e.button!==0)return;
     e.currentTarget.setPointerCapture(e.pointerId);
     press.current={id:e.pointerId,story:current.id,x:e.clientX,y:e.clientY,time:performance.now()};
     setHolding(true);
   }}
   onPointerUp={e=>finishPress(e)} onPointerCancel={e=>finishPress(e,true)}
   onLostPointerCapture={e=>finishPress(e,true)} onClick={e=>{if(e.detail===0)next();}}/>
 <button aria-label="Previous" onClick={previous} className="absolute inset-y-20 left-0 hidden w-1/4 lg:block"/><button aria-label="Next" onClick={next} className="absolute inset-y-20 right-0 hidden w-1/4 lg:block"/>
 <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/65 to-transparent px-4 pt-[calc(4px+env(safe-area-inset-top))] pb-3 lg:pt-4 lg:pb-10">
 <a href="/" aria-label="Goongram home" className="mb-1 block w-fit lg:hidden">
   <Image unoptimized src="/icons/goon.png" width={119} height={50} alt="Goongram" className="h-8 w-[90px] object-contain object-left"/>
 </a>
 <div className="mb-3 flex gap-1">{groups[group].map((s,i)=><div className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/35" key={s.id}><div className="h-full bg-white" style={{width:(i<index?100:i===index?progress:0)+"%"}}/></div>)}</div><div className="flex items-center gap-2"><a href={"/"+encodeURIComponent(current.owner.username)}><img src={current.owner.avatar_url||"/avatar-placeholder.png"} alt="" className="h-8 w-8 rounded-full object-cover"/></a><a href={"/"+encodeURIComponent(current.owner.username)} className="min-w-0 truncate text-sm font-semibold">{current.owner.username}</a><span className="text-xs text-white/65">{relativePostTime(current.created_at)}</span><div className="flex-1"/>{current.kind==="video"&&<button onClick={()=>setMuted(v=>!v)} aria-label={muted?"Unmute":"Mute"}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button>}<button onClick={()=>setPaused(v=>!v)} aria-label={paused?"Play":"Pause"}>{paused?<Play size={20}/>:<Pause size={20}/>}</button>{current.owner_id===data?.viewer&&<button aria-label="Delete story" onClick={()=>void remove()} disabled={busy}><Trash2 size={19}/></button>}</div></div>
 {current.kind!=="text"&&current.body&&<p className="pointer-events-none absolute inset-x-6 bottom-24 text-center font-semibold drop-shadow-lg">{current.body}</p>}
 <div className="absolute inset-x-0 bottom-0 flex items-center gap-4 bg-gradient-to-t from-black/70 to-transparent p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">{current.owner_id!==data?.viewer?<iframe
   key={current.id} ref={replyFrame}
   title={"Message "+current.owner.username}
   referrerPolicy="no-referrer"
   className="h-11 min-w-0 flex-1 rounded-full border-0 bg-transparent [color-scheme:normal]"
   src={"https://messages.goongram.com/story-reply.html#"+new URLSearchParams({id:current.id,owner:current.owner_id,viewer:data?.viewer||"",name:current.owner.username}).toString()}
 />:<span className="flex-1 text-xs">Your story</span>}<button disabled={busy} aria-label={liked?"Unlike story":"Like story"} onClick={()=>void like()}><Heart className={liked?"fill-red-500 text-red-500":""}/></button><button aria-label="Share story" onClick={()=>void share()}><Send/></button></div>{notice&&<p role="status" className="pointer-events-none absolute inset-x-4 bottom-[calc(76px+env(safe-area-inset-bottom))] rounded-xl bg-black/85 p-2 text-center text-sm">{notice}</p>}{error&&<p role="alert" className="absolute inset-x-4 bottom-20 rounded bg-black/80 p-2 text-xs">{error}</p>}
 </main><button aria-label="Next story" onClick={next} className="hidden rounded-full bg-white/10 p-1 lg:block"><ChevronRight/></button>{preview(group+1)}</div>;
}
