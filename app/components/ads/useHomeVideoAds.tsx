"use client";

import {createContext, useContext, useEffect, useRef, useState, type RefObject} from "react";
import {mountWatchAd} from "./watchAdSlot";

// A tall viewport can contain two eligible posts. Allow one pre-roll at a time.
// The timeline owns this state across both feed tabs, never across page visits.
export function createHomeAdSession() {
  const seen = new Map<number, ReadonlySet<number>>();
  const queue = new Set<() => void>();
  function enqueue(start: () => () => void) {
    let dispose: (() => void) | undefined;
    const run = () => { dispose = start(); };
    queue.add(run);
    if (queue.size === 1) run();
    return () => {
      const first = queue.values().next().value === run;
      queue.delete(run);
      dispose?.();
      if (first) queue.values().next().value?.();
    };
  }
  return {seen, enqueue};
}

export const HomeAdContext = createContext<ReturnType<typeof createHomeAdSession> | null>(null);

export function useHomeVideoAds(
  video: RefObject<HTMLVideoElement | null>, postId: number, index: number, active: boolean,
) {
  const session = useContext(HomeAdContext);
  const slot = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(() => session?.seen.get(postId));
  const [pausedItem, setPausedItem] = useState<number | null>(null);
  const enabled = !!session && active;
  const preroll = enabled && !seen?.has(index);
  const pause = enabled && pausedItem === index;

  // A pause belongs only to the selected clip, while it is on screen.
  if (pausedItem !== null && !pause) setPausedItem(null);

  useEffect(() => {
    const target = slot.current;
    if (!target || !session) return;
    if (preroll) {
      // Do not request an ad for a post that just flashes by during a swipe.
      let release: (() => void) | undefined;
      const timer = window.setTimeout(() => {
        release = session.enqueue(() => mountWatchAd(target, "homePreroll", () => {
          const next = new Set(session.seen.get(postId)).add(index);
          session.seen.set(postId, next);
          setSeen(next);
        }));
      }, 250);
      return () => { window.clearTimeout(timer); release?.(); };
    }
    if (pause) {
      const owner = video.current;
      return mountWatchAd(target, "homePause", resume => {
        setPausedItem(null);
        if (resume && owner && owner === video.current && owner.isConnected && !owner.ended) {
          void owner.play().catch(() => {});
        }
      });
    }
  }, [session, postId, index, preroll, pause, video]);

  return {
    preroll,
    pausedByViewer() {
      if (enabled && !preroll && !document.hidden && !video.current?.ended) setPausedItem(index);
    },
    onPlay() { setPausedItem(null); },
    overlay: (preroll || pause) && (
      <div ref={slot} role="group" aria-label="Advertisement"
        className={`absolute inset-0 z-[15] flex items-center justify-center text-white ${preroll
          ? "bg-black" : "pointer-events-none"}`}/>
    ),
  };
}
