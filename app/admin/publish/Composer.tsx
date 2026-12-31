"use client";

import XImport from "./XImport";
import ProfileHighlights from "@/app/components/profile/ProfileHighlights";
import {publishTextStory} from "./actions";
import {useEffect,useRef,useState} from "react";
import {CircleDashed,ArrowLeft,ArrowRight,CloudUpload,Layers,Images,Trash2} from "lucide-react";
import {audiences,batchError,tagsFor,type Asset,type Draft,type Publisher} from "@/lib/adminBatch";
import {MEDIA_MIME,validateSelection} from "@/lib/carousels";

async function sendBatch<T>(action:"prepare"|"publish",posts:Draft[],ticket?:string):Promise<T>{
  const response=await fetch("/api/admin/publish",{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,posts,ticket}),
  });
  if(response.status===401)throw Error("Your session expired. Sign in in a new tab, then retry here.");
  if(!response.ok)throw Error("Publish request failed ("+response.status+"). Your queue is still here.");
  const result=await response.json();
  if(result.error)throw Error(result.error);
  return result;
}

type Media=Asset & {blob:File;id:string};
type Post=Omit<Draft,"files">&{files:Media[];id:string};
type Defaults=Pick<Post,"owner"|"audience"|"tags">;
type Job={ticket:string;urls:string[];done:Set<number>;posts:Draft[]};
const field="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0a0c10] px-3 py-2.5 text-sm text-white outline-none focus:border-blue-400";
const button="rounded-lg px-3 py-2 text-sm font-medium hover:bg-white/10 disabled:opacity-40";

function Settings({owners,value,change,story}:{story:boolean;owners:Publisher[];value:Defaults;change:(v:Partial<Defaults>)=>void}){
  const count=tagsFor(value.tags).length;
  return <div className="grid gap-3 text-xs text-white/70 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_2fr]">
    <label>Account
      <select className={field} value={value.owner} onChange={e=>change({owner:e.target.value})}>
        <option value="">Choose account</option>
        {owners.map(p=><option key={p.id} value={p.id}>@{p.username}</option>)}
        {value.owner&&!owners.some(p=>p.id===value.owner)&&<option value={value.owner} disabled>Disabled account</option>}
      </select>
    </label>
    {!story&&<><label>Audience
      <select className={field+" capitalize"} value={value.audience} onChange={e=>change({audience:e.target.value})}>
        {audiences.map(a=><option key={a}>{a}</option>)}
      </select>
    </label>
    <label className="sm:col-span-2 xl:col-span-1">Tags · 3–10 different tags
      <span className={"float-right "+(count>=3&&count<=10?"text-green-400":"")}>{count}/10</span>
      <input className={field} maxLength={1000} placeholder="Separate with commas" value={value.tags} onChange={e=>change({tags:e.target.value})}/>
    </label></>}
  </div>;
}

function Preview({file,onDuration}:{file:File;onDuration:(n:number)=>void}){
  const [url,setUrl]=useState("");
  useEffect(()=>{
    const src=URL.createObjectURL(file);
    setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  if(!url)return null;
  const style="h-24 w-24 shrink-0 rounded-lg bg-black object-contain";
  return file.type.startsWith("video/")?
    <video controls muted playsInline preload="metadata" src={url} className={style}
      onLoadedMetadata={e=>{if(Number.isFinite(e.currentTarget.duration))onDuration(e.currentTarget.duration);}}/>:
    <img src={url} alt={file.name} className={style}/>;
}

function upload(file:File,url:string,progress:(n:number)=>void){
  return new Promise<void>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const fail=()=>reject(Error("Upload failed for "+file.name+". Check your connection and retry."));
    xhr.open("PUT",url);
    xhr.timeout=file.type.startsWith("video/")?3600000:600000;
    xhr.setRequestHeader("Content-Type",file.type);
    xhr.upload.onprogress=e=>progress(e.loaded);
    xhr.onerror=xhr.onabort=xhr.ontimeout=fail;
    xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():fail();
    xhr.send(file);
  });
}

