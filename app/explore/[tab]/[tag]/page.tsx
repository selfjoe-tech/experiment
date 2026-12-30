import SearchForm from "@/app/components/search/SearchForm";
import {videoPath} from "@/lib/videoPath";
import {Topics} from "@/app/components/seo/Connections";
import {PostLinks} from "@/app/components/seo/Discovery";
import {Interactive} from "@/app/components/seo/PublicMode";
import {cache} from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ExploreNicheTagClient from "./ExploreNicheTagClient";
import { createClient } from "@/lib/supabase/server";
import { absolute, mediaCopy, publicMediaUrl, publicHttps, safeJsonLd } from "@/lib/seo/public";

type Props={params:Promise<{tab:string;tag:string}>};
type TagPost={username:string|null;tags:string[]|null;view_count:number|null;created_at:string;id:number;media_type:string;title:string|null;description:string|null;storage_path:string|null;thumbnail_path:string|null};
const eligibleTabs=["niches","gifs","videos","images"];
const getTopic=cache(async function getTopic(tab:string,slug:string){
 if(!eligibleTabs.includes(tab)||!slug||slug.length>100||!/^[\w-]+$/.test(slug))return null;
 const db=await createClient();
 const {data:tag,error}=await db.from("public_seo_tags").select("slug,label").eq("slug",slug).maybeSingle();
 if(error)throw Error("Topic lookup temporarily unavailable");
 if(!tag)return null;
 let q=db.from("public_seo_media").select("id,media_type,title,description,storage_path,thumbnail_path,username,tags,duration_seconds,view_count,created_at")
  .overlaps("tags",[tag.slug,tag.label].filter(Boolean)).order("created_at",{ascending:false}).limit(16);
 if(tab==="gifs"||tab==="videos")q=q.eq("media_type","video");
 else if(tab==="images")q=q.eq("media_type","image");
 else q=q.in("media_type",["video","image"]);
 const {data,error:postError}=await q;
 if(postError)throw Error("Topic posts temporarily unavailable");
 return {tag,posts:(data??[]) as TagPost[]};
});
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {tab,tag}=await params;
 const topic=await getTopic(tab,tag);
 if(!topic)return {title:"Topic unavailable",robots:{index:false,follow:false}};
 const canonical=absolute(`/explore/${tab}/${tag}`);
 const title=`${topic.tag.label} ${tab==="images"?"images":"videos"}`;
 const description=`Explore ${topic.tag.label} posts on Goongram. Discover recent uploads, popular videos and creators in this niche.`;
 // Index only real, populated topics; do not turn arbitrary searches into doorway pages.
 const index=topic.posts.length>=1;
 return {title,description,alternates:{canonical},robots:{index,follow:true},
  openGraph:{type:"website",url:canonical,title,description},twitter:{card:"summary",title,description}};
}
export default async function ExploreNicheTagPage({params}:Props){
 const {tab,tag}=await params;
 const topic=await getTopic(tab,tag);
 if(!topic)notFound();
 const canonical=absolute(`/explore/${tab}/${tag}`);
 const schema=topic.posts.length>=1?{
  "@context":"https://schema.org","@type":"CollectionPage",name:topic.tag.label,
  url:canonical,mainEntity:{"@type":"ItemList",itemListElement:topic.posts.map((p,i)=>({
   "@type":"ListItem",position:i+1,url:absolute(p.media_type==="video"?videoPath(p.id,p):`/image/${p.id}`),
  }))},
 }:null;
 return <>
  {schema&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(schema)}}/>}
  <Interactive><ExploreNicheTagClient/></Interactive>
  {topic.posts.length>0&&<section className="mx-auto max-w-[1000px] px-4 pb-28 pt-8 text-white lg:pl-[100px]">
   <h1 className="mb-4 text-lg font-semibold">{topic.tag.label} posts</h1>
   <SearchForm value={topic.tag.label}/>
   <Topics tags={topic.posts.flatMap(p=>p.tags||[])} skip={tag}/>
   <h2 className="mt-5 font-semibold">Latest uploads</h2>
   <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
    {topic.posts.map(p=>{
     const href=p.media_type==="video"?videoPath(p.id,p):`/image/${p.id}`;
     const img=publicHttps(publicMediaUrl(p.media_type==="video"?p.thumbnail_path:p.storage_path));
     return <a key={p.id} href={href} className="min-w-0 rounded-lg border border-white/10 p-2 text-sm transition hover:border-white/30">
      {img?<img src={img} alt={mediaCopy(p).title}
       loading="lazy" className="mb-2 aspect-square w-full rounded object-cover"/>:
       <div className="mb-2 flex aspect-square items-center justify-center rounded bg-white/[.06] text-xs">Video</div>}
      <span className="block truncate text-white/75">{mediaCopy(p).title}</span>
     </a>;
    })}
   </div>
   <h2 className="mt-6 font-semibold">Popular recent posts</h2>
   <PostLinks posts={[...topic.posts].sort((a,b)=>Number(b.view_count)-Number(a.view_count)).slice(0,4)}/>
   <h2 className="font-semibold">Creators in this niche</h2>
   <div className="mt-3 flex flex-wrap gap-3 text-blue-300">{[...new Set([...topic.posts].sort((a,b)=>Number(b.view_count)-Number(a.view_count)).map(p=>p.username))].slice(0,8).map(u=>u&&<a key={u} href={"/"+encodeURIComponent(u)}>@{u}</a>)}</div>
  </section>}
 </>;
}
