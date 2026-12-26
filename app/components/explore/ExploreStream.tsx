"use client";

import {useEffect, useRef, useState, type ReactNode} from "react";
import type {FeedAdSchedule} from "../ads/feedAdSchedule";
import {mountWatchAd} from "../ads/watchAdSlot";
import GridVideoPreview from "../media/GridVideoPreview";

type Props = {
  id: string;
  src: string;
  schedule: FeedAdSchedule;
  renderTile: (preview: ReactNode) => ReactNode;
};

// The grid virtualizes rows. Only reserve a break when this tile actually
// gets the player, and keep the reservation with the grid across remounts.
export default function ExploreStream({id, src, schedule, renderTile}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [released, setReleased] = useState(() => !schedule.needsCheck(id));
  const [serving, setServing] = useState(false);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const tile = host.current;
    if (!tile) return;
    const gate = tile.closest("[data-age-confirmed]");
    let visible = false;
    let timer: number | undefined;
    function update() {
      window.clearTimeout(timer);
      if (!visible || document.hidden || (gate && gate.getAttribute("data-age-confirmed") !== "true")) {
        setActive(false);
        setServing(false);
        return;
      }
      // Ignore tiles that flash past during a fast scroll.
      timer = window.setTimeout(() => setActive(true), 120);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      update();
    }, {threshold: 0.5});
    observer.observe(tile);
    const gateObserver = new MutationObserver(update);
    if (gate) gateObserver.observe(gate, {attributes:true, attributeFilter:["data-age-confirmed"]});
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      gateObserver.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    const target = slot.current;
    if (!active || released || !target) return;
    return schedule.enqueue(() => {
      const playback = schedule.reserve(id);
      if (!playback) {
        setReleased(true);
        return () => {};
      }
      setServing(true);
      return mountWatchAd(target, "explorePreroll", () => {
        schedule.complete(id, !!playback.started);
        setReleased(true);
      }, playback, () => { playback.started = true; }, true);
    });
  }, [active, released, schedule, id]);

  useEffect(() => {
    const player = video.current;
    if (!player || !released || !active) return;
    let cancelled = false;
    void player.play().catch(() => { if (!cancelled) setBlocked(true); });
    return () => { cancelled = true; player.pause(); };
  }, [active, released, src]);

  // Mount the real muted player before the ad. No creator playback until
  // completion, skip, no fill or failure. Keep ad controls outside the button.
  return <div ref={host} className="relative h-full w-full overflow-hidden" data-explore-stream={id}>
    {renderTile(active && (serving || released) && !blocked ?
      <video ref={video} key={src} src={src} muted playsInline loop preload="none"
        className="h-full w-full object-cover" /> :
      <div className={released ? "h-full w-full" : "pointer-events-none h-full w-full"}>
        <GridVideoPreview src={src} cacheKey={`media-${id}`} hoverPlay={released} />
      </div>)}
    {active && !released &&
      <div ref={slot} role="group" aria-label="Advertisement"
        className="pointer-events-none absolute inset-0 z-[2] grid place-items-center bg-black text-white empty:hidden [&_button]:pointer-events-auto [&_a]:pointer-events-auto"/>}
  </div>;
}
