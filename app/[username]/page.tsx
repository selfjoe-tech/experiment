import {profileTopics} from "@/lib/profileTopics";
import {Interactive} from "@/app/components/seo/PublicMode";
import {BrowseLinks, PostLinks} from "@/app/components/seo/Discovery";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import ProfileMediaPage from "./ProfileMediaPage";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { absolute, encodeUsername, getPublicProfile, getPublicCreatorMedia, seoEligibleProfile, publicMediaUrl, publicHttps, safeJsonLd, BRAND, DEFAULT_IMAGE } from "@/lib/seo/public";

export const revalidate = 300;
type Props = { params: Promise<{username:string}> };
const RESERVED = new Set(["search","store","leaderboard","rewards","inventory","trending","sitemap.xml","robots.txt","favicon.ico","api","auth","admin","upload","verify","saved","liked","earn","download","creators","image","watch","reels","explore","monetization","preferences","settings","ads","carousel"]);
const valid = (s:string) => /^[a-zA-Z0-9._]{1,40}$/.test(s) && !RESERVED.has(s.toLowerCase());

async function movedProfile(username:string):Promise<string|null>{
 // Redirect history is private under RLS; perform this lookup only on the server.
 const db=getSupabaseAdmin();
 const {data}=await db.from("profile_username_redirects").select("profile_id").ilike("old_username",username.replace(/[\\%_]/g,"\\$&")).maybeSingle();
 if(!data?.profile_id)return null;
 const {data:current}=await db.from("profiles").select("username").eq("id",data.profile_id).maybeSingle();
 return current?.username || null;
}

export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {username}=await params;
 if(!valid(username))return {robots:{index:false,follow:false}};
 const profile=await getPublicProfile(username);
 if(!profile)return {title:"Profile unavailable",robots:{index:false,follow:false}};
 const posts=await getPublicCreatorMedia(profile.id,12);
 const eligible=seoEligibleProfile(profile,posts);
 const path=encodeUsername(profile.username);
 const title=`@${profile.username} — Creator profile`;
 const description=profile.bio?.trim()||`Explore public videos and images posted by @${profile.username} on ${BRAND}.`;
 const avatar=publicHttps(profile.avatar_url)||DEFAULT_IMAGE;
 return {
  title,description,alternates:{canonical:absolute(path)},
  robots:{index:eligible,follow:true,googleBot:{index:eligible,follow:true,"max-image-preview":"large","max-video-preview":-1}},
  openGraph:{type:"profile",url:absolute(path),title,description,images:[{url:avatar,alt:`@${profile.username}`}]},
  twitter:{card:"summary_large_image",title,description,images:[avatar]},
 };
}

export default async function ProfilePage({params}:Props){
 const {username}=await params;
 if(!valid(username))notFound();
 const profile=await getPublicProfile(username);
 if(!profile){
  const renamed=await movedProfile(username);
  if(renamed&&renamed.toLowerCase()!==username.toLowerCase())permanentRedirect(encodeUsername(renamed));
  notFound();
 }
 if(profile.username!==username)permanentRedirect(encodeUsername(profile.username));
 const page=absolute(encodeUsername(profile.username));
 const posts=await getPublicCreatorMedia(profile.id,12);
 const description=profile.bio?.trim();
 const image=publicHttps(profile.avatar_url);
 const schema={
  "@context":"https://schema.org","@type":"ProfilePage","@id":page+"#profile",
  url:page,name:`@${profile.username} on ${BRAND}`,
  ...(description?{description}:{}),
  dateCreated:profile.created_at,
  mainEntity:{"@type":"Person","@id":page+"#creator",name:profile.username,
    alternateName:"@"+profile.username,identifier:profile.id,url:page,
    ...(image?{image}:{})},
 };
 return <>
   <script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(schema)}}/>
   <Interactive fallback={<main className="mx-auto max-w-5xl p-6 text-white">
    <h1>@{profile.username}</h1>{description&&<p>{description}</p>}
    <PostLinks posts={posts}/><BrowseLinks/>
   </main>}>
   <Suspense fallback={<div className="mx-auto min-h-96 max-w-4xl animate-pulse rounded bg-white/[.02]"/>}>
    <ProfileMediaPage key={profile.id} profile={profile} topics={profileTopics(posts, publicMediaUrl)}/>
   </Suspense></Interactive>
 </>;
}
