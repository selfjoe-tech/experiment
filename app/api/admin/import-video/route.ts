import {requireAdmin} from "@/lib/server/requireAdmin";
import {parseExternalVideoUrl,parseVideoQuality} from "@/lib/external-download";
import {issueVideoTicket,readVideoTicket} from "@/lib/external-download/ticket";
import {EXTRACTOR_USER_AGENT,isSafeProxySource,resolveExternalVideo,selectSource} from "@/lib/external-download/resolve";

export const maxDuration=120;
const chunkSize=3*1024*1024;
const fail=(error:string,status:number)=>Response.json({error},{status});

export async function POST(request:Request){
  try{await requireAdmin();}catch{return fail("Sign in to admin again.",401);}
  const data=await request.json().catch(()=>null);
  const parsed=parseExternalVideoUrl(data?.url);
  const quality=parseVideoQuality(data?.quality);
  const offset=data?.offset;
  if(parsed?.platform!=="x"||!quality||typeof data.itemId!=="string"||!data.itemId||
    !Number.isSafeInteger(offset)||offset<0||offset>Number.MAX_SAFE_INTEGER-chunkSize)
    return fail("Invalid X video selection.",400);
  try{
    const cached=readVideoTicket(data.ticket,parsed.url);
    const video=cached && cached.itemId===data.itemId ? cached : await resolveExternalVideo(parsed.url,data.itemId);
    if(video.kind==="image"||video.platform!=="x")return fail("Choose an X video.",422);
    const source=selectSource(video,quality);
    if(!isSafeProxySource(source.url,"x"))return fail("Invalid video source.",422);
    const end=offset+chunkSize-1;
    const upstream=await fetch(source.url,{
      headers:{Range:`bytes=${offset}-${end}`,"Accept-Encoding":"identity","User-Agent":EXTRACTOR_USER_AGENT,Referer:"https://x.com/"},
      redirect:"error",cache:"no-store",signal:AbortSignal.any([request.signal,AbortSignal.timeout(45000)])
    });
    const range=upstream.headers.get("content-range")?.match(/^bytes (\d+)-(\d+)\/(\d+)$/i);
    const total=Number(range?.[3]??upstream.headers.get("content-length"));
    const last=Math.min(end,total-1);
    const valid=upstream.status===206 && range && Number(range[1])===offset && Number(range[2])===last;
    const whole=upstream.status===200 && !range && offset===0 && total<=chunkSize;
    if((!valid&&!whole)||!Number.isSafeInteger(total)||total<=offset||!upstream.body){
      await upstream.body?.cancel();
      return fail("X did not return the requested video segment.",502);
    }
    const bytes=new Uint8Array(last-offset+1);
    let received=0;
    const reader=upstream.body.getReader();
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(received+value.length>bytes.length){await reader.cancel();return fail("Invalid video segment.",502);}
      bytes.set(value,received);
      received+=value.length;
    }
    if(received!==bytes.length)return fail("Incomplete video segment.",502);
    const headers=new Headers({"Content-Type":"application/octet-stream","Cache-Control":"private, no-store",
      "X-Video-Size":String(total),"X-Video-Offset":String(offset),"X-Content-Type-Options":"nosniff"});
    const etag=upstream.headers.get("etag");
    if(etag)headers.set("X-Video-Tag",etag);
    if(cached!==video){
      const ticket=issueVideoTicket(parsed.url,{...video,title:"",thumbnail:null,uploader:null,qualities:[],qualityOptions:[],sources:[source]});
      if(ticket&&ticket.length<6000)headers.set("X-Video-Ticket",ticket);
    }
    return new Response(bytes,{headers});
  }catch{return fail("X video unavailable. Check the link again.",502);}
}
