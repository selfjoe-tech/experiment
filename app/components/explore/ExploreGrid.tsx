// app/components/explore/ExploreGrid.tsx
"use client";
import ExploreStream from "./ExploreStream";
import {createFeedAdSchedule} from "../ads/feedAdSchedule";
import {useAdFree} from "../RewardSession";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import LazyImage from "@/app/components/media/LazyImage";
import LazyVideo from "@/app/components/media/LazyVideo";
import { useInView } from "@/app/components/media/useInView";
import type { SortKey } from "@/app/components/explore/SortDropdown";
import { getItemsForTab } from "@/app/components/explore/data";
import VirtualizedSquareGrid from "@/app/components/media/VirtualizedSquareGrid";

import {
  FullscreenImageOverlay,
  type ImageExploreItem,
} from "../feed/FullscreenImageOverlay";
import { ExploreGridSkeleton } from "../skeletons/ExploreGridSkeleton";
import GridVideoPreview from "@/app/components/media/GridVideoPreview";
import ExoDisplayAd from "../ads/ExoDisplayAd";
import {exploreCells, zones} from "../ads/displayPlan";
import { Eye, Play, UsersRound, Hash, BadgeCheck, Image as ImageIcon } from "lucide-react";


import type {ExploreItem} from "./data";
export type {ExploreItem} from "./data";

type TabKey = "gifs" | "images" | "creators" | "niches";

type Props = {
  tab: TabKey;
  suspended?: boolean;
  sortBy: SortKey;
  onVideoClick: (video: Extract<ExploreItem, {type: "gif" | "video"}>, index: number, items: ExploreItem[]) => void;

  // ✅ optional override for testing
  fetcher?: typeof getItemsForTab;
};



