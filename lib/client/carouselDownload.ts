"use client";
import type {CarouselItem} from "@/lib/carousels";
import {carouselDownloadName} from "@/lib/carouselDownloads";
const MIB=1024*1024;
type Options={signal:AbortSignal;onProgress:(percent:number)=>void;onStage:(stage:string)=>void};
async function fetchMedia(item:CarouselItem,opts:Options):Promise<Blob>{
 const u=new URL(item.src);
 if(u.origin!=="https://media.goongram.com"||u.username||u.password||u.search||u.hash||!u.pathname.startsWith(item.type==="video"?"/videos/":"/images/"))throw Error("Invalid media source.");
 const limit=(item.type==="video"?100:20)*MIB;
 opts.onStage("Retrieving media…");
 const response=await fetch(u.href,{mode:"cors",credentials:"omit",redirect:"error",signal:opts.signal});
 if(!response.ok||!response.body)throw Error("Could not retrieve media.");
 const mime=response.headers.get("content-type")?.split(";")[0]||"";
 if(!(item.type==="video"?["video/mp4","video/webm","video/quicktime"]:["image/jpeg","image/png","image/webp","image/gif","image/avif"]).includes(mime)){await response.body.cancel();throw Error("Unsupported media format.");}
 const length=Number(response.headers.get("content-length")||0);
 if(length>limit){await response.body.cancel();throw Error("Media exceeds the individual file limit.");}
 const reader=response.body.getReader(),chunks:BlobPart[]=[];let size=0;
 try{
  while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;
   if(size>limit){await reader.cancel();throw Error("Media exceeds the individual file limit.");}
   chunks.push(part.value as BlobPart);if(length>0)opts.onProgress(Math.min(25,Math.round(size/length*25)));
  }
 }finally{reader.releaseLock();}
 opts.signal.throwIfAborted();if(!size)throw Error("Empty media file.");
 return new Blob(chunks,{type:mime});
}
async function watermarkPhoto(blob:Blob,label:string,signal:AbortSignal):Promise<Blob>{
 const bitmap=await createImageBitmap(blob);
 try{
  signal.throwIfAborted();
  // Bound canvas memory on mobile, preserving aspect ratio.
  const scale=Math.min(1,4096/Math.max(bitmap.width,bitmap.height),Math.sqrt(16000000/(bitmap.width*bitmap.height)));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processing unavailable.");
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  let size=Math.max(6,Math.round(Math.min(canvas.width,canvas.height)*.045));
  ctx.font="600 "+size+"px Arial, sans-serif";
  const measured=ctx.measureText(label).width;
  if(measured>canvas.width*.76)size=Math.max(4,Math.floor(size*canvas.width*.76/measured));
  ctx.font="600 "+size+"px Arial, sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.lineJoin="round";
  ctx.lineWidth=Math.max(1,size*.08);ctx.strokeStyle="rgba(0,0,0,.65)";ctx.fillStyle="rgba(255,255,255,.80)";
  ctx.strokeText(label,canvas.width/2,canvas.height/2,canvas.width*.8);
  ctx.fillText(label,canvas.width/2,canvas.height/2,canvas.width*.8);
  const result=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Could not render image watermark.")),blob.type==="image/jpeg"?"image/jpeg":"image/png",.94));
  canvas.width=canvas.height=1;signal.throwIfAborted();return result;
 }finally{bitmap.close();}
}
export async function prepareCarouselDownload(item:CarouselItem,id:number,index:number,username:string,opts:Options):Promise<{blob:Blob;name:string}>{
 const creator=username.trim()||"creator";
 const source=await fetchMedia(item,opts);opts.onProgress(25);
 let blob:Blob;
 if(item.type==="video"){
  opts.onStage("Preparing video…");
  const {watermarkDownloadVideo}=await import("@/lib/client/uploadWatermark");
  const file=new File([source],carouselDownloadName(id,index,"video"),{type:source.type});
  const result=await watermarkDownloadVideo(file,creator,{signal:opts.signal,onProgress:r=>opts.onProgress(Math.min(99,25+Math.round(r*74))),onStage:()=>opts.onStage("Preparing video…")});
  blob=result.file;
 }else{
  opts.onStage("Preparing image…");
  blob=await watermarkPhoto(source,"goongram.com/"+creator,opts.signal);
 }
 opts.signal.throwIfAborted();
 if(!blob.size)throw Error("Watermarking returned an empty file.");
 opts.onProgress(100);
 return {blob,name:carouselDownloadName(id,index,item.type,blob.type)};
}
