"use client";
import {useEffect,useState} from "react";
import {fetchHomePostById,type HomePost} from "@/lib/actions/homeFeed";
import {getUserIdFromCookies} from "@/lib/actions/auth";
import PostCard from "@/app/components/feed/PostCard";
import DesktopShell from "@/app/components/feed/layout/DesktopShell";
import MobileChrome from "@/app/components/feed/layout/MobileChrome";
import StaticPageAdPair from "@/app/components/ads/StaticPageAdPair";
export default function CarouselPostClient({id}:{id:number}){
 const [post,setPost]=useState<HomePost|null>(null),[viewer,setViewer]=useState<string|null>(null),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;setLoading(true);Promise.all([fetchHomePostById(id),getUserIdFromCookies()]).then(([p,v])=>{if(active){setPost(p?.type==="carousel"?p:null);setViewer(v);}}).catch(()=>{}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[id]);
 return <div className="min-h-screen text-white"><DesktopShell/><MobileChrome/><main className="mx-auto max-w-[1100px] px-3 pb-24 pt-20 lg:pl-24 lg:pt-6"><div className="mx-auto max-w-[640px]"><a href="/" className="text-sm text-white/60">Back to Home</a>{loading?<p className="py-12 text-center">Loading post…</p>:post?<PostCard post={post} viewerId={viewer}/>:<p className="py-12 text-center">Post unavailable.</p>}<div className="mt-8"><StaticPageAdPair/></div></div></main></div>;
}
