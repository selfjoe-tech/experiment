"use client";

import {Maximize2, Minimize2} from "lucide-react";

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
