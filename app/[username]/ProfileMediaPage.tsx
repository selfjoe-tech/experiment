// app/profile/[username]/page.tsx
"use client";
import {useStyle,useShare,Effect} from "@/app/components/Rewards";
import {StoryAvatar} from "@/app/components/stories/StoryProvider";

import React, { useState, useEffect, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";


import {
  Ellipsis,
  User2,
  X,
  UserPlus,
  Share,
  Trash2,
  Pencil,
  Share2,
  BarChart2,
  Grid3X3,
} from "lucide-react";

import ExploreGrid from "@/app/components/explore/ExploreGrid";
import SortDropdown, { SortKey } from "@/app/components/explore/SortDropdown";
 
import type { Video } from "@/app/components/feed/types";
import FullscreenVideoOverlay from "@/app/components/feed/FullscreenVideoOverlay";
import ProfileCarouselGrid from "@/app/components/profile/ProfileCarouselGrid";
import ProfileConnectionsModal, { type ConnectionTab } from "@/app/components/profile/ProfileConnectionsModal";
import UserGrid from "@/app/components/profile/UserGrid";
import StaticPageAdPair from "@/app/components/ads/StaticPageAdPair";
import { VerifiedBadgeIcon } from "@/app/components/icons/VerifiedBadgeIcon";
import { verify } from "crypto";
import { getUserProfileFromCookies, getVerified, getUserIdFromCookies } from "@/lib/actions/auth";
import { getDMAccess } from "@/lib/actions/dmAccess";
import { FollowCounts, getFollowCountsByUsername, getMyFollowCounts, getUserProfileByUsername, checkIsFollowing, toggleFollowUser } from "@/lib/actions/social";
import { Skeleton } from "@/components/ui/skeleton";
import Image from "next/image";
import { ExternalLink } from "lucide-react";
import { profileProviders as PROVIDERS, type ProfileKey as ProviderKey } from "@/app/components/ProfileLinks";
import { socialUrl, socials } from "@/lib/profileSocials";
import { getUserMedia } from "@/app/components/explore/data";


type MediaTab = "gifs" | "images" | "carousel";
const ACCENT = "pink";

export default function ProfileMediaPage() {
  const params = useParams<{ username: string }>();
  const search = useSearchParams();

  const username = (params?.username).toString();
  const tagParam = (search?.get("tag") || "video").toLowerCase();
  const tab: MediaTab = tagParam === "image" ? "images" : tagParam==="carousel"?"carousel":"gifs";

  // Fake stats for now; wire these to your API later
  const stats = { posts: 3, followers: 0, views: 5 };

  const [sortBy, setSortBy] = useState<SortKey>("trending");
  const [actionsOpen, setActionsOpen] = useState(false);


  
    // Only used for the fullscreen overlay
const [overlayVideos, setOverlayVideos] = useState<Video[]>([]);
    const [overlayOpen, setOverlayOpen] = useState(false);
    const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [page, setPage] = useState(1);
    const [verified, setVerified] = useState(false)
    const router = useRouter()
      const [followCounts, setFollowCounts] = useState<FollowCounts | null>(null);
        const [avatar, setAvatar] = useState("");
        const [profileId, setProfileId] = useState<string | null>(null);
        const [viewerId, setViewerId] = useState<string | null>(null);
        const [dmTarget,setDMTarget]=useState<string|null>(null);
        const [connectionsTab,setConnectionsTab]=useState<ConnectionTab|null>(null);
        const [following, setFollowing] = useState(false);
        const [followBusy, setFollowBusy] = useState(false);
          const [followCountsLoading, setFollowCountsLoading] = useState(true);

    const [isMuted, setIsMuted] = useState(true)
    const toggleMute = () => setIsMuted((prev) => !prev);
    const OVERLAY_LIMIT = 12;
const overlayPageRef = useRef(0);
const overlaySeenRef = useRef(new Set<string>());
const overlaySessionRef = useRef(0);
const isLoadingMoreRef = useRef(false);
const [links, setLinks] = useState({});
const [initialOverlayIndex, setInitialOverlayIndex] = useState<number | null>(null);


useEffect(() => {
  overlaySessionRef.current += 1;
  overlayPageRef.current = 0;
  overlaySeenRef.current.clear();
  setOverlayOpen(false);
  setActiveVideoId(null);
  setOverlayVideos([]);
}, [username, tab, sortBy]);





  function formatCount(n?: number | null): string {
  const num = n ?? 0;
  if (num >= 1_000_000) return `${Math.floor(num / 1_000_000)}M`;
  if (num >= 1_000) return `${Math.floor(num / 1_000)}k`;
  return num.toString();
}


function userItemToVideo(i: any): Video {
  return {
    id: String(i.id),
    mediaId: Number(i.id),
    src: i.src,
    type: "video",
    views: i.views ?? 0,
    likes: i.likes ?? 0,
    description: i.description ?? "",
    hashtags: i.hashtags ?? [],
    ownerId: i.ownerId,
    username: i.username ?? "unknown",
    avatar: i.avatar ?? "/avatar-placeholder.png",
    likedByMe: i.likedByMe ?? false,
    verified: i.verified
  };
}

    

const handleVideoClick = (video: any, index?: number, currentItems?: any[]) => {
  const items = currentItems ?? [video];

  const batch: Video[] = items
    .filter((x) => x.type === "gif" || x.type === "video")
    .map(userItemToVideo);

  overlaySessionRef.current += 1;

  overlaySeenRef.current.clear();
  for (const v of batch) overlaySeenRef.current.add(String(v.id));

  overlayPageRef.current = Math.ceil(batch.length / OVERLAY_LIMIT);

  setInitialOverlayIndex(typeof index === "number" ? index : null); // ✅ ADD

  setOverlayVideos(batch);
  setActiveVideoId(String(video.id));
  setOverlayOpen(true);
};


  
    const fetchMore = async () => {
  if (tab !== "gifs") return;
  if (isLoadingMoreRef.current) return;

  const session = overlaySessionRef.current;
  isLoadingMoreRef.current = true;
  setIsLoadingMore(true);

  try {
    const MAX_DUP_PAGES = 6;

    for (let tries = 0; tries < MAX_DUP_PAGES; tries++) {
      const pageToFetch = overlayPageRef.current;

      const batch = await getUserMedia({
        username,
        tab,
        sortBy,
        limit: OVERLAY_LIMIT,
        page: pageToFetch,
      });

      if (overlaySessionRef.current !== session) return;

      const media = batch.filter((x: any) => x.type === "gif" || x.type === "video") as any[];
      if (media.length === 0) return; // no more

      const toAdd: Video[] = [];
      for (const m of media) {
        const v = userItemToVideo(m);
        const key = String(v.id);
        if (!overlaySeenRef.current.has(key)) {
          overlaySeenRef.current.add(key);
          toAdd.push(v);
        }
      }

      // we consumed this page either way
      overlayPageRef.current += 1;

      // if we found new items, append and stop
      if (toAdd.length > 0) {
        setOverlayVideos((prev) => [...prev, ...toAdd]);
        return;
      }

      // otherwise: duplicates only, loop and try next page
    }
  } catch (err) {
    console.error("Profile overlay fetchMore error", err);
  } finally {
    setIsLoadingMore(false);
    isLoadingMoreRef.current = false;
  }
};





 useEffect(() => {
  let cancelled = false;
  setConnectionsTab(null);
  setDMTarget(null);
  setProfileId(null);
  setFollowCountsLoading(true);

  (async () => {
    try {
      const [isVerified, profile, counts] = await Promise.all([
        getVerified(username),
        getUserProfileByUsername(username),
        getFollowCountsByUsername(username),
      ]);

      if (cancelled) return;

      setVerified(isVerified); // 👈 no toggle, just set it
      setLinks(profile.links ?? {});
      setProfileId(profile.id);
      setFollowCounts(counts);
      const currentViewer = await getUserIdFromCookies().catch(() => null);
      if (!cancelled) {
        setViewerId(currentViewer);
        if (currentViewer && profile.id && currentViewer !== profile.id) {
          const [follows,dmAllowed]=await Promise.all([checkIsFollowing(profile.id).catch(()=>false),getDMAccess(username).catch(()=>false)]);
          if(!cancelled){setFollowing(follows);setDMTarget(dmAllowed?username:null);}
        }
      }
      setAvatar(profile.avatarUrl || "/avatar-placeholder.png");
      setFollowCountsLoading(false);
    } catch (err) {
      console.error("Profile header load error", err);
      if (!cancelled) {
        setFollowCountsLoading(false);
      }
    }
  })();

  return () => {
    cancelled = true;
  };
}, [username]);

  function normalizeUrl(raw: string) {
  const v = (raw ?? "").trim();
  if (!v) return "";
  // If user pasted without scheme, assume https
  if (!/^https?:\/\//i.test(v)) return `https://${v}`;
  return v;
}

function isSafeExternalUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}



  const changeFollow = async () => {
    if (!viewerId) { router.push("/auth/login"); return; }
    if (!profileId || followBusy) return;
    setFollowBusy(true);
    try {
      const result = await toggleFollowUser(profileId);
      setFollowing(result.following);
      setFollowCounts(previous => previous ? {
        ...previous, followers: Math.max(0, previous.followers + (result.following ? 1 : -1))
      } : previous);
    } finally { setFollowBusy(false); }
  };

  const style=useStyle(username);
  const share=useShare();
  const shareProfile = async () => {
    const url = share(window.location.href);
    if (navigator.share) await navigator.share({url}).catch(() => {});
    else await navigator.clipboard.writeText(url).catch(() => {});
  };

  return (
    <div className="mx-auto w-full max-w-[1020px] px-3 pb-24 sm:px-6">
      <Effect sku={style.Effect}/>
      <div className="border-b border-white/10 pb-8 pt-7 sm:pt-10">
        <div className="flex items-start justify-between gap-4">
          {/* Left: avatar + name + stats + button */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:gap-12">
              <StoryAvatar username={username} src={avatar} ownerId={profileId} size={144} className="!h-24 !w-24 sm:!h-36 sm:!w-36" profilePage/>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <div data-plate={style.Nameplate} className="truncate text-xl font-semibold tracking-tight sm:text-2xl">
                  {username}
                </div>
                {verified && <VerifiedBadgeIcon />}
                </div>
                
                {followCountsLoading ? (
                <div className="mt-4 flex gap-4">
                  <Skeleton className="h-3 w-20 bg-white/10" />
                  <Skeleton className="h-3 w-20 bg-white/10" />
                  <Skeleton className="h-3 w-20 bg-white/10" />
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/75">
                  <button type="button" disabled={!profileId} onClick={()=>setConnectionsTab("followers")} className="rounded text-left hover:text-white hover:underline disabled:opacity-60"><strong className="text-white">{formatCount(followCounts?.followers)}</strong> followers</button>
                  <button type="button" disabled={!profileId} onClick={()=>setConnectionsTab("following")} className="rounded text-left hover:text-white hover:underline disabled:opacity-60"><strong className="text-white">{formatCount(followCounts?.following)}</strong> following</button>
                  <span><strong className="text-white">{formatCount(followCounts?.views)}</strong> views</span>
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {viewerId !== profileId && <button type="button" onClick={() => void changeFollow()} disabled={followBusy}
                  className={`inline-flex h-9 items-center gap-2 rounded-lg px-5 text-sm font-semibold transition-colors ${following ? "bg-white/10 text-white hover:bg-white/15" : "bg-[#4266d8] text-white hover:bg-[#3555bd]"}`}>
                  <UserPlus size={16}/>{followBusy ? "Saving..." : following ? "Following" : "Follow"}
                </button>}
                {viewerId && profileId && viewerId!==profileId && <a href={"/store?to="+encodeURIComponent(username)} className="inline-flex h-9 items-center rounded-lg bg-indigo-500/20 px-4 text-sm font-semibold">Send gift</a>}
                {dmTarget===username && viewerId && profileId && viewerId!==profileId && <a href={`https://messages.goongram.com/?to=${encodeURIComponent(username)}`} rel="noreferrer" className="inline-flex h-9 items-center rounded-lg bg-white/10 px-5 text-sm font-semibold hover:bg-white/15">Message</a>}
                {viewerId === profileId && <a href="/edit-profile" className="inline-flex h-9 items-center rounded-lg bg-white/10 px-5 text-sm font-semibold hover:bg-white/15">Edit profile</a>}
                <button type="button" onClick={() => void shareProfile()} aria-label="Share profile"
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-white/10 px-4 text-sm font-semibold transition-colors hover:bg-white/15">
                  <Share size={16}/> Share
                </button>
              </div>
              </div>
            </div>


            

            {/* Tag chips row under helper text */}

            {/* Tag chips row under helper text */}
          {(() => {
            // linksJsonb is your jsonb object from DB, e.g. { onlyfans: "https://...", pornhub: "..."}
            const linksJsonb = (links ?? {}) as Partial<Record<ProviderKey, string>>;

            const items = PROVIDERS
              .map((p) => {
                const raw=String(linksJsonb[p.key]??"");
                const url=socials.some(s=>s.key===p.key)?socialUrl(p.key,raw):normalizeUrl(raw);
                return { ...p, url };
              })
              .filter((p) => p.url && isSafeExternalUrl(p.url));

            if (items.length === 0) return null;

            return (
              <div className="mt-3 flex flex-wrap gap-2">
                
                {items.map((p) => (
                  <a
                    key={p.key}
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={p.label} className="grid h-10 w-10 place-items-center rounded-full bg-white/5 hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-blue-400" aria-label={`Open ${p.label}`}
                  >
                      {/* your icon from PROVIDERS */}
                      <span className="[&>svg]:h-6 [&>svg]:w-6">{p.short}</span>
                    
                    
                  </a>
                ))}
              </div>
            );
          })()}

          
          </div>

          {/* Right: actions (opens modal) */}
          
        </div>
      </div>

      <aside aria-label="Profile advertisements"
        className="relative isolate z-[1] mb-4 w-full min-w-0 pb-4 lg:fixed lg:right-2 lg:top-[186px] lg:mb-0 lg:w-[328px] lg:pb-0">
        <StaticPageAdPair />
      </aside>

      {/* ===== Tabs + Sort (Explore style) ===== */}
      <div className="sticky top-[58px] z-20 mb-5 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0b0d10]/95 py-3 backdrop-blur-xl lg:top-0">
        <div className="flex w-full justify-center">
          <ProfileTabs active={tab} username={username} />
        </div>
        <SortDropdown value={sortBy} onChange={setSortBy} />
      </div>

      {/* ===== Grid ===== */}
      {tab==="carousel"?<ProfileCarouselGrid username={username} sortBy={sortBy}/>:<UserGrid
        username={username}
        tab={tab}
        sortBy={sortBy}
        onVideoClick={handleVideoClick}
      />}

      {/* ===== Actions Modal ===== */}
      

      {connectionsTab && profileId && <ProfileConnectionsModal key={profileId} username={username} profileId={profileId} viewerId={viewerId} initialTab={connectionsTab} onClose={()=>setConnectionsTab(null)} onFollowChange={()=>{void getFollowCountsByUsername(username).then(setFollowCounts); if(viewerId && viewerId!==profileId) void checkIsFollowing(profileId).then(setFollowing);}}/>}
      <FullscreenVideoOverlay
                open={overlayOpen}
                onClose={() => setOverlayOpen(false)}
                videos={overlayVideos}
                initialVideoId={activeVideoId}
                isLoadingMore={isLoadingMore}
                isMuted={isMuted}
                toggleMute={toggleMute}
                onEndReached={fetchMore}      
                  initialIndex={initialOverlayIndex}   // ✅ ADD

                
              />
    </div>
  );
}



function ProfileTabs({
  active,
  username,
}: {
  active: MediaTab;
  username: string;
}) {
  const tabs = [
    { key: "gifs" as const, label: "Videos", href: `/${username}?tag=video` },
    { key: "images" as const, label: "Images", href: `/${username}?tag=image` },
    { key:"carousel" as const,label:"Carousels",href:`/${username}?tag=carousel` },
  ];
  return (
    <div className="flex items-center gap-6">
      {tabs.map((t) => (
        <a
          key={t.key}
          href={t.href}
          className={`pb-2 text-sm ${
            active === t.key
              ? "font-semibold text-white border-b-2 border-white"
              : "text-white/70 hover:text-white"
          }`}
        >
          {t.label}
        </a>
      ))}
    </div>
  );
}




