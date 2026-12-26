"use client";
import {useAdFree} from "../RewardSession";
import {StoryTray} from "@/app/components/stories/StoryProvider";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import DesktopShell from "@/app/components/feed/layout/DesktopShell";
import MobileChrome from "@/app/components/feed/layout/MobileChrome";
import {createHomeAdSession, HomeAdContext, HomePositionContext} from "@/app/components/ads/useHomeVideoAds";
import PostCard from "@/app/components/feed/PostCard";
import {
  fetchHomeFeedBatch,
  type HomeFeedMode, type HomePost,
} from "@/lib/actions/homeFeed";
import { HOME_ROTATION_COOKIE, parseHomeRotation, mergeHomeRotation } from "@/lib/homeRotation";
import { readInterests } from "@/lib/client/homeInterests";
import { getUserIdFromCookies } from "@/lib/actions/auth";
import { useAutoHideHeader } from "@/app/hooks/useAutoHideHeader";
import HomeDiscovery, { HomeSocials } from "./HomeDiscovery";
import ExoDisplayAd from "../ads/ExoDisplayAd";
import {homeDisplaySlot, outstreamZone, zones} from "../ads/displayPlan";
import StaticPageAdPair from "@/app/components/ads/StaticPageAdPair";
import PwaInstallBanner from "@/app/components/pwa/PwaInstallBanner";

function PostSkeleton() {
  return <div className="animate-pulse space-y-3 border-b border-white/10 py-4">
    <div className="flex items-center gap-3"><div className="h-10 w-10 rounded-full bg-white/10"/><div className="h-3 w-28 rounded bg-white/10"/></div>
    <div className="aspect-[4/5] w-full rounded-sm bg-white/[0.06]"/>
    <div className="h-4 w-44 rounded bg-white/10"/>
  </div>;
}

