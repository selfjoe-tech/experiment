import {createClient} from "@/lib/supabase/server";
import {PostLinks} from "./Discovery";
import type {PublicMedia} from "@/lib/seo/public";

export async function Topics({tags,skip=""}:{tags:string[];skip?:string}){
 const unique=[...new Set(tags)].filter(t=>typeof t==="string"&&t.length<=90).slice(0,40);
 if(!unique.length)return null;
 const {data}=await (await createClient()).from("public_seo_tags").select("slug,label").in("label",unique);
 const links=(data||[]).filter(t=>t.slug!==skip).slice(0,10);
 return links.length?<nav className="my-4 flex flex-wrap gap-2" aria-label="Related niches">{links.map(t=><a key={t.slug} className="rounded-full bg-white/10 px-3 py-2 text-sm" href={"/explore/niches/"+t.slug}>{t.label}</a>)}</nav>:null;
}
export async function Connections({video}:{video:PublicMedia}){
 const tags=(video.tags||[]).filter(t=>/^[\p{L}\p{N} _-]{1,80}$/u.test(t)).slice(0,5);
 const q=(await createClient()).from("public_seo_media").select("id,media_type,username,title,description,tags,duration_seconds,created_at")
 .eq("media_type","video").neq("id",video.id);
 const {data}=await (tags.length?q.overlaps("tags",tags):q.eq("username",video.owner?.username||"")).order("created_at",{ascending:false}).limit(6);
 return <section className="mx-auto max-w-5xl px-5 pb-24 text-sm text-blue-200 lg:pl-28">
 <div className="flex flex-wrap gap-4">{video.owner?.username&&<a href={"/"+encodeURIComponent(video.owner.username)}>More by @{video.owner.username}</a>}<a href="/trending">Trending videos</a></div>
 <Topics tags={video.tags||[]}/>
 {!!data?.length&&<><h2 className="mt-6 text-lg font-semibold text-white">Related videos</h2><PostLinks posts={data}/></>}
 </section>
}