export default function ExploreGrid({ onVideoClick, tab, sortBy, fetcher, suspended = false }: Props) {
  // The organic index chooses the placement. Visibility order and display ads never advance it.
  const [streams] = useState(() => createFeedAdSchedule(() => true));
  const [items, setItems] = useState<ExploreItem[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [imageOverlayOpen, setImageOverlayOpen] = useState(false);
  const [overlayIndex, setOverlayIndex] = useState(0);

  const { ref: sentinelRef, inView } = useInView<HTMLDivElement>({
    threshold: 0.1,
  });

  // ✅ desktop cols
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const cols = isDesktop ? 4 : 3;

  // ✅ per-tab limit (rounded to a full row for cleaner grids + fewer “ragged” ends)
  const limitByTab = useMemo(() => {
    const desired = tab === "niches" ? 6 : tab === "gifs" ? 12 : 9;
    return Math.max(cols, Math.ceil(desired / cols) * cols);
  }, [tab, cols]);

  // ✅ stable refs to prevent double-load spam (dev strict mode + inView + initial load)
  const pageRef = useRef(0);
  const loadingRef = useRef(false);
  const hasMoreRef = useRef(true);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);
  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);
  useEffect(() => {
    hasMoreRef.current = hasMore;
  }, [hasMore]);

  // ✅ reset on tab/sort change
  useEffect(() => {
    setItems([]);
    setPage(0);
    setHasMore(true);
    setError(null);

    pageRef.current = 0;
    loadingRef.current = false;
    hasMoreRef.current = true;
  }, [tab, sortBy]);

  // ✅ dedupe by id (bonus)
  const appendDeduped = useCallback((batch: ExploreItem[]) => {
    setItems((prev) => {
      const map = new Map<string, ExploreItem>();
      for (const it of prev) map.set(it.id, it);
      for (const it of batch) map.set(it.id, it);
      return Array.from(map.values());
    });
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMoreRef.current) return;

    setLoading(true);
    setError(null);
    loadingRef.current = true;

    try {
      const loader = fetcher ?? getItemsForTab;

      const MAX_EMPTY_PAGE_SKIPS = tab === "niches" ? 6 : 0;

      let curPage = pageRef.current;
      let batch: ExploreItem[] = [];
      let skips = 0;

      while (true) {
        batch = await loader({ tab, sortBy, limit: limitByTab, page: curPage });

        if (batch.length > 0) break;

        if (tab !== "niches") break;

        skips += 1;
        curPage += 1;

        if (skips > MAX_EMPTY_PAGE_SKIPS) break;
      }

      if (!batch || batch.length === 0) {
        setHasMore(false);
        hasMoreRef.current = false;
        return;
      }

      appendDeduped(batch);

      // ✅ advance page by how many pages we consumed (including skipped empties)
      const nextPage = curPage + 1;
      setPage(nextPage);
      pageRef.current = nextPage;
    } catch (err: any) {
      console.error("Explore loadMore error", err);
      setError(err?.message ?? "Failed to load items.");
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, [appendDeduped, fetcher, limitByTab, sortBy, tab]);

  // ✅ initial load
  useEffect(() => {
    if (!loading && items.length === 0 && hasMore) loadMore();
  }, [items.length, hasMore, loading, loadMore]);

  // ✅ infinite scroll
  useEffect(() => {
    if (inView && !loading && hasMore) loadMore();
  }, [inView, loading, hasMore, loadMore]);

  // --- derived lists ---
  const creatorItems = useMemo(
    () => items.filter((x): x is Extract<ExploreItem, { type: "creator" }> => x.type === "creator"),
    [items]
  );

  const nicheItems = useMemo(
    () => items.filter((x): x is Extract<ExploreItem, { type: "niche" }> => x.type === "niche"),
    [items]
  );

  const mediaItems = useMemo(
    () =>
      items.filter(
        (x): x is Extract<ExploreItem, { type: "gif" | "video" }> =>
          x.type === "gif" || x.type === "video"
      ),
    [items]
  );

  // Keep sponsored cells out of the media array used by fullscreen playback.
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const hideAd = (id: string) => setDismissed(previous => new Set(previous).add(id));

  const imageItemsOnly = useMemo(
    () => items.filter((x): x is Extract<ExploreItem, { type: "image" }> => x.type === "image"),
    [items]
  );

  const imageOverlayItems: ImageExploreItem[] = useMemo(
    () =>
      imageItemsOnly.map((x) => ({
        id: x.id,
        type: "image",
        src: x.src,
        alt: x.alt,
      })),
    [imageItemsOnly]
  );

  const loadingInitial = items.length === 0 && (loading || hasMore);
  const empty = !loading && items.length === 0 && !hasMore;
  const gap = 3;
  // Placeholder only; the real ad element remains outside the virtualizer.
  const adTile = { id: "__stable_content_ad-" + tab, type: "ad" as const };
  const adFree=useAdFree();
  const showExplore = !adFree && !dismissed.has(adTile.id);
  const leading = showExplore ? [adTile] : [];
  const sponsoredTile = (id: string) => adFree?null:(
    <div key={id} className="aspect-square min-w-0 overflow-hidden">
      <ExoDisplayAd zone={zones.card} tile onDismiss={() => hideAd(id)} />
    </div>
  );
  const reservedAdCell = showExplore && <div aria-hidden="true" className="aspect-square h-full w-full bg-[#18191e]"/>;
  const tile = "group relative block aspect-square h-full w-full overflow-hidden rounded-[2px] bg-[#18191e] text-left outline-none transition focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-white";

  const placeholder = <div className="grid grid-cols-3 gap-[3px] lg:grid-cols-4" aria-label="Loading content">
    {reservedAdCell}
    {Array.from({length:11},(_,i)=><div key={i} className="aspect-square animate-pulse bg-white/[.045]"/>)}
  </div>;

  return <div className="w-full">
    <div className="relative isolate w-full">
      {/* The leading tile stays mounted while the grid scrolls. */}
      {showExplore && <div className="absolute left-0 top-0 z-[1] aspect-square overflow-hidden rounded-[2px]"
        style={{ width: `calc((100% - ${gap * (cols - 1)}px) / ${cols})` }}>
        <ExoDisplayAd key={adTile.id} zone={zones.explore} tile onDismiss={() => hideAd(adTile.id)} />
      </div>}
      {loadingInitial ? placeholder : empty ?
        <div className="grid grid-cols-3 gap-[3px] lg:grid-cols-4">
          {reservedAdCell}
          <div className="col-span-2 flex min-h-40 flex-col items-center justify-center gap-2 px-3 text-center lg:col-span-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 text-white/60">
            <Hash size={22}/>
          </div>
          <p className="text-sm font-semibold">Nothing here yet</p>
          <p className="text-xs text-white/45">New posts and creators will appear here.</p>
          </div>
        </div> :
      tab === "creators" ?
        <div className="grid grid-cols-3 gap-[3px] lg:grid-cols-4">
          {reservedAdCell}
          {exploreCells(creatorItems, tab, dismissed).map(cell => {
            if (cell.type === "card") return sponsoredTile(cell.id);
            const c = cell.media;
            return <a key={cell.id} href={`/${encodeURIComponent(c.name)}`} className={tile}
              aria-label={`View @${c.name}'s profile`}>
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#22232c] via-[#15161b] to-[#29232b] px-2">
                <div className="h-[43%] max-h-24 aspect-square overflow-hidden rounded-full border-2 border-white/30 p-[2px]">
                  <LazyImage src={c.avatar} alt="" className="h-full w-full rounded-full object-cover"/>
                </div>
                <div className="flex max-w-full items-center justify-center gap-1">
                  <span className="truncate text-xs font-semibold text-white sm:text-sm">{c.name}</span>
                  {c.verified && <BadgeCheck size={14} className="shrink-0 text-sky-400"/>}
                </div>
                <span className="hidden items-center gap-1 text-[11px] text-white/55 sm:flex">
                  <UsersRound size={12}/>{(c.followers ?? 0).toLocaleString()} followers
                </span>
              </div>
              <div className="pointer-events-none absolute inset-0 bg-white/0 transition-colors group-hover:bg-white/[.045]"/>
            </a>;
          })}
        </div> :
      tab === "niches" ?
        <VirtualizedSquareGrid
          items={[...leading, ...exploreCells(nicheItems, tab, dismissed)]}
          cols={cols} gapPx={gap} gridClassName="w-full"
          getKey={cell => cell.id}
          renderItem={cell => {
            if (cell.type === "ad") return reservedAdCell;
            if (cell.type === "card") return sponsoredTile(cell.id);
            const n = cell.media;
            return <a href={`/explore/niches/${encodeURIComponent(n.slug)}`} className={tile}
              aria-label={`Explore ${n.name}`}>
              {n.src ?
                <GridVideoPreview src={n.src} cacheKey={`niche-${n.slug}`} className="h-full w-full"/> :
                <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#2b2430] via-[#171920] to-[#272c36]">
                  <Hash size={34} className="text-white/20"/>
                </div>}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent"/>
              <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-3">
                <p className="truncate text-[13px] font-bold text-white sm:text-base">#{n.name}</p>
                <p className="mt-0.5 text-[10px] text-white/65 sm:text-xs">{n.count ?? 0} posts</p>
              </div>
            </a>;
          }}
        /> :
      tab === "gifs" ?
        <VirtualizedSquareGrid
          items={[...leading, ...exploreCells(mediaItems, tab, dismissed)]}
          cols={cols} gapPx={gap} gridClassName="w-full"
          getKey={cell => cell.id}
          renderItem={cell => {
            if (cell.type === "ad") return reservedAdCell;
            if (cell.type === "card") return sponsoredTile(cell.id);
            const {media: m, index} = cell;
            const renderTile = (preview: React.ReactNode) => (
            <button type="button" className={tile}
              aria-label={`Play video, ${m.views ?? 0} views`}
              onClick={()=>onVideoClick(m,index,mediaItems)}>
              {preview}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 to-transparent"/>
              <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1 text-[11px] font-semibold text-white drop-shadow">
                <Play size={12} fill="currentColor"/> {(m.views ?? 0).toLocaleString()}
              </div>
              <div className="pointer-events-none absolute inset-0 hidden items-center justify-center gap-1.5 bg-black/30 text-sm font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 sm:flex">
                <Play size={18} fill="currentColor"/> Watch
              </div>
            </button>
            );
            if (!adFree && !suspended && (index + 1) % 5 === 0) {
              return <ExploreStream id={m.id} src={m.src} schedule={streams} renderTile={renderTile}/>;
            }
            return renderTile(<GridVideoPreview src={m.src} cacheKey={`media-${m.id}`} className="h-full w-full" hoverPlay/>);
          }}
        /> :
        <VirtualizedSquareGrid
          items={[...leading, ...exploreCells(imageItemsOnly, tab, dismissed)]}
          cols={cols} gapPx={gap} gridClassName="w-full"
          getKey={cell => cell.id}
          renderItem={cell => {
            if (cell.type === "ad") return reservedAdCell;
            if (cell.type === "card") return sponsoredTile(cell.id);
            const {media: m, index} = cell;
            return <button type="button" className={tile} aria-label={`View photo, ${m.views ?? 0} views`}
              onClick={()=>{setOverlayIndex(index);setImageOverlayOpen(true);}}>
              <LazyImage src={m.src} alt={m.alt ?? ""} className="h-full w-full object-cover"/>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 to-transparent"/>
              <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1 text-[11px] font-semibold text-white drop-shadow">
                <Eye size={13}/> {(m.views ?? 0).toLocaleString()}
              </div>
              <div className="pointer-events-none absolute right-2 top-2 text-white/85 drop-shadow"><ImageIcon size={17}/></div>
            </button>;
          }}
        />}
    </div>
    {!loadingInitial && !empty && <BottomSentinel ref={sentinelRef} loading={loading} hasMore={hasMore}/>}
    {error && <div role="alert" className="mx-3 my-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-center text-xs text-red-300">{error}</div>}
    <FullscreenImageOverlay open={imageOverlayOpen}
      onClose={()=>setImageOverlayOpen(false)} items={imageOverlayItems} initialIndex={overlayIndex}/>
  </div>;
}

