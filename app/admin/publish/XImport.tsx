"use client";

import {useEffect,useRef,useState} from "react";
import {BATCH_LIMIT,inspectPost,parsePostLinks,type Clip} from "@/lib/xImport";
import {validateSelection} from "@/lib/carousels";
import {fetchAdminClip} from "@/lib/adminXImport";

type Props={
  disabled:boolean; remaining:number; carousel:boolean;
  onBusy:(busy:boolean)=>void; onAdd:(files:File[])=>void;
};
const explain=(e:unknown)=>e instanceof Error?e.message:"Import failed. Please retry.";
const button="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold hover:bg-blue-500 disabled:opacity-40";

export default function XImport({disabled,remaining,carousel,onBusy,onAdd}:Props){
  const [input,setInput]=useState("");
  const [rows,setRows]=useState<{clip:Clip;label:string;selected:boolean}[]>([]);
  const [errors,setErrors]=useState<string[]>([]);
  const [progress,setProgress]=useState("");
  const task=useRef<AbortController|null>(null);
  useEffect(()=>()=>task.current?.abort(),[]);
  const {urls,invalid,duplicates}=parsePostLinks(input);
  const selected=rows.filter(row=>row.selected);
  const limit=Math.min(remaining,carousel?10:BATCH_LIMIT);
  const min=carousel?2:1;

  async function run(check:boolean){
    if(task.current||disabled)return;
    const controller=task.current=new AbortController();
    const {signal}=controller;
    onBusy(true);
    setErrors([]);
    try{
      if(check){
        setRows([]);
        const found=new Map<string,typeof rows[number]>();
        const issues:string[]=[];
        for(const [i,url] of urls.entries()){
          setProgress(`Checking link ${i+1} of ${urls.length}…`);
          try{
            const videos=await inspectPost(url,signal);
            videos.forEach((clip,j)=>{
              if(!found.has(clip.itemId))found.set(clip.itemId,{
                clip,label:`Link ${i+1} · Video ${j+1}`,selected:found.size<limit
              });
            });
          }catch(e){issues.push(`Link ${i+1} · ${explain(e)}`);}
          if(signal.aborted)return;
        }
        setErrors(issues);
        setRows([...found.values()]);
      }else{
        const files:File[]=[];
        for(const {clip,label} of selected){
          setProgress(`Importing video ${files.length+1} of ${selected.length}…`);
          const file=await fetchAdminClip(clip,signal);
          if(signal.aborted)return;
          const issue=validateSelection([file]);
          if(issue)throw Error(label+" · "+issue);
          files.push(new File([file],label+".mp4",{type:file.type}));
        }
        onAdd(files);
        setRows(rows.filter(row=>!row.selected));
        setInput("");
      }
    }catch(e){if(!signal.aborted)setErrors([explain(e)]);}
    finally{task.current=null;setProgress("");onBusy(false);}
  }

  return <details className="rounded-2xl border border-white/10 bg-[#13161c] p-4 text-sm sm:p-5">
    <summary className="cursor-pointer font-semibold text-blue-200">Import from X</summary>
    <fieldset disabled={disabled||!!progress} className="mt-3 min-w-0 space-y-3">
      <p className="text-white/70">Paste up to 20 public X post links, one per line. Only import videos you have permission to publish. You can change the account on each queued post.</p>
      <textarea aria-label="X post links" className="w-full rounded-lg border border-white/15 bg-black/30 p-3" rows={3}
        placeholder="https://x.com/username/status/…" value={input}
        onChange={e=>{setInput(e.target.value);setRows([]);setErrors([]);}}/>
      {!!invalid.length&&<p role="alert">Check link numbers {invalid.join(", ")}.</p>}
      {!!duplicates&&<p>Duplicate links skipped · {duplicates}</p>}
      {urls.length>BATCH_LIMIT&&<p>Use up to 20 links at once.</p>}
      <button type="button" className={button} disabled={!urls.length||!!invalid.length||urls.length>BATCH_LIMIT||!remaining}
        onClick={()=>void run(true)}>Check links</button>
      {rows.map(({clip,label,selected},i)=><label key={clip.itemId} className="flex items-center gap-3 rounded-lg bg-black/20 p-2">
        <input type="checkbox" checked={selected} onChange={()=>setRows(rows.map((r,j)=>i===j?{...r,selected:!selected}:r))}/>
        {clip.thumbnail&&<img src={clip.thumbnail} referrerPolicy="no-referrer" alt="" className="h-14 w-20 rounded object-cover"/>}
        {label}
      </label>)}
      {!!rows.length&&<>
        <p>{selected.length} selected · {limit<min?"Clear space in this batch.":carousel?`Choose 2–${limit} for one carousel.`:`Up to ${limit} more videos.`}</p>
        <button type="button" className={button} disabled={selected.length<min||selected.length>limit}
          onClick={()=>void run(false)}>Add to queue</button>
      </>}
    </fieldset>
    {progress&&<div role="status" className="mt-3">{progress} <button type="button" className="ml-3 underline" onClick={()=>task.current?.abort()}>Cancel</button></div>}
    {errors.map((message,i)=><p role="alert" key={i} className="mt-2 text-red-300">{message}</p>)}
  </details>;
}
