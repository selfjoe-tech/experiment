import { newestUnseen } from "@/lib/feedCandidates";
import { cookies } from "next/headers";
import { selectPosts } from "@/lib/feedRanking";
import { HOME_ROTATION_COOKIE, parseHomeRotation } from "@/lib/homeRotation";
import {createClient} from "@/lib/supabase/server";
import WatchThumbnail from "@/app/components/feed/WatchThumbnail";
import {videoPath} from "@/lib/videoPath";
import {caption} from "@/lib/seo/metadata";
import {publicHttps, publicMediaUrl, type PublicMedia} from "@/lib/seo/public";

export async function Topics({tags,skip=""}:{tags:string[];skip?:string}){
 const unique=[...new Set(tags)].filter(t=>typeof t==="string"&&t.length<=90).slice(0,40);
 if(!unique.length)return null;
 const {data}=await (await createClient()).from("public_seo_tags").select("slug,label").in("label",unique);
 const links=(data||[]).filter(t=>t.slug!==skip).slice(0,10);
 return links.length?<nav className="my-4 flex flex-wrap gap-2" aria-label="Related niches">{links.map(t=><a key={t.slug} className="rounded-full bg-white/10 px-3 py-2 text-sm" href={"/explore/niches/"+t.slug}>{t.label}</a>)}</nav>:null;
}
export async function getRelatedVideos(video:PublicMedia) {
 const tags=(video.tags||[]).filter(t=>/^[\p{L}\p{N} _-]{1,80}$/u.test(t)).slice(0,5);
 const db=await createClient();
 const recentIds = parseHomeRotation((await cookies()).get(HOME_ROTATION_COOKIE)?.value);
 const {data}=await newestUnseen(recentIds,6,48,(skip,size)=>{
   const q=db.from("public_seo_media").select("id,public_video_id,thumbnail_path,username,title,description,tags,duration_seconds,view_count,created_at")
     .eq("media_type","video").neq("id",video.id);
   if(skip.length)q.not("id","in","("+skip.join(",")+")");
   return (tags.length?q.overlaps("tags",tags):q.eq("username",video.owner?.username||""))
     .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(size);
 });
 const candidates = (data ?? []).map(post=>({...post,owner_id:post.username}));
 return selectPosts(candidates,6,{recentIds},Math.random,Date.now(),post=>({
   relevance: Math.min(2,tags.filter(tag=>post.tags?.includes(tag)).length * 0.5)
 }));
}

export async function Connections({video,data}:{video:PublicMedia;data:Awaited<ReturnType<typeof getRelatedVideos>>}){
 return <section className="mx-auto w-full max-w-[1100px] overflow-x-hidden px-4 pb-24 text-sm text-blue-200 lg:pl-[92px]">
 <div className="flex flex-wrap gap-4">{video.owner?.username&&<a href={"/"+encodeURIComponent(video.owner.username)}>More by @{video.owner.username}</a>}<a href="/trending">Trending videos</a></div>
 <Topics tags={video.tags||[]}/>
 {!!data?.length && <div className="mt-6 border-t border-white/10 pt-6 text-white">
  <h2 className="mb-5 text-lg font-semibold">Related videos</h2>
  <ul className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
   {data.map(post => {
    const title = caption(post.title) || caption(post.description) ||
      post.tags?.slice(0,3).join(" · ") || (post.username ? "Video by @"+post.username : "Watch video");
    return <li key={post.id} className="min-w-0">
     <a href={videoPath(post.id,post)} className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-blue-400">
      <WatchThumbnail poster={publicHttps(publicMediaUrl(post.thumbnail_path))} seconds={post.duration_seconds}/>
      <span className="mt-2 line-clamp-2 break-words font-medium leading-5 group-hover:underline">{title}</span>
      <span className="mt-1 flex items-center gap-2 text-xs text-white/60">
       {post.username && <span className="truncate">@{post.username}</span>}
       {post.view_count != null && <span className="shrink-0">{Number(post.view_count).toLocaleString("en")} views</span>}
      </span>
     </a>
    </li>;
   })}
  </ul>
 </div>}
 </section>
}