type BottomSentinelProps = {
  loading: boolean;
  hasMore: boolean;
};

const BottomSentinel = forwardRef<HTMLDivElement, BottomSentinelProps>(
  function BottomSentinelInner({ loading, hasMore }, ref) {
    return (
      <div ref={ref} className="flex flex-col items-center py-4">
        {loading && <div className="grid w-full grid-cols-3 gap-2 py-4 lg:grid-cols-4">
          {Array.from({length: 4},(_,i)=><div key={i} className="aspect-square animate-pulse rounded-md bg-white/[.055]"/>)}
        </div>}
        {!loading && !hasMore && (
          <p className="py-5 text-center text-xs text-white/35">You're all caught up.</p>
        )}
      </div>
    );
  }
);


// // app/components/explore/ExploreGrid.tsx
// "use client";

// import React, { useCallback, useEffect, useState, forwardRef } from "react";
// import LazyImage from "@/app/components/media/LazyImage";
// import LazyVideo from "@/app/components/media/LazyVideo";
// import { useInView } from "@/app/components/media/useInView";
// import type { SortKey } from "@/app/components/explore/SortDropdown";
// import { getItemsForTab } from "@/app/components/explore/data";
// import { LoaderIcon } from "lucide-react";
// import Link from "next/link";
// import { FullscreenImageOverlay, ImageExploreItem } from "../feed/FullscreenImageOverlay";
// import type { Video } from "@/app/components/feed/types";
// import { ExploreGridSkeleton } from "../skeletons/ExploreGridSkeleton";



