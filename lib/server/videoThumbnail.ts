import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import ffmpeg from "ffmpeg-static";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { presignR2, putR2Object, deleteR2Object, r2KeyFromPublicUrl, r2PublicUrl } from "@/lib/server/r2";

const run = promisify(execFile);
const SAMPLE_BYTES = 32 * 1024 * 1024;
const TAIL_BYTES = 8 * 1024 * 1024;
const MAX_JPEG = 512 * 1024;
type Row = { id:number; owner_id:string; storage_path:string; thumbnail_path:string|null; duration_seconds:number|null };
export function thumbnailKey(row:Pick<Row,"id"|"owner_id"|"storage_path">) {
  return "thumbnails/" + row.owner_id + "/" + row.id + "-" +
    createHash("sha256").update(row.storage_path).digest("hex").slice(0,16) + ".jpg";
}
function ownedVideoKey(row:Row) {
  const key = r2KeyFromPublicUrl(row.storage_path);
  if (!key || !key.startsWith("videos/" + row.owner_id + "/") || !/\.(mp4|webm|mov)$/i.test(key)) throw new Error("Unsupported storage source");
  return key;
}
// Keep the beginning and trailing MP4 index at their original offsets.
// FFmpeg reads a local sparse file, never a user URL or a multi-GB download.
async function sampleVideo(key: string, input: string) {
  const url = presignR2({key, method: "GET"});
  const signal = AbortSignal.timeout(18000);
  async function readRange(start: number, end: number, expected?: number, etag?: string | null) {
    const headers = new Headers({Range: "bytes=" + start + "-" + end});
    if (etag) headers.set("If-Match", etag);
    const response = await fetch(url, {headers, signal, redirect: "error", cache: "no-store"});
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("content-range") ?? "");
    const total = Number(range?.[3]);
    const last = Math.min(end, total - 1);
    if (response.status !== 206 || !response.body || !range || !Number.isSafeInteger(total) ||
        total < 1 || Number(range[1]) !== start || Number(range[2]) !== last ||
        (expected !== undefined && total !== expected)) {
      await response.body?.cancel();
      throw new Error("Invalid video range");
    }
    let remaining = last - start + 1;
    const limiter = new Transform({transform(chunk, _encoding, callback) {
      remaining -= chunk.length;
      if (remaining < 0) callback(new Error("Invalid sample size"));
      else callback(null, chunk);
    }});
    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
      limiter, createWriteStream(input, {flags: start ? "r+" : "w", start}));
    if (remaining !== 0) throw new Error("Incomplete video sample");
    return {total, etag: response.headers.get("etag")};
  }
  const {total, etag} = await readRange(0, SAMPLE_BYTES - 1);
  if (total > SAMPLE_BYTES) {
    await readRange(Math.max(SAMPLE_BYTES, total - TAIL_BYTES), total - 1, total, etag);
  }
}

export async function createVideoThumbnail(id:number, ownerId?:string):Promise<"created"|"skipped"> {
  const db=getSupabaseAdmin();
  let query=db.from("public_seo_media").select("id,owner_id,storage_path,thumbnail_path,duration_seconds").eq("id",id).eq("media_type","video");
  if(ownerId)query=query.eq("owner_id",ownerId);
  const {data,error}=await query.maybeSingle();
  if(error)throw new Error("Media lookup failed");
  if(!data||data.thumbnail_path?.trim())return "skipped";
  const row=data as Row;
  const source=ownedVideoKey(row);
  const outputKey=thumbnailKey(row);
  const binary=ffmpeg;
  if(!binary)throw new Error("FFmpeg unavailable");
  const dir=await mkdtemp(join(tmpdir(),"goongram-thumb-"));
  try {
    const input=join(dir,"input"), output=join(dir,"frame.jpg");
    await sampleVideo(source, input);
    const at=Math.min(1,Math.max(0,Number(row.duration_seconds||1)-0.05));
    const extract=async(seconds:number,timeout:number)=>{
      await run(binary,["-hide_banner","-loglevel","error","-nostdin","-y","-threads","1","-protocol_whitelist","file,pipe",
        "-ss",String(seconds),"-i",input,"-map","0:v:0","-an","-sn","-dn","-frames:v","1",
        "-vf","scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1","-q:v","5","-threads","1",output],{timeout,maxBuffer:65536});
      const size=(await stat(output)).size;if(size<4||size>MAX_JPEG)throw new Error("Invalid thumbnail size");
    };
    try{await extract(at,8000);}catch{await extract(0,4000);}
    const jpeg=await readFile(output);
    if(jpeg[0]!==255||jpeg[1]!==216)throw new Error("Invalid JPEG");
    // Recheck eligibility/source before publishing; never overwrite an existing poster.
    const current=await db.from("public_seo_media").select("id").eq("id",id).eq("owner_id",row.owner_id).eq("storage_path",row.storage_path).or("thumbnail_path.is.null,thumbnail_path.eq.").maybeSingle();
    if(current.error)throw new Error("Media verification failed");
    if(!current.data)return "skipped";
    await putR2Object(outputKey,jpeg,"image/jpeg");
    const publicUrl=r2PublicUrl(outputKey);
    const saved=await db.from("media").update({thumbnail_path:publicUrl}).eq("id",id).eq("owner_id",row.owner_id).eq("storage_path",row.storage_path).or("thumbnail_path.is.null,thumbnail_path.eq.").select("id").maybeSingle();
    if(saved.error)throw new Error("Thumbnail record update failed");
    if(!saved.data){
      // Do not delete a file another invocation has already linked.
      const check=await db.from("media").select("thumbnail_path").eq("id",id).maybeSingle();
      if(!check.error&&check.data?.thumbnail_path!==publicUrl)await deleteR2Object(outputKey).catch(()=>{});
      return "skipped";
    }
    return "created";
  }finally{await rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
