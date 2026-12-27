"use client";

import {useEffect, useRef, useState} from "react";
import {loadProvider, servePlacement} from "../ads/ExoDisplayAd";

const zone = "6152858";

// Each video has its own outstream slot. The provider owns the player,
// viewability, playback and tracking. No VAST queue or creator video is used.
export default function ExploreStream({suspended}: {suspended: boolean}) {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const served = useRef(false);
  const [filled, setFilled] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const slot = host.current;
    const container = frame.current;
    if (!slot || !container || closed || suspended) return;
    const gate = container.closest("[data-age-confirmed]");
    let disposed = false;
    let visible = false;
    let loading = false;
    let timeout: number | undefined;
    const checkFill = () => {
      if (slot.offsetHeight > 0) {
        window.clearTimeout(timeout);
        setFilled(true);
      }
    };
    const size = new ResizeObserver(checkFill);
    size.observe(slot);
    const waitForFill = () => {
      timeout = window.setTimeout(() => {
        if (!disposed && !slot.offsetHeight) setClosed(true);
      }, 5000);
    };

    const eligible = () => visible && !disposed && !document.hidden && slot.isConnected &&
      (!gate || gate.getAttribute("data-age-confirmed") === "true");
    async function serve() {
      if (loading || served.current || !eligible()) return;
      loading = true;
      try {
        await loadProvider();
        if (!eligible()) return;
        served.current = true;
        servePlacement(slot!, zone, "eas6a97888e37");
        waitForFill();
      } catch {
        if (!disposed) setClosed(true);
      } finally {
        loading = false;
      }
    }
    // Keep the same provider element across fullscreen and scroll changes.
    // A hidden container lets the provider pause without creating a new ad.
    if (served.current) waitForFill();
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      void serve();
    }, {threshold:0.5});
    observer.observe(container);
    const age = gate ? new MutationObserver(serve) : null;
    if (gate) age?.observe(gate,{attributes:true,attributeFilter:["data-age-confirmed"]});
    document.addEventListener("visibilitychange",serve);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      observer.disconnect();
      size.disconnect();
      age?.disconnect();
      document.removeEventListener("visibilitychange",serve);
    };
  }, [closed, suspended]);

  if (closed) return null;
  return <aside aria-label="Sponsored video" ref={frame} data-outstream-zone={zone}
    className="mt-[3px] w-full min-w-0 bg-[#18191e]">
    <div className="px-1 py-0.5 text-[10px] font-medium text-white/70">Sponsored</div>
    <div className={filled && !suspended ? "w-full" : "aspect-video w-full"}>
      <div hidden={suspended} ref={host} className="w-full min-w-0 [&_iframe]:max-w-full [&_video]:max-w-full"/>
    </div>
  </aside>;
}