// // 🔧 UPDATED: add slug + simplify niche variant
// export type ExploreItem =
//   | {
//       id: string;
//       type: "image";
//       src: string;
//       alt?: string;
//       views?: number;
//       score?: number;
//       date?: number;
//     }
//   | {
//       id: string;
//       type: "gif" | "video";
//       src: string;
//       poster?: string;
//       views?: number;
//       score?: number;
//       date?: number;
//     }
//   | {
//       id: string;
//       type: "creator";
//       name: string;
//       avatar: string;
//       followers?: number;
//       score?: number;
//       date?: number;
//     }
//   | {
//       id: string;
//       type: "niche";
//       slug: string;     
//       name: string;     
//       src: string;      
//       count?: number;
//       score?: number;
//       date?: number;
//     };



// type TabKey = "gifs" | "images" | "creators" | "niches";

// type Props = {
//   tab: TabKey;
//   sortBy: SortKey;
//   onVideoClick: (video: Video, index: number, items: ExploreItem[]) => void;

// };



// export default function ExploreGrid({ 
//   onVideoClick,
//   tab,
//   sortBy,
//   fetcher

// }: Props) {
//   const [items, setItems] = useState<ExploreItem[]>([]);
//   const [page, setPage] = useState(0);
//   const [loading, setLoading] = useState(false);
//   const [hasMore, setHasMore] = useState(true);
//   const [error, setError] = useState<string | null>(null);

