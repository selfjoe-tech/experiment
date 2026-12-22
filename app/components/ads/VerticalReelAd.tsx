"use client";

import {useContext, useEffect, useRef} from "react";
import {Maximize2, Minimize2} from "lucide-react";
import {ReelAdContext} from "./useReelAds";
import {mountWatchAd, type AdPlayback} from "./watchAdSlot";

type FullscreenProps = {fullscreen: boolean; toggle: () => void};

export function AdFullscreenButton({fullscreen, toggle}: FullscreenProps) {
  const Icon = fullscreen ? Minimize2 : Maximize2;
  return (
    <button type="button" aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
      className="absolute top-16 right-3 z-[65] grid size-11 place-items-center rounded-full border border-white/25 bg-black/75 text-white hover:bg-black focus-visible:ring-2"
      onClick={toggle}>
      <Icon className="size-5" aria-hidden="true"/>
    </button>
  );
}

export type VerticalItem = {vertical: true; id: string; playback: AdPlayback};

export default function VerticalReelAd({item, remove, ...controls}: FullscreenProps & {
  item: VerticalItem; remove: (item: VerticalItem) => void;
}) {
  const schedule = useContext(ReelAdContext);
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!slot.current || !schedule) return;
    return mountWatchAd(slot.current, "reelVertical", () => remove(item), item.playback, schedule.shown);
  }, [item, remove, schedule]);

  return (
    <div className="relative h-full w-full bg-black text-white">
      <div ref={slot} role="group" aria-label="Sponsored Reel"
        className="absolute inset-0 grid touch-pan-y place-items-center overflow-hidden" />
      <AdFullscreenButton {...controls}/>
    </div>
  );
}
