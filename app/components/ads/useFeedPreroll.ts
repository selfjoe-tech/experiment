"use client";

import {createContext, useContext, useEffect, useState, type RefObject} from "react";
import type {FeedAdSchedule} from "./feedAdSchedule";
import {mountWatchAd} from "./watchAdSlot";

export const FeedVideoPosition = createContext(0);

// Keep the creator player stopped until the slot is released, including when
// a parent re-renders during an ad. Only the effect may advance the schedule.
export function useFeedPreroll(
  schedule: FeedAdSchedule | null,
  key: string | null,
  slot: RefObject<HTMLDivElement | null>,
  placement: "homePreroll" | "reelPreroll",
) {
  const ordinal = useContext(FeedVideoPosition);
  const enter = () => ({key, pending: !!key && !!schedule && schedule.needsCheck(key)});
  const [visit, setVisit] = useState(enter);
  if (visit.key !== key) setVisit(enter());

  useEffect(() => {
    const target = slot.current;
    if (!visit.pending || !schedule || !key || !target) return;
    const gate = target.closest("[data-age-confirmed]");
    let visible = !("IntersectionObserver" in window);
    let timer: number | undefined;
    let release: (() => void) | undefined;

    const eligible = () => visible && !document.hidden &&
      (!gate || gate.getAttribute("data-age-confirmed") === "true");
    const stop = () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      gateObserver?.disconnect();
      document.removeEventListener("visibilitychange", check);
    };
    const finish = () => setVisit({key, pending:false});
    const check = () => {
      window.clearTimeout(timer);
      if (!eligible()) return;
      // Ignore cards that only flash past while the viewer is swiping.
      timer = window.setTimeout(() => {
        if (!eligible()) return;
        stop();
        const playback = schedule.reserve(key, undefined, ordinal);
        if (!playback) return finish();
        // Preserve interrupted playback only if the ad actually started.
        let shown = !!playback.started;
        const cancel = schedule.enqueue(() => mountWatchAd(target, placement, () => {
          schedule.complete(key, shown);
          finish();
        }, playback, () => { shown = playback.started = true; }));
        release = () => {
          cancel();
          if (!shown) schedule.complete(key, false);
        };
      }, 50);
    };
    const observer = visible ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      check();
    }, {threshold: 0.5});
    const gateObserver = gate ? new MutationObserver(check) : null;
    if (gate) gateObserver?.observe(gate, {attributes:true, attributeFilter:["data-age-confirmed"]});
    observer?.observe(target);
    document.addEventListener("visibilitychange", check);
    check();
    return () => { stop(); release?.(); };
  }, [key, visit.pending, schedule, slot, placement, ordinal]);

  return visit.pending;
}
