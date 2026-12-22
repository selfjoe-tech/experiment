"use client";

import {createContext, useContext, useEffect, useRef, useState, type RefObject} from "react";
import {createFeedAdSchedule} from "./feedAdSchedule";
import {createReelAdPlan, REEL_INTERVAL} from "./reelAdPlan";
import {useFeedPreroll} from "./useFeedPreroll";
import {mountWatchAd} from "./watchAdSlot";

// No provider outside /reels, including other surfaces that use VideoCard.
export function createReelAdSchedule() {
  return {...createFeedAdSchedule(REEL_INTERVAL), ...createReelAdPlan()};
}
export const ReelAdContext = createContext<ReturnType<typeof createReelAdSchedule> | null>(null);
export const ReelBreakContext = createContext<((key: string, position: number) => boolean) | undefined>(undefined);

export function useReelAds(
  ref: RefObject<HTMLVideoElement | null>, active: boolean, blocked: boolean, mediaId: number,
) {
  const schedule = useContext(ReelAdContext);
  const offerBreak = useContext(ReelBreakContext);
  const slot = useRef<HTMLDivElement>(null);
  const enabled = !!schedule && active;
  const key = enabled && Number.isSafeInteger(mediaId) ? String(mediaId) : null;
  const preroll = useFeedPreroll(schedule, key, slot, "reelPreroll", offerBreak, schedule?.shown);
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
      if (enabled && !blocked && !preroll && !document.hidden && schedule.tryPause()) setPause(true);
    },
    onPlay() {
      if (preroll) ref.current?.pause();
      else if (pause) setPause(false);
    },
  };
}
