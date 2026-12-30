import {videoPath} from "@/lib/videoPath";
import {createClient} from "@/lib/supabase/server";
import {mediaCopy} from "@/lib/seo/metadata";

export function BrowseLinks(){
 return <nav aria-label="Browse Goongram" className="flex flex-wrap gap-4 py-4 text-sm text-blue-300">
  <a href="/trending">Trending</a><a href="/videos">Videos</a><a href="/images">Photos</a><a href="/creators">Creators</a>
  <a href="/search">Search</a><a href="/explore/niches">Niches</a><a href="/reels">Reels</a><a href="/about">About</a>
 </nav>;
}

type Post=Parameters<typeof mediaCopy>[0];
export function PostLinks({posts}:{posts:Post[]}){
 return <ul className="grid gap-3 py-4 sm:grid-cols-2">
  {posts.map(post=><li key={post.id}><a className="hover:underline" href={post.media_type==="image"?"/image/"+post.id:videoPath(post.id,post)}>{mediaCopy(post).title}</a></li>)}
 </ul>;
}

export default async function Discovery({tab="videos",heading}:{tab?:string;heading:string}){
 const db=await createClient();
 const topics=tab==="niches", profiles=tab==="creators";
 let entries;
 if(topics){
   const {data}=await db.from("public_seo_tags").select("label,slug").order("label").limit(150);
   entries=<ul>{data?.map(t=><li key={t.slug}><a href={"/explore/niches/"+encodeURIComponent(t.slug)}>{t.label}</a></li>)}</ul>;
 }else if(profiles){
   const {data}=await db.from("public_seo_profiles").select("username").order("created_at",{ascending:false}).limit(36);
   entries=<ul>{data?.map(p=><li key={p.username}><a href={"/"+encodeURIComponent(p.username)}>@{p.username}</a></li>)}</ul>;
 }else{
   const {data}=await db.from("public_seo_media").select("id,username,media_type,title,description,tags,duration_seconds,created_at")
    .eq("media_type",tab==="images"?"image":"video").order("created_at",{ascending:false}).limit(16);
   entries=<PostLinks posts={data??[]}/>;
 }
 return <main className="mx-auto max-w-5xl p-6 text-white">
  <h1 className="text-2xl font-semibold">{heading}</h1>
  <BrowseLinks/>
  {entries}
 </main>;
}