export default function HomeTimeline({ initial }: { initial?: { posts: HomePost[]; viewerId: string | null } | null }) {
  const adFree=useAdFree();
  const [adSession] = useState(createHomeAdSession);
  const hideFeedTabs = useAutoHideHeader();
  const [mode, setMode] = useState<HomeFeedMode>("forYou");
  const [viewerId, setViewerId] = useState<string | null>(initial?.viewerId ?? null);
  const [viewerLoaded, setViewerLoaded] = useState(Boolean(initial));
  const [posts, setPosts] = useState<HomePost[]>(initial?.posts ?? []);
  const [loading, setLoading] = useState(!initial);
  const [more, setMore] = useState(initial ? initial.posts.length === 7 : true);
  const [error, setError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const page = useRef(initial ? 1 : 0);
  const seen = useRef(new Set(initial?.posts.map(post => post.id) ?? []));
  const skipFirstLoad = useRef(Boolean(initial));
  const loadingRef = useRef(false);
  const moreRef = useRef(initial ? initial.posts.length === 7 : true);
  const session = useRef(0);
  const creatorCounts = useRef(new Map<string,number>());
  const countedPosts = useRef(new Set<number>());
  const previousCreator = useRef<string | undefined>(undefined);
  const recentIds = useRef<number[]>([]);
  const rotationLoaded = useRef(false);
  const rememberedFirstBatch = useRef(false);

  const readRotation = useCallback(() => {
    if (!rotationLoaded.current) {
      try { recentIds.current = parseHomeRotation(document.cookie.split(";").map(v=>v.trim()).find(v=>v.startsWith(HOME_ROTATION_COOKIE+"="))?.split("=")[1]); } catch { recentIds.current=[]; }
      rotationLoaded.current=true;
    }
    return recentIds.current;
  }, []);
  const rememberBatch = useCallback((batch:HomePost[]) => {
    if (!batch.length) return;
    for (const post of batch) {
      if (countedPosts.current.has(post.id)) continue;
      countedPosts.current.add(post.id);
      const creator=post.ownerId||post.username;
      creatorCounts.current.set(creator,(creatorCounts.current.get(creator)||0)+1);
      previousCreator.current=creator;
    }
    if (rememberedFirstBatch.current) return;
    rememberedFirstBatch.current=true;
    const ids=mergeHomeRotation(batch.map(p=>p.id),readRotation());
    try { document.cookie=`${HOME_ROTATION_COOKIE}=${ids.join(".")}; Path=/; Max-Age=1800; SameSite=Lax${location.protocol==="https:"?"; Secure":""}`; } catch {}
  }, [readRotation]);

  useEffect(() => {
    readRotation();
    if (initial) rememberBatch(initial.posts);
  }, [initial,readRotation,rememberBatch]);

  useEffect(() => {
    if (initial) return;
    let active = true;
    getUserIdFromCookies()
      .then(id => { if (active) { setViewerId(id); setViewerLoaded(true); } })
      .catch(() => { if (active) setViewerLoaded(true); });
    return () => { active = false; };
  }, [initial]);

  const loadMore = useCallback(async (feedMode: HomeFeedMode, token: number) => {
    if (loadingRef.current || !moreRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    const currentPage = page.current;
    try {
      const batch = await fetchHomeFeedBatch({ mode: feedMode, page: currentPage, limit: 7, excludeIds: Array.from(seen.current), rotation: feedMode==="forYou"?{recentIds:readRotation(),creatorCounts:creatorCounts.current,previousCreator:previousCreator.current}:undefined });
      if (token !== session.current) return;
      const unique = batch.filter(post => !seen.current.has(post.id));
      unique.forEach(post => seen.current.add(post.id));
      if(feedMode==="forYou")rememberBatch(unique);
      setPosts(previous => [...previous, ...unique]);
      page.current += 1;
      moreRef.current = batch.length === 7;
      setMore(moreRef.current);
    } catch (err) {
      if (token !== session.current) return;
      setError(err instanceof Error ? err.message : "Could not load the feed.");
    } finally {
      if (token === session.current) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, [readRotation,rememberBatch]);

  useEffect(() => {
    if (!viewerLoaded) return;
    if (skipFirstLoad.current && mode === "forYou") {
      skipFirstLoad.current = false;
      // Keep the SSR batch for new sessions. A returning viewer may have
      // newer watch/like signals than the server can access from cookies.
      if(!readInterests(viewerId).length)return;
    }
    session.current += 1;
    const token = session.current;
    page.current = 0;
    seen.current.clear();
    creatorCounts.current.clear();
    countedPosts.current.clear();
    previousCreator.current=undefined;
    rememberedFirstBatch.current=false;
    rotationLoaded.current=false;
    loadingRef.current = false;
    moreRef.current = true;
    setMore(true);
    setPosts([]);
    setError(null);
    if (mode === "following" && !viewerId) {
      moreRef.current = false;
      setMore(false);
      setLoading(false);
      return;
    }
    void loadMore(mode, token);
    return () => { session.current += 1; };
  }, [mode, viewerId, viewerLoaded, loadMore]);

  useEffect(() => {
    const element = sentinel.current;
    if (!element || !more || !viewerLoaded || loading || error) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting && !loadingRef.current) void loadMore(mode, session.current);
    }, { rootMargin: "950px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mode, more, viewerLoaded, loading, error, posts.length, loadMore]);



  return <div className="min-h-screen overflow-x-hidden lg:overflow-visible bg-[#0b0d10] text-white">
    <DesktopShell/>
    <MobileChrome/>
    <div className="h-[58px] lg:hidden" aria-hidden="true"/>
    <main className="min-h-screen pb-[calc(76px+env(safe-area-inset-bottom))] pt-0 lg:pb-0 lg:pl-[204px] xl:pl-[244px] lg:pt-0">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col items-center gap-4 px-0 pt-0 sm:px-6 lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_minmax(368px,38%)] lg:items-start lg:gap-0 lg:px-0">
        <section className="order-2 min-w-0 w-full max-w-[480px] lg:order-1 lg:mx-auto lg:max-w-[600px] lg:px-4 lg:pb-20 xl:px-7">
          <div className={`sticky top-[58px] z-30 border-b border-white/10 bg-[#0b0d10]/95 px-4 pb-2 pt-3 backdrop-blur-xl transition-all duration-300 sm:px-0 lg:top-0 ${hideFeedTabs ? "pointer-events-none -translate-y-full opacity-0" : "translate-y-0 opacity-100"}`}>
            <div className="flex items-center gap-7 text-sm">
              <button type="button" className={`relative pb-3 font-semibold transition-colors ${mode === "forYou" ? "text-white" : "text-white/45 hover:text-white"}`} onClick={() => setMode("forYou")}>For you{mode==="forYou"&&<span className="absolute inset-x-0 bottom-0 h-[2px] bg-white"/>}</button>
              <button type="button" className={`relative pb-3 font-semibold transition-colors ${mode === "following" ? "text-white" : "text-white/45 hover:text-white"}`} onClick={() => setMode("following")}>Following{mode==="following"&&<span className="absolute inset-x-0 bottom-0 h-[2px] bg-white"/>}</button>
            </div>
          </div>

          <PwaInstallBanner/>
          <div className="space-y-0 px-3 sm:px-0">
            <StoryTray/>
            {mode==="following" && !viewerId && viewerLoaded ? <div className="py-24 text-center">
              <h2 className="text-lg font-semibold">See posts from people you follow</h2><p className="mt-2 text-sm text-white/50">Log in to view your following feed.</p>
              <a href="/auth/login" className="mt-6 inline-block rounded-lg bg-[#8ea4ff] px-5 py-2.5 text-sm font-semibold text-black">Log in</a>
            </div> : null}
            <div hidden={mode === "following" && !viewerId && viewerLoaded}>
              <HomeAdContext.Provider value={adFree?null:adSession}>
                {posts.map((post, index) => {
                  const photosOnly = post.type === "carousel" && !post.carouselItems?.some(item => item.type === "video");
                  const slot = homeDisplaySlot(photosOnly ? "image" : post.type, index + 1);
                  return (
                    <Fragment key={post.id}>
                      {slot === "outstream" && outstreamZone && <ExoDisplayAd zone={outstreamZone}/>}
                      <HomePositionContext.Provider value={index + 1}>
                        <PostCard post={post} viewerId={viewerId} prioritizeImage={index === 0}
                          showSponsoredCard={slot === "inline"}/>
                      </HomePositionContext.Provider>
                      {slot === "between" && <ExoDisplayAd zone={zones.card} />}
                    </Fragment>
                  );
                })}
              </HomeAdContext.Provider>
              <div ref={sentinel} className="h-4" aria-hidden="true"/>
              {loading && (posts.length === 0 ? <><PostSkeleton/><PostSkeleton/></> : <div className="flex justify-center py-8"><Loader2 className="animate-spin text-white/55" size={23}/></div>)}
              {!loading && error && <div className="flex flex-col items-center gap-3 py-12 text-center"><p className="text-sm text-white/55">{error}</p><button className="flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm" onClick={() => void loadMore(mode, session.current)}><RefreshCw size={16}/> Try again</button></div>}
              {!loading && !error && !more && posts.length === 0 && <div className="py-24 text-center"><h2 className="text-lg font-semibold">No posts yet</h2><p className="mt-2 text-sm text-white/50">{mode==="following"?"Follow creators to see their posts here.":"Explore the community or check back later."}</p><a href="/explore/videos" className="mt-5 inline-block text-sm text-[#8ea4ff]">Explore posts</a></div>}
              {!loading && !error && !more && posts.length > 0 && <p className="py-10 text-center text-xs text-white/35">You're all caught up</p>}
            </div>
          </div>
        </section>
        {/* Ads live beside the feed on desktop, in a swipeable row above it on mobile.
            They never depend on For You / Following, pagination, or post state. */}
        <div role="region" aria-label="Ads and creator suggestions" className="order-1 min-w-0 w-full max-w-[700px] border-b border-white/10 px-3 pb-4  sm:px-0 lg:sticky lg:top-0 lg:order-2 lg:max-w-none lg:h-dvh lg:overflow-y-auto lg:overscroll-y-contain lg:border-b-0 lg:border-l lg:px-2 lg:pb-10 lg:pt-4 xl:px-3">
          <StaticPageAdPair/>
          <HomeDiscovery posts={posts} viewerId={viewerId} viewerLoaded={viewerLoaded}/>
          <HomeSocials />
        </div>
      </div>
    </main>
  </div>;
}
