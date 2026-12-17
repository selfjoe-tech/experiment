"use client";

import { useEffect, useRef } from "react";

type Props = {
  zone: number;
  width: number;
  height: number;
  enabled?: boolean;
};

// One submission per zone per browser document. Never refresh a zone simply
// because React re-renders or a visitor scrolls back to an existing placement.
const submitted = new Map<number, HTMLElement>();

export default function JuicyBanner({ zone, width, height, enabled = true }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLModElement>(null);

  useEffect(() => {
    const wrapper = host.current;
    const node = target.current;
    if (!wrapper || !node) return;
    if (!enabled) { wrapper.dataset.adStatus = "reserved"; return; }

    const debug = new URLSearchParams(window.location.search).has("adsDebug");
    const log = (status: string) => {
      wrapper.dataset.adStatus = status;
      if (debug) console.info("[Goon Gram ads]", zone, status, { path: window.location.pathname, loader: document.documentElement.dataset.juicyLoader ?? "pending", queueLength: Array.isArray(window.adsbyjuicy) ? window.adsbyjuicy.length : null });
    };

    let observation: IntersectionObserver | undefined;
    let mutation: MutationObserver | undefined;
    let ageObserver: MutationObserver | undefined;
    const ageGate = node.closest<HTMLElement>("[data-age-confirmed]");
    const ageAllowed = () => !ageGate || ageGate.dataset.ageConfirmed === "true";
    let timeout: number | undefined;
    const request = () => {
      if (!node.isConnected || !ageAllowed() || document.visibilityState !== "visible") return;
      const prior = submitted.get(zone);
      if (prior) {
        if (prior !== node) log("duplicate-zone-skipped");
        else log(node.childElementCount ? "markup-present" : "queued");
        observation?.disconnect();
        return;
      }
      if (document.getElementById(String(zone)) !== node) {
        log("duplicate-id-skipped");
        observation?.disconnect();
        return;
      }
      submitted.set(zone, node);
      try {
        // Preserve JuicyAds v3's original queue contract. The root loader
        // loads the vendor script exactly once, regardless of queue timing.
        (window.adsbyjuicy = window.adsbyjuicy || []).push({ adzone: zone });
        log("queued");
        observation?.disconnect();
        const inspect = () => {
          if (node.childElementCount > 0) log("markup-present");
        };
        mutation = new MutationObserver(inspect);
        mutation.observe(node, { childList: true, subtree: true });
        inspect();
        timeout = window.setTimeout(() => {
          if (!node.childElementCount) log(document.documentElement.dataset.juicyLoader === "error" ? "vendor-script-error" : "no-markup-observed");
        }, 12000);
      } catch (error) {
        // No automatic retry: a vendor request may already have been sent.
        log("queue-error");
        console.warn("[Goon Gram ads] Unable to queue zone", zone, error);
      }
    };

    log("waiting-for-visibility");
    const observe = () => {
      if (submitted.has(zone) || !ageAllowed() || document.visibilityState !== "visible") return;
      // Queue visible slots during the effect, before the root loader starts.
      // Intersect scroll-clipping ancestors too: horizontally offscreen groups
      // must not be counted as visible or requested just because they exist.
      const viewport = wrapper.closest<HTMLElement>("[data-publisher-zone]") ?? wrapper;
      const rect = viewport.getBoundingClientRect();
      let left=Math.max(0,rect.left),right=Math.min(window.innerWidth,rect.right);
      let top=Math.max(0,rect.top),bottom=Math.min(window.innerHeight,rect.bottom);
      for(let parent=viewport.parentElement;parent && parent!==document.body;parent=parent.parentElement){
        const style=getComputedStyle(parent),bounds=parent.getBoundingClientRect();
        if(/hidden|clip|auto|scroll/.test(style.overflowX)){left=Math.max(left,bounds.left);right=Math.min(right,bounds.right);}
        if(/hidden|clip|auto|scroll/.test(style.overflowY)){top=Math.max(top,bounds.top);bottom=Math.min(bottom,bounds.bottom);}
      }
      if(right>left && bottom>top && viewport.getClientRects().length && getComputedStyle(viewport).visibility!=="hidden"){
        request();return;
      }
      if (typeof IntersectionObserver === "undefined") return;
      observation?.disconnect();
      observation = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio > 0)) request();
      });
      observation.observe(viewport);
    };
    if (ageGate && !ageAllowed()) {
      ageObserver = new MutationObserver(() => {
        if (ageAllowed()) { ageObserver?.disconnect(); observe(); }
      });
      ageObserver.observe(ageGate, { attributes: true, attributeFilter: ["data-age-confirmed"] });
    }
    observe();
    const onLoader = () => {
      if (debug) console.info("[Goon Gram ads] loader event", zone, wrapper.dataset.adStatus);
      if (document.documentElement.dataset.juicyLoader === "error" && submitted.has(zone) && !node.childElementCount) log("vendor-script-error");
      else if (!submitted.has(zone)) observe();
    };
    window.addEventListener("goongram:juicy-loader", onLoader);
    document.addEventListener("visibilitychange", observe);
    return () => {
      observation?.disconnect();
      mutation?.disconnect();
      ageObserver?.disconnect();
      if (timeout !== undefined) window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", observe);
      window.removeEventListener("goongram:juicy-loader", onLoader);
    };
  }, [zone, enabled]);

  return (
    <div ref={host} data-juicy-zone={zone} className="w-full min-w-0 overflow-x-auto overscroll-x-contain">
      <ins ref={target} id={String(zone)} data-width={String(width)} data-height={String(height)}
        className="block shrink-0" style={{ width, minHeight: height, marginInline: "auto" }}/>
    </div>
  );
}
