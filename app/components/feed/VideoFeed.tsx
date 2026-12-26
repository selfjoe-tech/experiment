"use client";

import React, {
  UIEvent,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import VideoCard from "./VideoCard";
import {ReelAdContext} from "../ads/useReelAds";
import {FeedVideoPosition} from "../ads/useFeedPreroll";
import ExoDisplayAd from "../ads/ExoDisplayAd";
import {zones, withFeedCards} from "../ads/displayPlan";
import {AdFullscreenButton} from "../ads/AdFullscreenButton";
import { isReelsShortcut } from "@/lib/reelsShortcuts";
import type { FeedTab, Video } from "./types";
import {
  fetchTrendingVideosBatch,
  registerView,
  fetchForYouVideosBatch,
  fetchFollowingVideosBatch,
} from "@/lib/actions/mediaFeed";
import { Loader2, LucideLoader } from "lucide-react";

import { rememberRotation } from "@/lib/homeRotation";

const BATCH_SIZE = 3;
const PREFETCH_AHEAD = 2;

type DisplayItem = {display: true; id: string};
type FeedItem = Video | DisplayItem;

type Props = {
  activeTab: FeedTab;
  onTabChange: (tab: FeedTab) => void;
  onScrollDirectionChange?: (direction: "up" | "down") => void;
  initialVideo?: Video | null;
  withAds?: boolean;
  suspended?: boolean;
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export default function VideoFeed({
  activeTab,
  onTabChange,
  onScrollDirectionChange,
  initialVideo,
  withAds = false,
  suspended = false,
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastScrollTop = useRef(0);

  const [mixSeed] = useState(Math.random);
  const reelAds = useContext(ReelAdContext);
  const [videos, setVideos] = useState<FeedItem[]>([]);

  const [isMuted, setIsMuted] = useState(true);
  const [loading, setLoading] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  const loadingRef = useRef(false);
  const hasMoreRef = useRef(true);
  useEffect(() => {
    hasMoreRef.current = hasMore;
  }, [hasMore]);

  // Track fetched media to avoid duplicates.
  const seenIdsRef = useRef<Set<number>>(new Set());
  const feedGeneration = useRef(0);

  // view tracking (so scrolling back doesn’t spam views)
  const viewedMediaIdsRef = useRef<Set<number>>(new Set());

  // card height
  const [cardH, setCardH] = useState(0);

  // overlay
  const [overlayOpen, setOverlayOpen] = useState(false);

  const pendingScrollAbsIndexRef = useRef<number | null>(null);

  const requestScrollToAbsIndex = useCallback((absIndex: number) => {
    pendingScrollAbsIndexRef.current = absIndex;
  }, []);

  const openOverlayAtIndex = useCallback(
    (absIndex: number) => {
      requestScrollToAbsIndex(absIndex);
      setOverlayOpen((prev) => !prev);
    },
    [requestScrollToAbsIndex]
  );

  const closeOverlay = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      setOverlayOpen(false);
      return;
    }
    const h = el.clientHeight || cardH || window.innerHeight || 1;
    const absIndex = Math.round(el.scrollTop / h);
    requestScrollToAbsIndex(absIndex);
    setOverlayOpen(false);
  }, [cardH, requestScrollToAbsIndex]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (pendingScrollAbsIndexRef.current == null) return;
    // A fullscreen transition changes the scrollport height before the
    // ResizeObserver runs. Keep the same row and its mounted ad player.
    const height = el.clientHeight || cardH;
    if (!height) return;
    el.scrollTop = pendingScrollAbsIndexRef.current * height;
    pendingScrollAbsIndexRef.current = null;
  }, [overlayOpen, cardH]);

  useEffect(() => {
    if (!overlayOpen) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[role="dialog"][data-state="open"], [aria-modal="true"]')) return;
      if (e.key === "Escape") closeOverlay();
    };

    window.addEventListener("keydown", onKey);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [overlayOpen, closeOverlay]);

  const toggleMute = () => setIsMuted((p) => !p);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const update = () => {
      const height=el.clientHeight || window.innerHeight || 0;
      if(height>0){ const index=currentIndexRef.current; if(Math.abs(el.scrollTop-index*height)>1)el.scrollTop=index*height; }
      setCardH(height);
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  // current snapped index
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentIndexRef = useRef(0);

  const rowsRef = useRef(videos);
  const videosLenRef = useRef(0);
  useLayoutEffect(() => {
    rowsRef.current = videos;
    videosLenRef.current = videos.length;
  }, [videos]);

  const removeDisplay = useCallback((item: DisplayItem) => {
    const index = rowsRef.current.indexOf(item);
    if (index < 0) return;
    // An empty provider response can arrive after the viewer swipes past.
    const current = currentIndexRef.current;
    if (index < current || (index === current && current === rowsRef.current.length - 1)) {
      currentIndexRef.current = Math.max(0, current - 1);
      setCurrentIndex(currentIndexRef.current);
      const el = scrollRef.current;
      if (el) el.scrollTop = currentIndexRef.current * el.clientHeight;
    }
    setVideos(rows => rows.filter(row => row !== item));
  }, []);

  const rafTickingRef = useRef(false);
  const lastPrefetchLenRef = useRef<number>(0);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMoreRef.current) return;

    const generation = feedGeneration.current;
    loadingRef.current = true;
    setLoading(true);
    setFeedError(null);

    try {
      const excludeIds = Array.from(seenIdsRef.current);

      const limit = BATCH_SIZE;
      const batch = activeTab === "following"
        ? await fetchFollowingVideosBatch({ limit, excludeIds })
        : activeTab === "forYou"
          ? await fetchForYouVideosBatch({ limit, excludeIds, mixSeed })
          : await fetchTrendingVideosBatch({ limit, excludeIds, mixSeed });

      if (generation !== feedGeneration.current) return;
      if (!batch || batch.length === 0) {
        hasMoreRef.current = false;
        setHasMore(false);
        return;
      }

      // Provider items never enter the organic ID set or count toward paging.
      const mediaOnly = batch.filter(video => {
        if (video._isAd || seenIdsRef.current.has(video.mediaId)) return false;
        seenIdsRef.current.add(video.mediaId);
        return true;
      });
      if (activeTab !== "following") rememberRotation(mediaOnly.map(item=>item.mediaId));
      const additions: FeedItem[] = [];
      for (const {item, showCard} of withFeedCards(mediaOnly, () => !!reelAds, excludeIds.length)) {
        additions.push(item);
        if (showCard) additions.push({display: true, id: "card-" + item.mediaId});
      }
      setVideos(prev => [...prev, ...additions]);
    } catch (err: any) {
      if (generation !== feedGeneration.current) return;
      console.error("loadMore feed error", err);
      setFeedError(err?.message ?? "Failed to load videos.");
    } finally {
      if (generation === feedGeneration.current) {
        setLoading(false);
        setInitialLoaded(true);
        loadingRef.current = false;
      }
    }
  }, [activeTab, reelAds, mixSeed]);

  const handleScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;

    const cur = el.scrollTop;
    const delta = cur - lastScrollTop.current;
    if (Math.abs(delta) > 4 && onScrollDirectionChange) {
      onScrollDirectionChange(delta > 0 ? "down" : "up");
    }
    lastScrollTop.current = cur;

    if (rafTickingRef.current) return;
    rafTickingRef.current = true;

    requestAnimationFrame(() => {
      rafTickingRef.current = false;

      const h = el.clientHeight || cardH || window.innerHeight || 1;

      const absoluteIndex = Math.round(el.scrollTop / h);
      const idx = clamp(absoluteIndex, 0, Math.max(0, videosLenRef.current - 1));

      if (idx !== currentIndexRef.current) {
        currentIndexRef.current = idx;
        setCurrentIndex(idx);
      }

      // Prefetch when close to end
      const len = videosLenRef.current;
      if (!loadingRef.current && hasMoreRef.current && len > 0) {
        const shouldPrefetch = absoluteIndex >= len - 1 - PREFETCH_AHEAD;

        // prevent spamming loadMore while snapping near the end
        if (shouldPrefetch && lastPrefetchLenRef.current !== len) {
          lastPrefetchLenRef.current = len;
          loadMore();
        }
      }
    });
  };

  // Register views only for the active creator video.
  const activeVideo = suspended ? null : videos[currentIndex];
  useEffect(() => {
    const v = activeVideo;
    if (!v || "display" in v) return;

    const mediaId = v.mediaId;
    if (typeof mediaId !== "number") return;
    if (viewedMediaIdsRef.current.has(mediaId)) return;

    viewedMediaIdsRef.current.add(mediaId);
    registerView(mediaId);
  }, [activeVideo]);

  const isWatchMode = !!initialVideo;

  // reset on tab change (home feed)
  useEffect(() => {
    if (isWatchMode) return;

    setOverlayOpen(false);
    setVideos([]);
    setHasMore(true);
    hasMoreRef.current = true;
    setInitialLoaded(false);
    setFeedError(null);

    seenIdsRef.current.clear();
    viewedMediaIdsRef.current.clear();

    feedGeneration.current += 1;
    loadingRef.current = false;

    lastScrollTop.current = 0;
    currentIndexRef.current = 0;
    setCurrentIndex(0);
    lastPrefetchLenRef.current = 0;

    if (scrollRef.current) scrollRef.current.scrollTop = 0;

    loadMore();
  }, [activeTab, isWatchMode, loadMore]);

  // seed watch mode
  useEffect(() => {
    if (!isWatchMode || !initialVideo) return;

    feedGeneration.current += 1;
    loadingRef.current = false;
    setVideos([initialVideo]);
    setHasMore(true);
    hasMoreRef.current = true;
    setInitialLoaded(false);
    setFeedError(null);

    seenIdsRef.current.clear();
    viewedMediaIdsRef.current.clear();

    if (typeof initialVideo.mediaId === "number" && !Number.isNaN(initialVideo.mediaId)) {
      seenIdsRef.current.add(initialVideo.mediaId);
    }

    lastScrollTop.current = 0;
    currentIndexRef.current = 0;
    setCurrentIndex(0);
    lastPrefetchLenRef.current = 0;

    if (scrollRef.current) scrollRef.current.scrollTop = 0;

    loadMore();
  }, [initialVideo, isWatchMode, loadMore]);

  useEffect(() => {
    if (!withAds || suspended) return;
    const onKey = (event: KeyboardEvent) => {
      if (window.location.pathname !== "/reels" || event.defaultPrevented || event.isComposing ||
          event.ctrlKey || event.metaKey || event.altKey || !isReelsShortcut(event.key)) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="slider"]')) return;
      if (document.querySelector('[role="dialog"][data-state="open"],[aria-modal="true"]')) return;
      const key = event.key.toLowerCase();
      if (key === "escape") return; // Existing fullscreen exit handler.
      if (key === "f" || key === "m") {
        event.preventDefault();
        if(event.repeat) return;
        if(key === "f" && videosLenRef.current) openOverlayAtIndex(currentIndexRef.current);
        if(key === "m") setIsMuted(value => !value);
        return;
      }
      const el=scrollRef.current;
      if(!el||!videosLenRef.current)return;
      event.preventDefault();
      if(event.repeat)return;
      const h=el.clientHeight||cardH||1;
      const index=clamp(Math.round(el.scrollTop/h)+(key==="arrowdown"?1:-1),0,videosLenRef.current-1);
      el.scrollTo({top:index*h,behavior:"auto"});
      if(key==="arrowdown"&&index>=videosLenRef.current-1)void loadMore();
    };
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  },[withAds,suspended,cardH,openOverlayAtIndex,loadMore]);

  const noVideos = !loading && initialLoaded && videos.length === 0;

  const mainClass = overlayOpen
    ? "relative z-[80] h-full min-h-0 w-full overflow-y-scroll overscroll-y-contain snap-y snap-mandatory bg-black"
    : `relative ${withAds ? "h-full lg:pr-[340px]" : "h-[100dvh] lg:pr-0"} snap-y snap-mandatory overflow-y-scroll overscroll-y-contain lg:pt-0 lg:pb-0 lg:pl-[76px] min-[1360px]:pl-[244px]`;
  let videoNumber = 0;
  const sectionHeightClass = "h-full w-full";


  return (
    <>
      <div className={overlayOpen ? "reels-fullscreen fixed inset-0 z-[80] flex min-h-0 flex-col bg-black" : withAds ? "relative h-full min-h-0" : "relative"}>
        <main ref={scrollRef} onScroll={handleScroll} className={mainClass}>
          {feedError && (
            <div className="sticky top-0 z-20 bg-red-900/90 text-red-100 text-xs px-4 py-2 text-center">
              {feedError}
            </div>
          )}

          {noVideos && (
            <div className="flex h-full items-center justify-center text-white/70">
              {activeTab === "following" ? "Follow creators to see their videos here." : "No videos available right now."}
            </div>
          )}

          {videos.map((video, index) => (
            <section key={"display" in video ? "display-" + video.id : "media-" + (video.mediaId ?? video.id)}
              data-feed-card={"display" in video ? "true" : undefined}
              className={`snap-center snap-always flex items-center justify-center w-full ${sectionHeightClass}`}>
              {"display" in video ? (
                <div className="relative flex h-full w-full items-center justify-center bg-black text-white">
                  <div className="w-full max-w-[480px] px-3">
                    <ExoDisplayAd zone={zones.card} onDismiss={() => removeDisplay(video)} />
                  </div>
                  {!suspended && index === currentIndex && (
                    <AdFullscreenButton fullscreen={overlayOpen} toggle={() => openOverlayAtIndex(index)} />
                  )}
                </div>
              ) : (
                <FeedVideoPosition.Provider value={++videoNumber}>
                  <VideoCard video={video} fillContainer={withAds} onRequestFullscreen={() => openOverlayAtIndex(index)}
                    toggleMute={toggleMute} isMuted={isMuted}
                    loadLevel={!suspended && index === currentIndex ? "active" : "off"}
                    fullscreen={overlayOpen} maximize/>
                </FeedVideoPosition.Provider>
              )}
            </section>
          ))}
        </main>
      </div>
    </>
  );
}