//   const [imageOverlayOpen, setImageOverlayOpen] = useState(false);
//   const [overlayIndex, setOverlayIndex] = useState(0);

//   const { ref: sentinelRef, inView } = useInView<HTMLDivElement>({
//     threshold: 0.1,
//   });



//     const imageItems: ImageExploreItem[] = items.filter(
//     (i): i is ImageExploreItem => i.type === "image"
//   );

//   const loadMore = useCallback(async () => {
//     if (loading || !hasMore) return;

//     setLoading(true);
//     setError(null);

//     try {
//       const loader = fetcher ?? getItemsForTab;
//       const batch = await loader({ tab, sortBy, limit: 9, page });

//       if (!batch || batch.length === 0) {
//         setHasMore(false);
//         return;
//       }

//       setItems((prev) => [...prev, ...batch]);
//       setPage((prev) => prev + 1);
//     } catch (err: any) {
//       console.error("Explore loadMore error", err);
//       setError(err?.message ?? "Failed to load items.");
//     } finally {
//       setLoading(false);
//     }
//   }, [tab, sortBy, page, loading, hasMore, fetcher]);


//   useEffect(() => {
//     setItems([]);
//     setPage(0);
//     setHasMore(true);
//     setError(null);
//   }, [tab, sortBy]);

//   useEffect(() => {
//     if (!loading && items.length === 0 && hasMore) {
//       loadMore();
//     }
//   }, [items.length, loading, hasMore, loadMore]);

//   useEffect(() => {
//     if (inView && !loading && hasMore) {
//       loadMore();
//     }
//   }, [inView, loading, hasMore, loadMore]);

//   const isEmpty = !loading && items.length === 0;
//   const gridCls = "grid grid-cols-3 lg:grid-cols-4 gap-2";

//   if (isEmpty) {
//     return (
//       <div className="py-12 text-center text-sm text-white/60">
//         No items yet.
//       </div>
//     );
//   }

//   // --- creators tab stays same ---
//   if (tab === "creators") {


//     return (
//       <>
//         <div className={gridCls}>
//           {items.map((c, index) => {
//             if (c.type !== "creator") return null;
//             return (
//               <a
//                 href={`/${encodeURIComponent(c.name)}`}
//                 key={index}
//               >
//               <div
//                 key={index}
//                 className="relative overflow-hidden border-white/10 bg-white/5"
//               >
//                 <LazyImage
//                   src={c.avatar}
//                   alt={c.name}
//                   className="aspect-square"
//                 />
//                 <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 to-transparent">
//                   <div className="text-sm font-semibold truncate">{c.name}</div>
//                   {c.followers ? (
//                     <div className="text-[11px] text-white/70">
//                       {c.followers.toLocaleString()} followers
//                     </div>
//                   ) : null}
//                 </div>
//               </div>              
              
//               </a>

//             );
//           })}
//         </div>

//         <BottomSentinel ref={sentinelRef} loading={loading} hasMore={hasMore} />
//         {error && (
//           <div className="mt-2 text-center text-xs text-red-400">{error}</div>
//         )}
//       </>
//     );
//   }

//   // --- NICHES: wrap each tile in a Link ---
//   if (tab === "niches") {
//     return (
//       <>
//         <div className={gridCls}>
//           {items.map((n, index) => {
//             if (n.type !== "niche") return null;

//             return (
//               <a
//                 key={index}
//                 href={`/explore/niches/${encodeURIComponent(n.slug)}`}
//                 className="relative overflow-hidden block"
//               >
//                 <LazyVideo
//                   src={n.src}
//                   className="w-full aspect-square"
//                   hoverPlay
//                 />
//                 <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/85 to-transparent">
//                   <div className="text-white/70 text-sm font-semibold truncate">
//                     {n.name}
//                   </div>
//                 </div>
//               </a>
//             );
//           })}
//         </div>

//         <BottomSentinel ref={sentinelRef} loading={loading} hasMore={hasMore} />
//         {error && (
//           <div className="mt-2 text-center text-xs text-red-400">{error}</div>
//         )}
//       </>
//     );
//   }