export default function Composer({owners,defaultOwner=""}:{owners:Publisher[];defaultOwner?:string}){
  const [defaults,setDefaults]=useState<Defaults>({owner:defaultOwner,audience:audiences[0],tags:""});
  const [posts,setPosts]=useState<Post[]>([]);
  const [caption,setCaption]=useState("");
  const [background,setBackground]=useState("#203b67");
  const textId=useRef("");
  const [story,setStory]=useState(false);
  const [carousel,setCarousel]=useState(false);
  const [over,setOver]=useState(false);
  const [busy,setBusy]=useState(false);
  const [importing,setImporting]=useState(false);
  const [locked,setLocked]=useState(false);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const [percent,setPercent]=useState(0);
  const picker=useRef<HTMLInputElement>(null);
  const job=useRef<Job|null>(null);
  const files=posts.flatMap(p=>p.files);
  const problem=posts.length?(batchError(posts)|| (posts.some(p=>!owners.some(o=>o.id===p.owner))?"Choose an enabled account.":"")):"";
  function patch(id:string,change:Partial<Post>){
    setPosts(list=>list.map(p=>p.id===id?{...p,...change}:p));
  }
  function add(selection:FileList|File[]|null){
    if(!selection?.length||busy||locked||(importing&&!Array.isArray(selection)))return;
    setStatus("");
    const picked=Array.from(selection);
    if(files.length+picked.length>20)return setError("You can add "+(20-files.length)+" more files in this batch.");
    if(carousel&&(picked.length<2||picked.length>10))return setError("Select 2–10 files together for one carousel.");
    for(const file of picked){
      const why=validateSelection([file]);
      if(why)return setError(file.name+" · "+why);
    }
    const items=picked.map(blob=>({blob,type:blob.type,size:blob.size,id:crypto.randomUUID(),caption:"",duration:null}));
    const groups=carousel?[items]:items.map(item=>[item]);
    setError("");
    setPosts(list=>[...list,...groups.map(group=>({...defaults,story,id:crypto.randomUUID(),files:group,description:""}))]);
  }
  function clear(){
    setPosts([]);setLocked(false);job.current=null;setPercent(0);setError("");setStatus("");
  }
  async function textStory(){
    if(busy||posts.length||!caption.trim()||!defaults.owner)return;
    setBusy(true);setError("");setStatus("");
    try{
      textId.current ||= crypto.randomUUID();
      const result=await publishTextStory(defaults.owner,textId.current,caption,background);
      if(result.error)return setError(result.error);
      setCaption("");textId.current="";setStatus("Text story published.");
    }catch{setError("Could not confirm publication. Retry or check the profile.");}
    finally{setBusy(false);}
  }
  async function publish(){
    if(busy||problem||!posts.length)return;
    setError("");setBusy(true);setStatus("Preparing uploads…");
    try{
      if(!job.current){
        // Only send metadata through server actions. File contents go directly to R2.
        const drafts=posts.map(({owner,audience,tags,description,files})=>({story,owner,audience,tags,description,
          files:files.map(({size,type,duration,caption})=>({size,type,duration,caption}))}));
        const next=await sendBatch<{ticket:string;urls:string[]}>("prepare",drafts);
        job.current={ticket:next.ticket,urls:next.urls,posts:drafts,done:new Set()};
        setLocked(true);
      }
      const current=job.current;
      const total=files.reduce((s,f)=>s+f.size,0);
      const bytes=files.map((f,i)=>current.done.has(i)?f.size:0);
      const progress=(i:number,n:number)=>{
        bytes[i]=n;
        setPercent(Math.floor(100*bytes.reduce((s,x)=>s+x,0)/total));
      };
      const remaining=files.map((_,i)=>i).filter(i=>!current.done.has(i));
      for(let i=0;i<remaining.length;i+=3){
        setStatus("Uploading · "+current.done.size+" of "+files.length+" complete");
        const results=await Promise.allSettled(remaining.slice(i,i+3).map(async index=>{
          const file=files[index];
          await upload(file.blob,current.urls[index],n=>progress(index,n));
          current.done.add(index);
          progress(index,file.size);
        }));
        for(const r of results)if(r.status==="rejected")throw r.reason;
      }
      setStatus("Verifying files and publishing…");
      const result=await sendBatch<{count:number}>("publish",current.posts,current.ticket);
      clear();
      const noun=story?(result.count===1?"story":"stories"):(result.count===1?"post":"posts");
      setStatus(result.count+" "+noun+" published.");
    }catch(e){
      setStatus("");
      setError(e instanceof Error?e.message:"Could not publish. Retry this batch.");
    }finally{setBusy(false);}
  }
  return <div className="space-y-4">
    {owners.filter(o=>o.id===defaults.owner).map(o=><section key={o.id} className="rounded-2xl bg-[#0d1013] p-4">
      <h2 className="font-semibold">Highlights for @{o.username}</h2>
      <ProfileHighlights username={o.username} admin />
    </section>)}
    <fieldset disabled={locked||busy||importing} className="min-w-0 space-y-4">
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[#13161c] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Defaults for new {story?"stories":"posts"}</h2>
          <button className={button+" text-blue-300"} disabled={!posts.length} onClick={()=>setPosts(list=>list.map(p=>({...p,...defaults})))}>Apply to all</button>
        </div>
        <Settings story={story} owners={owners} value={defaults} change={v=>setDefaults({...defaults,...v})}/>
        <div className="flex flex-wrap gap-1">
          {[false,true].map((group,i)=>{
            const Icon=group?Layers:Images;
            return <button key={i} disabled={story&&!!posts.length} aria-pressed={!story&&carousel===group} className={button+" flex items-center gap-2 "+(!story&&carousel===group?"bg-blue-500/20 text-blue-200":"text-white/60")} onClick={()=>{setStory(false);setCarousel(group);setError("");}}>
              <Icon size={16}/>{group?"One carousel":"Separate posts"}
            </button>;
          })}
          <button disabled={!story&&!!posts.length} aria-pressed={story} className={button+" flex items-center gap-2 "+(story?"bg-blue-500/20 text-blue-200":"text-white/60")} onClick={()=>{setStory(true);setCarousel(false);setError("");}}>
            <CircleDashed size={16}/> Stories
          </button>
        </div>
        {story&&<p className="text-xs text-blue-200">Each photo or video becomes a separate 24-hour story. Up to 20 active stories per account.</p>}
        {story&&!posts.length&&<details className="rounded-xl border border-white/10 p-3 text-sm">
          <summary className="cursor-pointer">Write a text story</summary>
          <textarea className={field+" text-center"} style={{backgroundColor:background}} rows={4} maxLength={500} placeholder="Story text" value={caption} onChange={e=>{textId.current="";setCaption(e.target.value);}}/>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2">Background <input type="color" value={background} onChange={e=>{textId.current="";setBackground(e.target.value);}}/></label>
            <button className={button+" bg-blue-600"} disabled={busy||!defaults.owner||!caption.trim()} onClick={textStory}>Publish text story</button>
          </div>
        </details>}
        {!!posts.length&&<p className="text-xs text-white/60">Publish or clear this batch before switching between posts and stories.</p>}
        <input type="file" multiple hidden ref={picker} accept={Object.keys(MEDIA_MIME).join(",")} onChange={e=>{add(e.target.files);e.target.value="";}}/>
        <button className={"grid w-full place-items-center gap-1 rounded-xl border border-dashed p-6 text-center disabled:opacity-60 "+(over?"border-blue-300 bg-blue-500/20":"border-white/25 bg-black/20 hover:border-blue-400")}
          onDragOver={e=>{e.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)}
          onDrop={e=>{e.preventDefault();setOver(false);add(e.dataTransfer.files);}} onClick={()=>picker.current?.click()}>
          <CloudUpload size={26} className="mb-2 text-blue-400"/>
          <span className="text-sm font-semibold">{carousel?"Drop 2–10 files together":"Drop photos or videos"} or browse</span>
          <span className="text-xs text-white/55">20 MB per photo · 20 files total</span>
        </button>
      </section>
    </fieldset>
    <XImport disabled={busy||locked} remaining={20-files.length} carousel={carousel}
      onBusy={setImporting} onAdd={add}/>
    <fieldset disabled={locked||busy||importing} className="min-w-0 space-y-4">
      {posts.map((post,i)=><article key={post.id} className="space-y-4 rounded-2xl border border-white/10 bg-[#121419] p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{story?"Story":"Post"} {i+1} · {post.files.length>1?"Carousel ("+post.files.length+")":post.files[0].type.startsWith("video/")?"Video":"Photo"}</h3>
          <button aria-label={"Remove post "+(i+1)} className={button+" text-white/60 hover:text-red-300"} onClick={()=>setPosts(list=>list.filter(p=>p.id!==post.id))}><Trash2 size={16}/></button>
        </div>
        {post.files.map((f,j)=>{
          const move=(offset:number)=>{
            const list=post.files.slice();
            list.splice(j,1);list.splice(j+offset,0,f);patch(post.id,{files:list});
          };
          return <div key={f.id} className="flex items-center gap-3">
            <Preview file={f.blob} onDuration={duration=>setPosts(list=>list.map(p=>p.id!==post.id?p:{...p,files:p.files.map(a=>a.id===f.id?{...a,duration}:a)}))}/>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-white/70">{j+1}. {f.blob.name}</p>
              {post.files.length>1&&<>
                <input className={field} placeholder="Slide caption (optional)" maxLength={500} value={f.caption}
                  onChange={e=>patch(post.id,{files:post.files.map(a=>a.id===f.id?{...a,caption:e.target.value}:a)})}/>
                <div className="mt-1 flex gap-1">
                  <button className={button} disabled={j===0} aria-label="Move earlier" onClick={()=>move(-1)}><ArrowLeft size={14}/></button>
                  <button className={button} disabled={j===post.files.length-1} aria-label="Move later" onClick={()=>move(1)}><ArrowRight size={14}/></button>
                  <button className={button} aria-label="Remove slide" onClick={()=>{const files=post.files.filter(a=>a.id!==f.id);patch(post.id,{files,description:files.length===1?[post.description,files[0].caption].filter(Boolean).join("\n"):post.description});}}><Trash2 size={14}/></button>
                </div>
              </>}
            </div>
          </div>;
        })}
        <Settings story={story} owners={owners} value={post} change={v=>patch(post.id,v)}/>
        <textarea className={field} rows={2} maxLength={story?500:5000} placeholder={story?"Story caption (optional)":"Post details (optional)"} value={post.description} onChange={e=>patch(post.id,{description:e.target.value})}/>
      </article>)}
    </fieldset>
    <footer className="sticky bottom-12 z-10 space-y-2 rounded-2xl border border-white/15 bg-[#151820] p-4 shadow-xl lg:bottom-3">
      {error&&<p role="alert" className="text-sm text-red-300">{error} {error.startsWith("Your session expired")&&<a className="underline" href="/admin/login" target="_blank" rel="noopener noreferrer">Sign in</a>}</p>}
      {problem&&<p className="text-sm text-amber-200">{problem}</p>}
      <p role="status" className="text-sm text-blue-200">{status}</p>
      {busy&&<progress className="h-1.5 w-full accent-blue-500" value={percent} max={100}/>}
      <div className="flex flex-wrap items-center gap-2">
        <strong className="mr-auto text-sm tabular-nums">{files.length}/20 files · {posts.length} {story?(posts.length===1?"story":"stories"):(posts.length===1?"post":"posts")}</strong>
        <button className={button} disabled={importing||busy||!posts.length} onClick={()=>{if(confirm("Discard this queue? Uploaded files may remain in storage."))clear();}}>Clear</button>
        <button className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50" disabled={importing||busy||!!problem||!posts.length} onClick={()=>void publish()}>
          {busy?percent+"%":locked?"Retry":"Publish all"}
        </button>
      </div>
    </footer>
  </div>;
}

