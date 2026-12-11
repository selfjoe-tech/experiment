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
    if (!enabled || !wrapper || !node) return;

    const debug = new URLSearchParams(window.location.search).has("adsDebug");
    const log = (status: string) => {
      wrapper.dataset.adStatus = status;
      if (debug) console.info("[Goon Gram ads]", zone, status, window.location.pathname);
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
          if (!node.childElementCount) log("no-markup-observed");
        }, 12000);
      } catch (error) {
        // No automatic retry: a vendor request may already have been sent.
        log("queue-error");
        console.warn("[Goon Gram ads] Unable to queue zone", zone, error);
      }
    };

    log("waiting-for-visibility");
    const observe = () => {
      if (!ageAllowed() || document.visibilityState !== "visible") return;
      if (typeof IntersectionObserver === "undefined") {
        const r = node.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight &&
            r.right > 0 && r.left < window.innerWidth && node.getClientRects().length) request();
        return;
      }
      observation?.disconnect();
      observation = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio > 0)) request();
      });
      observation.observe(node);
    };
    if (ageGate && !ageAllowed()) {
      ageObserver = new MutationObserver(() => {
        if (ageAllowed()) { ageObserver?.disconnect(); observe(); }
      });
      ageObserver.observe(ageGate, { attributes: true, attributeFilter: ["data-age-confirmed"] });
    }
    observe();
    document.addEventListener("visibilitychange", observe);
    return () => {
      observation?.disconnect();
      mutation?.disconnect();
      ageObserver?.disconnect();
      if (timeout !== undefined) window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", observe);
    };
  }, [zone, enabled]);

  return (
    <div ref={host} data-juicy-zone={zone} className="w-full min-w-0 overflow-x-auto overscroll-x-contain">
      <ins ref={target} id={String(zone)} data-width={String(width)} data-height={String(height)}
        className="block shrink-0" style={{ width, minHeight: height, marginInline: "auto" }}/>
    </div>
  );
}