//   // --- GIFs / Images / videos ---
//   return (
//     <>
//       <div className="grid grid-cols-3 lg:grid-cols-4 gap-1">
//         {items.map((m, index) => {
//           if (m.type === "image") {
//             const handleClick = () => {
//               const idx = imageItems.findIndex((img) => img.id === m.id);
//               if (idx !== -1) {
//                 setOverlayIndex(idx);
//                 setImageOverlayOpen(true);
//               }
//             };

//             return (
//               <button
//                 key={index}
//                 type="button"
//                 onClick={handleClick}
//                 className="w-full aspect-square relative"
//               >
//                 <LazyImage
//                   src={m.src}
//                   alt={m.alt}
//                   className="w-full h-full object-cover"
//                 />
//               </button>
//             );
//           }

//           if (m.type === "gif" || m.type === "video") {
//           return (
//             <button
//               key={index}
//               type="button"
//               className="w-full aspect-square"
//               onClick={() => onVideoClick(m, index, items)}
//             >
//               <LazyVideo
//                 src={m.src}
//                 className="w-full h-full object-cover"
//                 hoverPlay
//               />
//             </button>
//           );
//         }

//           return null;
//         })}
//       </div>

//       <BottomSentinel ref={sentinelRef} loading={loading} hasMore={hasMore} />
//       {error && (
//         <div className="mt-2 text-center text-xs text-red-400">{error}</div>
//       )}

//       {/* Fullscreen image overlay */}
//       <FullscreenImageOverlay
//         open={imageOverlayOpen}
//         onClose={() => setImageOverlayOpen(false)}
//         items={imageItems} 
//         initialIndex={overlayIndex}
//       />
//     </>
//   );
// }

// type BottomSentinelProps = {
//   loading: boolean;
//   hasMore: boolean;
// };

// const BottomSentinel = forwardRef<HTMLDivElement, BottomSentinelProps>(
//   function BottomSentinelInner({ loading, hasMore }, ref) {
//     return (
//       <div ref={ref} className="flex flex-col items-center py-4">
//         {loading && <ExploreGridSkeleton  />}
//         {!loading && !hasMore && (
//           <div className="text-[15px] text-white/40">
//             The End! Contribute to the community by{" "}
//             <span className="pink-500 underline">
//               <a href={"/upload"}>uploading</a>
//             </span>{" "}
//             stuff :P
//           </div>
//         )}
//       </div>
//     );
//   }
// );




// // app/components/explore/ExploreGrid.tsx
// "use client";

// import React, { useCallback, useEffect, useState, forwardRef } from "react";
// import LazyImage from "@/app/components/media/LazyImage";
// import LazyVideo from "@/app/components/media/LazyVideo";
// import { useInView } from "@/app/components/media/useInView";
// import type { SortKey } from "@/app/components/explore/SortDropdown";
// import { getItemsForTab } from "@/app/components/explore/data";
// import { LoaderIcon } from "lucide-react";
// import Link from "next/link";


// // Match your previous union type
// export type ExploreItem =
//   | {
//       id: string;
//       type: "image";
//       src: string;
//       alt?: string;
//       views?: number;
//       score?: number;
//       date?: number;
//     }
//   | {
//       id: string;
//       type: "gif" | "video";
//       src: string;
//       poster?: string;
//       views?: number;
//       score?: number;
//       date?: number;
//     }
//   | {
//       id: string;
//       type: "creator";
//       name: string;
//       avatar: string;
//       followers?: number;
//       score?: number;
//       date?: number;
//     }
//   | {
//       id: string;
//       type: "niche";
//       src: string;
//       name: string;
//       cover: string;
//       count?: number;
//       score?: number;
//       date?: number;
//     };

// type TabKey = "gifs" | "images" | "creators" | "niches";

// type Props = {
//   tab: TabKey;
//   sortBy: SortKey;
// };

// export default function ExploreGrid({ tab, sortBy }: Props) {
//   const [items, setItems] = useState<ExploreItem[]>([]);
//   const [page, setPage] = useState(0); // 0-based page index
//   const [loading, setLoading] = useState(false);
//   const [hasMore, setHasMore] = useState(true);
//   const [error, setError] = useState<string | null>(null);

