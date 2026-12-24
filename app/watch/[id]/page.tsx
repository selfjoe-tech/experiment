import {Connections} from "@/app/components/seo/Connections";
import {Interactive} from "@/app/components/seo/PublicMode";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import WatchClient from "./watch-client";
import WatchRecommendationWidget from "@/app/components/ads/WatchRecommendationWidget";
import { getPublicMedia, publicMediaUrl, publicHttps, mediaCopy, absolute, isoDuration, safeJsonLd, BRAND, DEFAULT_IMAGE } from "@/lib/seo/public";

type Props={params:Promise<{id:string}>;searchParams:Promise<{s?:string|string[]}>};
const parsed=(id:string)=>/^[1-9][0-9]*$/.test(id)&&Number.isSafeInteger(Number(id))?Number(id):null;
export const revalidate=300;

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const id=parsed((await params).id);
 const media=id?await getPublicMedia(id,"video"):null;
 if(!media)return {title:"Video unavailable",robots:{index:false,follow:false}};
 const canonical=absolute(`/watch/${media.id}`);
 const {title:name,description}=mediaCopy(media);
 const thumbnail=publicHttps(publicMediaUrl(media.thumbnail_path));
 const src=publicHttps(publicMediaUrl(media.storage_path));
 return {
  title:name,description,
  alternates:{canonical,types:{"application/json+oembed":absolute(`/api/oembed?format=json&url=${encodeURIComponent(canonical)}`)}},
  robots:{index:true,follow:true,googleBot:{index:true,follow:true,"max-image-preview":"large","max-video-preview":-1}},
  openGraph:{type:"video.other",url:canonical,title:name,description,images:[thumbnail||DEFAULT_IMAGE],
   ...(src?{videos:[{url:src}]}:{})},
  twitter:{card:"summary_large_image",title:name,description,images:[thumbnail||DEFAULT_IMAGE]},
 };
}

export default async function WatchPage({params,searchParams}:Props){
 const id=parsed((await params).id);
 if(!id)notFound();
 const video=await getPublicMedia(id,"video");
 if(!video)notFound();
 const canonical=absolute(`/watch/${id}`);
 const url=publicHttps(publicMediaUrl(video.storage_path));
 const thumb=publicHttps(publicMediaUrl(video.thumbnail_path));
 const duration=isoDuration(video.duration_seconds);
 const {title:name,description}=mediaCopy(video);
 const creator=video.owner?.username;
 const structured=thumb&&url?{
  "@context":"https://schema.org","@type":"VideoObject",
  "@id":canonical+"#video",url:canonical,name,description,thumbnailUrl:[thumb],
  uploadDate:video.created_at,isFamilyFriendly:false,
  ...(duration?{duration}:{}),
  contentUrl:url,embedUrl:absolute(`/embed/${id}`),
  ...(creator?{creator:{"@type":"Person",name:creator,url:absolute(`/${encodeURIComponent(creator)}`)}}:{}),
  ...(Number.isFinite(Number(video.view_count))?{interactionStatistic:{
   "@type":"InteractionCounter",interactionType:{"@type":"WatchAction"},
   userInteractionCount:Number(video.view_count),
  }}:{}),
 }:null;
 const query=await searchParams;
 const raw=Array.isArray(query.s)?query.s[0]:query.s;
 const seconds=raw&&/^[0-9]+(?:[.][0-9]+)?$/.test(raw)?Number(raw):0;
 const startAtSeconds=Number.isFinite(seconds)&&seconds>=0&&seconds<=86400?seconds:0;
 return <div className="min-h-screen bg-[#0b0d10] text-white">
  {structured&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(structured)}}/>}
  <Interactive fallback={<main className="mx-auto max-w-5xl p-4">
   <video className="h-[76dvh] w-full bg-black object-contain" controls playsInline preload="none"
     src={url} poster={thumb} aria-label={name}/>
   <h1 className="mt-4 text-xl font-semibold">{name}</h1>
   <p>{description}</p>
   {creator&&<a href={`/${encodeURIComponent(creator)}`}>@{creator}</a>}
   <a className="ml-4" href="/videos">All videos</a>
  </main>}>
   <WatchClient mediaId={id} startAtSeconds={startAtSeconds} name={name} poster={thumb}/>
   <div className="mx-auto max-w-[1100px] px-4 pb-24 pt-2 lg:pl-[92px] lg:pb-12">
    <WatchRecommendationWidget key={id} />
   </div>
  </Interactive>
  <Connections video={video}/>
 </div>;
}
