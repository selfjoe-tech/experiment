import type {Clip} from "./xImport";

class SessionExpired extends Error {}

export async function fetchAdminClip(clip:Clip,signal:AbortSignal){
  const qualities=clip.qualityOptions.map(o=>o.quality).filter(q=>typeof q==="number");
  for(const quality of qualities.length?qualities:["best"]){
    let offset=0,total=0,tag:string|null=null,ticket=clip.ticket;
    const parts:Blob[]=[];
    try{
      do{
        for(let attempt=0;attempt<2;attempt++){
          try{
            const res=await fetch("/api/admin/import-video",{
              method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",
              body:JSON.stringify({url:clip.url,itemId:clip.itemId,quality,offset,ticket}),
              cache:"no-store",redirect:"error",signal:AbortSignal.any([signal,AbortSignal.timeout(110000)])
            });
            if(res.status===401)throw new SessionExpired("Sign in to admin again, then retry.");
            if(!res.ok)throw Error("Video segment unavailable.");
            const size=Number(res.headers.get("X-Video-Size"));
            const nextTag=res.headers.get("X-Video-Tag");
            if(!Number.isSafeInteger(size)||size<=offset||res.headers.get("X-Video-Offset")!==String(offset)||
              (offset>0&&(size!==total||tag!==nextTag)))throw Error("Video changed during transfer.");
            const part=await res.blob();
            if(!part.size||offset+part.size>size)throw Error("Invalid video segment.");
            if(!offset&&await part.slice(4,8).text()!=="ftyp")throw Error("Invalid MP4.");
            parts.push(part);
            offset+=part.size;
            total=size;
            tag=nextTag;
            ticket=res.headers.get("X-Video-Ticket")||ticket;
            break;
          }catch(error){
            if(signal.aborted||error instanceof SessionExpired||attempt)throw error;
          }
        }
      }while(offset<total);
      return new File(parts,"x-video.mp4",{type:"video/mp4"});
    }catch(error){
      if(signal.aborted||error instanceof SessionExpired)throw error;
    }
  }
  throw Error("Could not transfer this X video at any available resolution. Check the link again or deselect it to import the others.");
}
