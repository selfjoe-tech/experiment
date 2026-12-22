"use client";

import {createContext, useContext, useEffect, useRef, useState, type RefObject} from "react";
import {reelAdShown, trackReelTime, type ReelClock} from "./reelAdClock";
import {mountWatchAd} from "./watchAdSlot";

// No provider outside /reels, including other surfaces that use VideoCard.
export const ReelAdContext = createContext<ReelClock | null>(null);

export function useReelAds(ref: RefObject<HTMLVideoElement | null>, active: boolean, blocked: boolean) {
  const clock = useContext(ReelAdContext);
  const slot = useRef<HTMLDivElement>(null);
  const pendingResume = useRef<HTMLVideoElement | null>(null);
  const [placement, setPlacement] = useState<"reelPause" | "reelTimed" | null>(null);
  const timed = placement === "reelTimed";

  useEffect(() => {
    const video = ref.current;
    if (!video || !active || !clock || blocked || placement) return;
    return trackReelTime(video,clock,() => {
      video.pause();
      setPlacement("reelTimed");
    });
  }, [active, blocked, placement, clock, ref]);

  useEffect(() => {
    const video = ref.current;
    // Defer play until React has committed the dismissal. Otherwise a fast
    // empty VAST response can fire onPlay while the ad still owns the card.
    if (!placement) {
      const owner = pendingResume.current;
      pendingResume.current = null;
      if (active && owner && owner === video && owner.isConnected && !owner.ended) {
        void owner.play().catch(() => {});
      }
      return;
    }
    if (!active || !clock || !slot.current || !video) return;
    return mountWatchAd(slot.current,placement,resume => {
      pendingResume.current = (resume || timed) ? video : null;
      setPlacement(null);
    }, timed ? () => reelAdShown(clock) : undefined);
  }, [active, clock, placement, ref, timed]);

  return {
    slot, timed, placement,
    pausedByViewer() {
      if (clock && active && !blocked && !document.hidden && !placement) setPlacement("reelPause");
    },
    onPlay() {
      if (timed) ref.current?.pause();
      else if (placement) setPlacement(null);
    },
  };
}
