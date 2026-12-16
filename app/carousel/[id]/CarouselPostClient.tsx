"use client";
import {useEffect,useState} from "react";
import {ArrowLeft,Images,RefreshCw} from "lucide-react";
import {fetchHomePostById,type HomePost} from "@/lib/actions/homeFeed";
import {getUserIdFromCookies} from "@/lib/actions/auth";
import PostCard from "@/app/components/feed/PostCard";
import DesktopShell from "@/app/components/feed/layout/DesktopShell";
import MobileChrome from "@/app/components/feed/layout/MobileChrome";
import StaticPageAdPair from "@/app/components/ads/StaticPageAdPair";

export default function CarouselPostClient({id,initialIndex=0,initialSeconds=0}:{id:number;initialIndex?:number;initialSeconds?:number}){
 const [post,setPost]=useState<HomePost|null>(null),[viewer,setViewer]=useState<string|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let active=true;setLoading(true);setError(false);setPost(null);
  Promise.all([fetchHomePostById(id),getUserIdFromCookies().catch(()=>null)])
   .then(([p,v])=>{if(active){setPost(p?.type==="carousel"?p:null);setViewer(v);}})
   .catch(()=>{if(active)setError(true);})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[id,attempt]);
 return <div className="carousel-page dark min-h-dvh overflow-x-clip bg-[#0b0d10] text-white [color-scheme:dark]">
  <DesktopShell/><MobileChrome/>
  <main className="min-h-dvh pb-[calc(85px+env(safe-area-inset-bottom,0px))] pt-[58px] lg:pb-12 lg:pl-[76px] lg:pt-0">
   <div className="mx-auto w-full max-w-[1320px] sm:px-5 lg:px-7 lg:pt-7">
    <header className="relative flex h-14 items-center justify-between border-b border-white/10 px-3 sm:px-0 lg:mb-5 lg:border-0">
     <a href="/" aria-label="Back to Home" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-white/80 hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-white"><ArrowLeft size={21}/><span className="hidden sm:inline">Home</span></a>
     <h1 className="absolute left-1/2 -translate-x-1/2 text-[15px] font-semibold tracking-tight lg:text-lg">Post</h1>
     <span className="inline-flex items-center gap-1.5 px-2 text-xs text-white/55"><Images size={16}/>{post?.carouselItems?.length??""}</span>
    </header>
    {loading?<div role="status" aria-label="Loading post" className="mx-auto grid w-full max-w-[1050px] animate-pulse overflow-hidden border-white/10 sm:rounded-xl sm:border lg:grid-cols-[1.55fr_1fr]">
      <div className="aspect-[4/5] max-h-[72dvh] bg-white/[.045]"/>
      <div className="space-y-5 bg-[#111317] p-5"><div className="flex items-center gap-3"><div className="h-11 w-11 rounded-full bg-white/10"/><div className="h-3 w-28 rounded bg-white/10"/></div><div className="h-3 w-3/4 rounded bg-white/10"/><div className="h-3 w-1/2 rounded bg-white/10"/></div>
     </div>:post?<PostCard key={`${post.id}:${initialIndex}:${initialSeconds}`} post={post} viewerId={viewer} prioritizeImage presentation="carousel-detail" initialCarouselIndex={initialIndex} initialCarouselSeconds={initialSeconds}/>:
     <section className="mx-auto max-w-lg px-6 py-24 text-center">
      <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full border border-white/15 bg-white/5"><Images size={28} strokeWidth={1.5}/></div>
      <h2 className="text-lg font-semibold">{error?"Could not load post":"Post unavailable"}</h2>
      <p className="mt-2 text-sm leading-6 text-white/65">{error?"Check your connection and try again.":"This post may have been removed or is no longer available."}</p>
      {error?<button type="button" onClick={()=>setAttempt(n=>n+1)} className="mt-6 inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm"><RefreshCw size={16}/> Try again</button>:<a href="/" className="mt-6 inline-block rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-black">Back to Home</a>}
     </section>}
    <div className="mx-auto mt-8 w-full max-w-[1050px] border-t border-white/10 px-3 pt-4 sm:px-0"><StaticPageAdPair/></div>
   </div>
  </main>
 </div>;
}