//   const { ref: sentinelRef, inView } = useInView<HTMLDivElement>({
//     threshold: 0.1,
//   });

//   // ---- FETCH NEXT 9 ITEMS ---------------------------------------------------

//   const loadMore = useCallback(async () => {
//     if (loading || !hasMore) return;

//     setLoading(true);
//     setError(null);

//     try {
//       // You can adapt getItemsForTab signature as needed:
//       // e.g. ({ tab, sortBy, limit, offset }) or ({ tab, sortBy, page, limit })
//       const batch = await getItemsForTab({ tab, sortBy, limit: 9, page })


//       if (!batch || batch.length === 0) {
//         setHasMore(false);
//         return;
//       }

//       // 👇 IMPORTANT: append, do NOT clear existing items
//       setItems((prev) => [...prev, ...batch]);
//       setPage((prev) => prev + 1);
//     } catch (err: any) {
//       console.error("Explore loadMore error", err);
//       setError(err?.message ?? "Failed to load items.");
//     } finally {
//       setLoading(false);
//     }
//   }, [tab, sortBy, page, loading, hasMore]);

//   // ---- RESET WHEN TAB / SORT CHANGE ----------------------------------------

//   useEffect(() => {
//     // When user switches tab or sort, reset state,
//     // but this only runs on those changes – not on each loadMore
//     setItems([]);
//     setPage(0);
//     setHasMore(true);
//     setError(null);
//   }, [tab, sortBy]);

//   // ---- INITIAL LOAD (first page) -------------------------------------------

//   useEffect(() => {
//     if (!loading && items.length === 0 && hasMore) {
//       loadMore();
//     }
//   }, [items.length, loading, hasMore, loadMore]);

//   // ---- INFINITE SCROLL (sentinel at bottom) --------------------------------

//   useEffect(() => {
//     if (inView && !loading && hasMore) {
//       loadMore();
//     }
//   }, [inView, loading, hasMore, loadMore]);

//   // ---- RENDER ---------------------------------------------------------------

//   const isEmpty = !loading && items.length === 0;

//   const gridCls = "grid grid-cols-3 lg:grid-cols-4 gap-2";

//   if (isEmpty) {
//     return (
//       <div className="py-12 text-center text-sm text-white/60">
//         No items yet.
//       </div>
//     );
//   }

//   if (tab === "creators") {
//     return (
//       <>
//         <div className={gridCls}>
//           {items.map((c) => {
//             if (c.type !== "creator") return null;
//             return (
//               <div
//                 key={c.id}
//                 className="relative overflow-hidden border-white/10 bg-white/5"
//               >
//                 <LazyImage src={c.avatar} alt={c.name} className="aspect-square" />
//                 <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 to-transparent">
//                   <div className="text-sm font-semibold truncate">{c.name}</div>
//                   {c.followers ? (
//                     <div className="text-[11px] text-white/70">
//                       {c.followers.toLocaleString()} followers
//                     </div>
//                   ) : null}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <BottomSentinel ref={sentinelRef} loading={loading} hasMore={hasMore} />

//         {error && (
//           <div className="mt-2 text-center text-xs text-red-400">{error}</div>
//         )}
//       </>
//     );
//   }

//   if (tab === "niches") {
//     return (
//       <>
//         <div className={gridCls}>
//           {items.map((n) => {
            
//             return (
//               <div key={n.id} className="relative overflow-hidden object-cover">
//                 <LazyVideo
//                 key={n.id}
//                 src={n.src}
//                 className="w-full aspect-square"
//                 hoverPlay
//               />
//                 <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/85 to-transparent">
//                   <div className="text-white/70 text-sm font-semibold truncate">
//                     {n.name}
//                   </div>
                 
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <BottomSentinel ref={sentinelRef} loading={loading} hasMore={hasMore} />

//         {error && (
//           <div className="mt-2 text-center text-xs text-red-400">{error}</div>
//         )}
//       </>
//     );
//   }

