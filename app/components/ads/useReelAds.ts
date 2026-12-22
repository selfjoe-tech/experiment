"use client";

import {createContext, useContext, useEffect, useRef, useState, type RefObject} from "react";
import type {FeedAdSchedule} from "./feedAdSchedule";
import {useFeedPreroll} from "./useFeedPreroll";
import {mountWatchAd} from "./watchAdSlot";

// No provider outside /reels, including other surfaces that use VideoCard.
export const ReelAdContext = createContext<FeedAdSchedule | null>(null);

export function useReelAds(
  ref: RefObject<HTMLVideoElement | null>, active: boolean, blocked: boolean, mediaId: number,
) {
  const schedule = useContext(ReelAdContext);
  const slot = useRef<HTMLDivElement>(null);
  const enabled = !!schedule && active;
  const key = enabled && Number.isSafeInteger(mediaId) ? String(mediaId) : null;
  const preroll = useFeedPreroll(schedule, key, slot, "reelPreroll");
  const [pause, setPause] = useState(false);

  useEffect(() => {
    const owner = ref.current;
    if (!enabled || !pause || !slot.current || !owner) return;
    return mountWatchAd(slot.current, "reelPause", resume => {
      setPause(false);
      if (resume && owner === ref.current && owner.isConnected && !owner.ended) {
        void owner.play().catch(() => {});
      }
    });
  }, [enabled, pause, ref]);

  return {
    slot, preroll, showSlot: preroll || pause,
    pausedByViewer() {
      if (enabled && !blocked && !preroll && !document.hidden) setPause(true);
    },
    onPlay() {
      if (preroll) ref.current?.pause();
      else if (pause) setPause(false);
    },
  };
}
