"use client";

import {createContext, useContext, useEffect, useRef, useState, type RefObject} from "react";
import {reelAdShown, trackReelTime, type ReelClock} from "./reelAdClock";
import {mountWatchAd} from "./watchAdSlot";

// No provider outside /reels, including other surfaces that use VideoCard.
export const ReelAdContext = createContext<ReelClock | null>(null);

export function useReelAds(ref: RefObject<HTMLVideoElement | null>, active: boolean, blocked: boolean) {
  const clock = useContext(ReelAdContext);
  const slot = useRef<HTMLDivElement>(null);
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
    if (!active || !clock || !placement || !slot.current || !video) return;
    return mountWatchAd(slot.current,placement,resume => {
      setPlacement(null);
      if ((resume || timed) && ref.current === video && video.isConnected && !video.ended) {
        void video.play().catch(() => {}); // Keep the native Reel play action available.
      }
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
