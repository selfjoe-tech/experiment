"use client";

import {createContext, useContext, useEffect, useRef, useState, type RefObject} from "react";
import {mountWatchAd} from "./watchAdSlot";

// A tall viewport can contain two eligible posts. Allow one pre-roll at a time.
// The timeline owns this state across both feed tabs, never across page visits.
export function createHomeAdSession() {
  // Keep each clip independent, even when two cards are visible.
  const shown = new Set<string>();
  const retryAfter = new Map<string, number>();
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
  return {shown, retryAfter, enqueue};
}

export const HomeAdContext = createContext<ReturnType<typeof createHomeAdSession> | null>(null);

export function useHomeVideoAds(
  video: RefObject<HTMLVideoElement | null>, postId: number, index: number, active: boolean,
) {
  const session = useContext(HomeAdContext);
  const slot = useRef<HTMLDivElement>(null);
  const key = session && active ? postId + "/" + index : null;
  // Hold the player until the slot finishes. Marking an impression must
  // never dismiss a playing ad on an unrelated React render.
  const enter = () => ({key, pending: !!key && !session?.shown.has(key)});
  const [visit, setVisit] = useState(enter);
  if (visit.key !== key) setVisit(enter());
  const [pausedItem, setPausedItem] = useState<number | null>(null);
  const enabled = !!session && active;
  const preroll = enabled && visit.pending;
  const pause = enabled && pausedItem === index;

  // A pause belongs only to the selected clip, while it is on screen.
  if (pausedItem !== null && !pause) setPausedItem(null);

  useEffect(() => {
    const target = slot.current;
    if (!target || !session) return;
    if (key && preroll) {
      const releaseVideo = () => setVisit({key, pending:false});
      if ((session.retryAfter.get(key) || 0) > Date.now()) {
        releaseVideo();
        return;
      }
      // Do not request an ad for a post that just flashes by during a swipe.
      let release: (() => void) | undefined;
      const timer = window.setTimeout(() => {
        release = session.enqueue(() => mountWatchAd(target, "homePreroll", () => {
          if (!session.shown.has(key)) session.retryAfter.set(key, Date.now() + 30000);
          releaseVideo();
        }, () => {
          session.shown.add(key);
          session.retryAfter.delete(key);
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
  }, [session, key, preroll, pause, video]);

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
