"use client";

import {useEffect,useState,useRef} from "react";
import {readArchive, importBookmarkFiles, bookmarkLinks, type ArchivePost} from "@/lib/xArchive";
import {validateSelection} from "@/lib/carousels";
import {uploadCarousel,uploadSingleImage,uploadTrimmedVideo,type AudienceType} from "@/lib/client/mediaUploads";

const field="w-full rounded-xl border border-white/15 bg-neutral-900 p-3 text-sm text-white";
const action="rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold hover:bg-blue-500 disabled:opacity-40";
function Preview({file}:{file:File}){
  const [src,setSrc]=useState("");
  useEffect(()=>{
    const url=URL.createObjectURL(file);
    setSrc(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  if(!src)return null;
  return file.type.startsWith("video/")?<video className="h-32 max-w-full rounded-lg" src={src} controls playsInline preload="metadata"/>:
    <img src={src} className="h-32 max-w-full rounded-lg object-contain" alt={file.name}/>;
}

async function duration(file:File){
  const video=document.createElement("video");
  const url=URL.createObjectURL(file);
  try{
    return await new Promise<number>((resolve,reject)=>{
      const fail=()=>{clearTimeout(timer);reject(Error("Unable to read video duration."));};
      const timer=setTimeout(fail,15000);
      video.onloadedmetadata=()=>{
        clearTimeout(timer);
        if(Number.isFinite(video.duration)&&video.duration>0) resolve(video.duration);
        else fail();
      };
      video.onerror=fail;
      video.preload="metadata";
      video.src=url;
    });
  } finally {video.removeAttribute("src");video.load();URL.revokeObjectURL(url);}
}

export default function ImportPage(){
  const [all,setPosts]=useState<ArchivePost[]>([]);
  const [reposts,setReposts]=useState(false);
  const posts=all.filter(p=>!!p.repostUrl===reposts);
  const repostCount=all.filter(p=>p.repostUrl).length;
  const [selected,setSelected]=useState<string[]>([]);
  const [done,setDone]=useState<string[]>([]);
  const [errors,setErrors]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [limit,setLimit]=useState(20);
  const [audience,setAudience]=useState("");
  const [tags,setTags]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [input,setInput]=useState("");
  const links=bookmarkLinks(input);
  const stop=useRef(false);
  const labels=[...new Set(tags.split(/[,\s]+/).map(s=>s.replace(/^#/,"").toLowerCase()).filter(Boolean))];
  useEffect(()=>{
    if(!busy)return;
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue="";}
    window.addEventListener("beforeunload",warn);
    return ()=>{stop.current=true;window.removeEventListener("beforeunload",warn);};
  },[busy]);

  const [bookmarkStatus,setBookmarkStatus]=useState("");
  async function addBookmarks(files:File[]){
    try{
      const imported=await importBookmarkFiles(files);
      if(imported.length)setInput(prev=>bookmarkLinks([prev,...imported].join("\n")).join("\n"));
      setBookmarkStatus(imported.length?"Found "+imported.length+" distinct links. Duplicates merged.":"No post links found. Try a bookmark export containing post URLs or tweet IDs.");
    }catch(e){setBookmarkStatus(String(e));}
  }

  async function scan(files:File[]){
    setBusy(true);setReposts(false);setPosts([]);setSelected([]);setErrors({});setConfirmed(false);setLimit(20);
    setMessage("Reading your archive locally…");
    try{
      const bookmarks=files.filter(file=>/(?:^|\/)data\/bookmarks?(?:-part\d+)?\.(?:js|json|csv|txt|html)$/i.test(file.webkitRelativePath));
      if(bookmarks.length)await addBookmarks(bookmarks);
      else setBookmarkStatus("No bookmark file found in this archive. You can import a separate file below.");
      const result=await readArchive(files);
      setPosts(result.posts);
      setReposts(result.posts.every(p=>!!p.repostUrl));
      setMessage(result.posts.length+" posts found. "+result.skipped+" incomplete originals skipped.");
    }catch(e){setMessage(e instanceof SyntaxError?"Could not read the X post index.":String(e));}
    finally{setBusy(false);}
  }

  async function publish(){
    if(busy||!confirmed||!audience||labels.length<3||labels.length>10||!selected.length||selected.length>20)return;
    stop.current=false;setBusy(true);setErrors({});
    let count=0;
    for(const post of posts.filter(p=>selected.includes(p.id))){
      if(stop.current)break;
      const files=post.files;
      if(!files.length) continue;
      const form={description:post.repostUrl?post.caption+"\n\nSource: "+post.repostUrl:post.caption,audience:audience as AudienceType,tags:labels};
      const opts={onUploadProgress:(percent:number)=>setMessage("Post "+post.id+" · "+percent+"% uploaded. Keep this page open.")};
      try{
        const error=validateSelection(files);
        if(error)throw Error(error);
        setMessage("Preparing "+post.id);
        if(files.length>1)await uploadCarousel(files,form,opts);
        else if(files[0].type.startsWith("video/")){
          const end=await duration(files[0]);
          await uploadTrimmedVideo({file:files[0],start:0,end,muted:false},form,{...opts,durationSeconds:end});
        }else await uploadSingleImage(files[0],form,opts);
        count++;
        setDone(prev=>[...prev,post.id]);
        setSelected(prev=>prev.filter(id=>id!==post.id));
      }catch(e){setErrors(prev=>({...prev,[post.id]:e instanceof Error?e.message:"Upload failed"}));}
    }
    setMessage(count+" of "+selected.length+" published. Check your profile before retrying any failures.");
    setConfirmed(false);setBusy(false);
  }

  return <main className="mx-auto min-h-screen max-w-3xl space-y-6 px-4 py-8 pb-28 text-white">
    <a className="text-sm text-blue-300" href="/upload">← Upload</a>
    <h1 className="text-3xl font-bold">Import from X</h1>
    <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[.03] p-5">
      <h2 className="text-xl font-semibold">Get your X archive</h2>
      <a href="https://x.com/settings/download_your_data" className={action+" inline-block"} target="_blank" rel="noreferrer">Request archive on X ↗</a>
      <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-white/80">
        <li>Sign in on X. If the link opens your settings, choose <strong>Settings and privacy → Your account → Download an archive of your data</strong>.</li>
        <li>Confirm your password and verification code on X only. Choose <strong>Request archive</strong>.</li>
        <li>Wait for X’s email or notification. Return to the same page and choose <strong>Download archive</strong>.</li>
        <li>Extract the ZIP. On Windows choose Extract All. On Mac double-click the ZIP. Select the extracted <strong>data</strong> folder below, keeping tweets.js and tweets_media together.</li>
        <li>Review Originals and Reposts, choose up to 20 posts, then set the audience and tags. Only selected posts are published. Direct messages are excluded.</li>
      </ol>
      <a href="https://help.x.com/en/managing-your-account/how-to-download-your-x-archive" target="_blank" rel="noreferrer" className="text-sm text-blue-300 underline">X’s archive guide for mobile and desktop</a>
    </section>
    <input aria-label="Extracted archive folder" className={field} type="file" multiple {...{webkitdirectory:""}} disabled={busy}
      onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";if(files.length)void scan(files);}}/>
    <section className="space-y-3 rounded-xl border border-white/10 p-4">
      <h2 className="font-semibold">Import bookmarks · {links.length}</h2>
      <p className="text-sm text-white/70">X archives often omit bookmarks. We check for a bookmark file automatically. You can also select multiple JSON, CSV, text or HTML exports below.</p>
      <p className="text-sm text-white/70">On desktop, try opening <a className="underline text-blue-300" href="https://x.com/i/bookmarks" target="_blank" rel="noreferrer">X Bookmarks</a> and saving the page as HTML with Ctrl+S or ⌘S. Only links present in the saved page can be imported. Check the results for missing or unrelated posts.</p>
      <input className={field} type="file" multiple accept=".txt,.html,.htm,.csv,.json,.js" aria-label="Import bookmark files" onChange={e=>{
        const files=Array.from(e.target.files??[]);e.target.value="";
        if(files.length)void addBookmarks(files);
      }}/>
      <p role="status" className="text-sm text-blue-200">{bookmarkStatus}</p>
      <p className="text-xs text-white/60">Private links only. No sign-in connection, publishing or media downloads. Save a copy before leaving this tab. Anyone with the file can read it.</p>
      <details><summary className="cursor-pointer text-sm">Paste or edit links manually</summary>
        <textarea className={field} aria-label="X bookmark links" value={input} onChange={e=>setInput(e.target.value)}/>
      </details>
      {links.length>0&&<button className={action} onClick={()=>{
        const url=URL.createObjectURL(new Blob([links.join("\n")],{type:"text/plain"}));
        const a=document.createElement("a");a.href=url;a.download="x-links.txt";a.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}>Save {links.length} links locally</button>}
      <div className="max-h-60 overflow-auto">{links.map(link=><a className="block py-2 text-blue-300" key={link} href={link} target="_blank" rel="noreferrer">{link}</a>)}</div>
    </section>
    <p role="status" className="text-blue-200">{message}</p>
    {repostCount>0&&<div className="space-y-3"><div className="flex gap-3">
      {[false,true].map(tab=><button key={String(tab)} disabled={busy} aria-pressed={reposts===tab} className={reposts===tab?action:field+" !w-auto"} onClick={()=>{if(tab!==reposts){setSelected([]);setLimit(20);setConfirmed(false);setReposts(tab);}}}>{tab?"Reposts ("+repostCount+")":"Originals ("+(all.length-repostCount)+")"}</button>)}
    </div>{reposts&&<p className="text-sm text-white/70">Only publish reposts you have permission to share. The source link will be included. Items without complete archive media are private links only.</p>}</div>}
    {busy&&posts.length>0&&<button className={action} onClick={()=>{stop.current=true;setMessage("Stopping after this post…");}}>Stop after current post</button>}
    {posts.length>0&&<fieldset disabled={busy} className="min-w-0 space-y-4">
      <legend className="mb-3 font-semibold">Review posts · {selected.length} of 20 selected</legend>
      <div className="flex gap-4 text-sm text-blue-300">
        <button onClick={()=>{setConfirmed(false);setSelected(posts.slice(0,limit).filter(p=>!done.includes(p.id)&&!validateSelection(p.files)).slice(0,20).map(p=>p.id));}}>Select up to 20 shown</button>
        <button onClick={()=>{setSelected([]);setConfirmed(false);}}>Clear selection</button>
      </div>
      <div className="max-h-[55vh] space-y-3 overflow-y-auto">
        {posts.slice(0,limit).map(p=>{
          const issue=validateSelection(p.files);
          const checked=selected.includes(p.id);
          const saved=done.includes(p.id);
          return <article key={p.id} className="space-y-3 rounded-xl border border-white/15 p-3">
            {p.repostUrl&&<a className="text-blue-300 text-sm" href={p.repostUrl} target="_blank" rel="noreferrer">View on X</a>}
            {!p.files.length?<p className="text-sm text-white/60">Link only · Media missing from archive</p>:<label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={checked} disabled={saved||!!issue||(!checked&&selected.length>=20)} onChange={()=>{setConfirmed(false);setSelected(checked?selected.filter(id=>id!==p.id):[...selected,p.id]);}}/>
              {saved?"Published":issue||p.id} · {p.files.length} files</label>}
            <div className="flex gap-2 overflow-x-auto">{p.files.map(file=><Preview key={file.name} file={file}/>)}</div>
            <p className="whitespace-pre-wrap break-words text-sm">{p.caption}</p>
            {errors[p.id]&&<p className="text-red-300">{errors[p.id]}</p>}
          </article>;
        })}
        {limit<posts.length&&<button className={action} onClick={()=>setLimit(limit+20)}>Show more</button>}
      </div>
      <select className={field} aria-label="Audience" value={audience} onChange={e=>setAudience(e.target.value)}>
        <option value="">Choose audience for batch</option>
        {["straight","gay","trans","bisexual","lesbian","animated"].map(a=><option key={a}>{a}</option>)}
      </select>
      <input className={field} aria-label="Tags" placeholder="3–10 shared tags, separated by commas" value={tags} onChange={e=>setTags(e.target.value)}/>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I have permission to publish every selected post. All people in explicit media are adults who consented to creation and public distribution.</label>
      <button className={action} disabled={!selected.length||!confirmed||!audience||labels.length<3||labels.length>10} onClick={publish}>Publish {selected.length} public posts</button>
    </fieldset>}
  </main>;
}
