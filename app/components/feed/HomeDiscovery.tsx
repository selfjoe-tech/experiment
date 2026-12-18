"use client";

import { useEffect, useState } from "react";
import { DISCORD_INVITE, DiscordIcon, XIcon } from "@/app/components/ui/ContactUs";
import { BadgeCheck, Mail } from "lucide-react";
import { useActivity } from "@/app/components/activity/ActivityProvider";
import { fetchSuggestedCreators, type HomePost, type SuggestedCreator } from "@/lib/actions/homeFeed";
import PolicyLinks from "@/app/components/PolicyLinks";

export default function HomeDiscovery({ posts, viewerId, viewerLoaded }: {
  posts: HomePost[];
  viewerId: string | null;
  viewerLoaded: boolean;
}) {
  const { suggestions, suggestionsReady, follow, followed, busy, followError } = useActivity();
  const [expanded, setExpanded] = useState(false);
  const [creators,setCreators] = useState<SuggestedCreator[]>([]);
  useEffect(()=>{
    if(!viewerLoaded)return;
    const desktop=window.matchMedia("(min-width: 1024px)");
    let active=true,started=false;
    function request(){
      if(!desktop.matches||started)return;
      started=true;
      void fetchSuggestedCreators(true).then(list=>{if(active)setCreators(list);}).catch(()=>{});
    }
    request();
    desktop.addEventListener("change",request);
    return ()=>{active=false;desktop.removeEventListener("change",request);};
  },[viewerLoaded,viewerId]);
  const people = [...suggestions];
  for(const person of creators){
    if(person.id===viewerId||people.some(p=>p.id===person.id))continue;
    people.push({...person,avatar_url:person.avatar});
  }
  if (viewerLoaded && !viewerId) {
    for (const post of posts) {
      if (people.length >= 12) break;
      if (!post.ownerId || !post.username || people.some(p => p.id === post.ownerId)) continue;
      people.push({ id: post.ownerId, username: post.username, avatar_url: post.avatar, verified: post.verified });
    }
  }
  // Stable sort preserves personalized ordering within each group.
  people.sort((a,b)=>Number(!!b.verified)-Number(!!a.verified));
  const ready = viewerLoaded && (!viewerId || suggestionsReady);
  return <div className="hidden lg:block">
    <section aria-labelledby="who-to-follow" className="rounded-2xl border border-white/10 bg-[#101115]">
      <h2 id="who-to-follow" className="px-4 pb-2 pt-4 text-lg font-bold tracking-tight">Who to follow</h2>
      {!ready ? <div className="px-4 py-5 text-sm text-white/60">Finding creators…</div> :
        !people.length ? <a href="/explore/videos" className="block p-4 text-sm text-[#92aaff]">Explore more creators</a> :
        people.slice(0, expanded ? 6 : 3).map(person => {
          const active = followed.includes(person.id);
          const button = "shrink-0 rounded-full px-4 py-2 text-xs font-bold disabled:opacity-60 " +
            (active ? "border border-white/30 text-white" : "bg-white text-black hover:bg-white/90");
          return <div key={person.id} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[.035]">
            <a href={"/"+encodeURIComponent(person.username)} className="flex min-w-0 flex-1 items-center gap-3">
              <img loading="lazy" src={person.avatar_url || "/avatar-placeholder.png"} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-full object-cover"/>
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-sm font-semibold">
                  <span className="truncate">{person.username}</span>
                  {person.verified && <BadgeCheck aria-label="Verified" size={15} className="shrink-0 text-sky-400"/>}
                </span>
                <span className="block truncate text-xs text-white/55">@{person.username}</span>
              </span>
            </a>
            {viewerId ? <button className={button} disabled={!!busy} aria-pressed={active}
              onClick={()=>void follow(person)}>{busy===person.id?"…":active?"Following":"Follow"}</button>
              : <a href="/auth/login" className={button}>Follow</a>}
          </div>;
        })}
      {followError && <p role="alert" className="px-4 pb-3 text-sm text-rose-300">Could not update your follow. Try again.</p>}
      {people.length>3 && <button aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}
        className="block w-full rounded-b-2xl p-4 text-left text-sm text-[#8eaaff] hover:bg-white/5">{expanded?"Show less":"Show more"}</button>}
    </section>
  </div>;
}

export function HomeSocials() {
  const button = "flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[.045] text-xs font-medium text-white/85 transition hover:border-white/25 hover:bg-white/10 hover:text-white [&_svg]:size-4";
  return (
    <footer className="mt-3 space-y-3 text-center [&_nav]:justify-center">
      <nav aria-label="Follow and contact Goongram" className="grid grid-cols-3 gap-2">
        <a className={button} href="https://x.com/gooongram" target="_blank" rel="noopener noreferrer">
          <XIcon /> X
        </a>
        <a className={button} href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">
          <DiscordIcon /> Discord
        </a>
        <a className={button} href="mailto:contact@goongram.com">
          <Mail aria-hidden="true" /> Email
        </a>
      </nav>
      <PolicyLinks />
    </footer>
  );
}
