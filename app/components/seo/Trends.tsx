import {videoPath} from "@/lib/videoPath";
import {cache} from "react";
import {createClient} from "@/lib/supabase/server";
import {mediaCopy,publicMediaUrl} from "@/lib/seo/public";
const ranges={daily:1,weekly:7,monthly:30};
type Range=keyof typeof ranges;
export const latest=cache(async(range:Range)=>{
 const {data,error}=await (await createClient()).from("public_seo_media")
  .select("id,username,title,description,tags,duration_seconds,thumbnail_path,created_at,view_count")
  .eq("media_type","video").gte("created_at",new Date(Date.now()-ranges[range]*86400000).toISOString())
  .order("view_count",{ascending:false,nullsFirst:false}).order("created_at",{ascending:false}).limit(36);
 if(error)throw new Error("Trending videos unavailable");
 return data||[];
});
export default async function Trends({range}:{range:Range}){
 const rows=await latest(range);
 return <main className="mx-auto min-h-dvh w-full max-w-5xl overflow-x-hidden px-4 py-8 text-white">
 <a href="/" className="text-sm text-blue-300">Back to Goongram</a>
 <h1 className="mb-2 mt-8 text-3xl font-bold">Trending videos</h1>
 <p className="text-white/65">Most viewed among videos published in the last {ranges[range]===1?"24 hours":ranges[range]+" days"}.</p>
 <nav className="my-6 flex gap-2">{Object.keys(ranges).map(key=><a key={key} className={"rounded-full px-4 py-2 text-sm capitalize "+(range===key?"bg-[#4266d8]":"bg-white/10")} href={key==="daily"?"/trending":"/trending/"+key}>{key}</a>)}</nav>
 {!rows.length&&<p>No new videos in this period. <a className="underline" href="/videos">See all videos</a></p>}
 <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">{rows.map((r,i)=>{
 const img=publicMediaUrl(r.thumbnail_path);
 return <article key={r.id}><a href={videoPath(r.id,r)}>{img&&<img src={img} alt="" loading="lazy" className="mb-2 aspect-video w-full rounded-xl object-cover"/>}
 <span className="line-clamp-2 text-sm font-semibold">{i+1}. {mediaCopy(r).title}</span></a>
 {r.username&&<a className="text-xs text-blue-200" href={"/"+encodeURIComponent(r.username)}>@{r.username}</a>}</article>
 })}</div></main>
}
