"use client";

import {createContext, useContext, useEffect, useRef, useState, type RefObject} from "react";
import {mountWatchAd} from "./watchAdSlot";
import {createFeedAdSchedule, type FeedAdSchedule} from "./feedAdSchedule";
import {homeBreakDue} from "./displayPlan";
import {useFeedPreroll} from "./useFeedPreroll";

export const createHomeAdSession = () => createFeedAdSchedule(() => true);
export const HomeFallbackContext = createContext<(() => void) | undefined>(undefined);
export const HomePositionContext = createContext(0);
export const HomeAdContext = createContext<FeedAdSchedule | null>(null);

export function useHomeVideoAds(
  video: RefObject<HTMLVideoElement | null>, postId: number, index: number, active: boolean,
) {
  const session = useContext(HomeAdContext);
  const slot = useRef<HTMLDivElement>(null);
  const fallback = useContext(HomeFallbackContext);
  const position = useContext(HomePositionContext);
  // One reservation per post, even when several slides contain videos.
  const key = session && active && homeBreakDue(position - 1) ? String(postId) : null;
  const preroll = useFeedPreroll(session, key, slot, "homePreroll", undefined, undefined, fallback);
  const [pausedItem, setPausedItem] = useState<number | null>(null);
  const enabled = !!session && active;
  const pause = enabled && pausedItem === index;

  // A pause belongs only to the selected clip, while it is on screen.
  if (pausedItem !== null && !pause) setPausedItem(null);

  useEffect(() => {
    const target = slot.current;
    if (!target || !session) return;
    if (pause) {
      const owner = video.current;
      return mountWatchAd(target, "homePause", resume => {
        setPausedItem(null);
        if (resume && owner && owner === video.current && owner.isConnected && !owner.ended) {
          void owner.play().catch(() => {});
        }
      });
    }
  }, [session, key, pause, video]);

  return {
    preroll,
    pausedByViewer() {
      if (enabled && !preroll && !document.hidden && !video.current?.ended) setPausedItem(index);
    },
    onPlay() { setPausedItem(null); },
    overlay: (preroll || pause) && (
      <div ref={slot} role="group" aria-label="Advertisement"
        className={`absolute inset-0 z-[15] flex items-center justify-center text-white ${preroll
          ? "bg-black empty:bg-transparent" : "pointer-events-none"}`}/>
    ),
  };
}
