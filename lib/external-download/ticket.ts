import "server-only";
import { createCipheriv,createDecipheriv,createHash,randomBytes } from "node:crypto";
import type { ResolvedExternalVideo } from "./resolve";
import { isSafeProxySource } from "./resolve";
import { parseExternalVideoUrl,parseVideoQuality } from "@/lib/external-download";
const TTL=120;
function key(){const secret=process.env.VIDEO_DOWNLOADER_SECRET||process.env.SUPABASE_SECRET_KEY;return secret?createHash("sha256").update("goongram-public-video-ticket-v1:"+secret).digest():null;}
export function issueVideoTicket(url:string,video:ResolvedExternalVideo):string|null{
 const k=key(),parsed=parseExternalVideoUrl(url);if(!k||!parsed)return null;
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",k,iv);
 const payload=JSON.stringify({url:parsed.url,expires:Math.floor(Date.now()/1000)+TTL,video});
 const bytes=Buffer.concat([cipher.update(payload,"utf8"),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString("base64url");
}
export function readVideoTicket(ticket:unknown,url:string):ResolvedExternalVideo|null{
 const k=key(),parsed=parseExternalVideoUrl(url);
 if(!k||!parsed||typeof ticket!=="string"||ticket.length>180000)return null;
 try{
  const raw=Buffer.from(ticket,"base64url");if(raw.length<29)return null;
  const decipher=createDecipheriv("aes-256-gcm",k,raw.subarray(0,12));decipher.setAuthTag(raw.subarray(12,28));
  const payload=JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]).toString("utf8"));
  const now=Math.floor(Date.now()/1000),v=payload.video as ResolvedExternalVideo;
  if(payload.url!==parsed.url||!Number.isSafeInteger(payload.expires)||payload.expires<=now||payload.expires>now+TTL||v?.platform!==parsed.platform||!Array.isArray(v.sources)||!v.sources.length||v.sources.length>24)return null;
  if(v.sources.some(s=>!s||parseVideoQuality(s.quality)===null||typeof s.url!=="string"||!isSafeProxySource(s.url,parsed.platform)))return null;
  return v;
 }catch{return null;}
}