//   // GIFs / Images / videos
//   return (
//     <>
//       <div className="grid grid-cols-3 lg:grid-cols-4 gap-1">
//         {items.map((m, index) => {
//           if (m.type === "image") {
//             return (
//               <LazyImage
//                 key={index}
//                 src={m.src}
//                 alt={m.alt}
//                 className="w-full aspect-square"
//               />
//             );
//           }
//           if (m.type === "gif" || m.type === "video") {
//             return (
//               <LazyVideo
//                 key={index}
//                 src={m.src}
//                 className="w-full aspect-square"
//                 hoverPlay
//               />
//             );
//           }
//           // ignore creators/niches in GIFs/images tab
//           return null;
//         })}
//       </div>

//       {/* Sentinel + status row */}
//       <BottomSentinel ref={sentinelRef} loading={loading} hasMore={hasMore} />

//       {error && (
//         <div className="mt-2 text-center text-xs text-red-400">{error}</div>
//       )}
//     </>
//   );
// }

// // Small component at the bottom to show "loading more / end".
// // Uses forwardRef so we can attach the IntersectionObserver ref from useInView.

// type BottomSentinelProps = {
//   loading: boolean;
//   hasMore: boolean;
// };

// const BottomSentinel = forwardRef<HTMLDivElement, BottomSentinelProps>(
//   function BottomSentinelInner({ loading, hasMore }, ref) {
//     return (
//       <div ref={ref} className="flex flex-col items-center py-4">
//         {loading && (
//           <LoaderIcon />
//         )}
//         {!loading && !hasMore && (
//           <div className="text-[15px] text-white/40">
//             The End! Contribute to the community by <span className="pink-500 underline"><a href={"/upload"}>uploading</a></span> stuff:P
//           </div>
//         )}
//       </div>
//     );
//   }
// );



// "use client";

// import LazyImage from "@/app/components/media/LazyImage";
// import LazyVideo from "@/app/components/media/LazyVideo";

// type Item =
//   | { id: string; type: "image"; src: string; alt?: string; views?: number; score?: number; date?: number }
//   | { id: string; type: "gif" | "video"; src: string; poster?: string; views?: number; score?: number; date?: number }
//   | { id: string; type: "creator"; name: string; avatar: string; followers?: number; score?: number; date?: number }
//   | { id: string; type: "niche"; name: string; cover: string; count?: number; score?: number; date?: number };

// export default function ExploreGrid({
//   tab,
//   items,
// }: {
//   tab: "gifs" | "images" | "creators" | "niches";
//   items: Item[];
// }) {
//   // 3 columns on mobile, max 4 on desktop
//   const gridCls = "grid grid-cols-3 lg:grid-cols-4 gap-2";

//   if (tab === "creators") {
//     return (
//       <div className={gridCls}>
//         {items.map((c: any) => (
//           <div key={c.id} className="relative overflow-hidden border-white/10 bg-white/5">
//             <LazyImage src={c.avatar} alt={c.name} className="aspect-square" />
//             {/* bottom label strip */}
//             <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 to-transparent">
//               <div className="text-sm font-semibold truncate">{c.name}</div>
//               {c.followers ? (
//                 <div className="text-[11px] text-white/70">{c.followers.toLocaleString()} followers</div>
//               ) : null}
//             </div>
//           </div>
//         ))}
//       </div>
//     );
//   }

//   if (tab === "niches") {
//     return (
//       <div className={gridCls}>
//         {items.map((n: any) => (
//           <div key={n.id} className="relative overflow-hidden object-cover">
//             <LazyImage src={n.cover} alt={n.name} className="aspect-square" />
//             <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/85 to-transparent">
//               <div className="text-white/70 text-sm font-semibold truncate">{n.name}</div>
//               {n.count ? <div className="text-[11px] text-white/70">{n.count.toLocaleString()} posts</div> : null}
//             </div>
//           </div>
//         ))}
//       </div>
//     );
//   }

//   // GIFs / Images
//   return (
//     <div className="grid grid-cols-3 lg:grid-cols-4 gap-1">
//       {items.map((m: any) =>
//         m.type === "image" ? (
//           <LazyImage key={m.id} src={m.src} alt={m.alt} className="w-full aspect-square" />
//         ) : (
//           <LazyVideo key={m.id} src={m.src} className="w-full aspect-square" hoverPlay />
//         )
//       )}
//     </div>
//   );
// }
