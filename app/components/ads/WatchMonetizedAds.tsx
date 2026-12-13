"use client";

import { useCallback, useEffect, useRef } from "react";
import StaticPageAdPair from "@/app/components/ads/StaticPageAdPair";
import { PAYABLE_AD_ZONES } from "@/lib/client/watchAdZones";

const MIN_WAIT_MS = 4000;
const MAX_WAIT_MS = 45000;
const required = new Set<number>(PAYABLE_AD_ZONES);

/**
 * Watch for actual creative load events on stable publisher wrappers.
 * Vendor scripts may replace the ins element or insert sibling creatives.
 * Capture load events from initial mount, before child effects queue the ads.
 * No credit based merely on a placeholder, iframe creation, or elapsed time.
 */
export default function WatchMonetizedAds({ mediaId }: { mediaId: number }) {
  const root = useRef<HTMLDivElement | null>(null);
  const evidence = useRef(new Map<number, Element>());
  const check = useRef<() => void>(() => {});

  const observeCreative = useCallback((event: Event) => {
    const element = event.target;
    if (!(element instanceof HTMLImageElement || element instanceof HTMLIFrameElement)) return;
    const host = root.current;
    if (!host || !host.contains(element)) return;
    const placement = element.closest<HTMLElement>("[data-publisher-zone]");
    const zone = Number(placement?.dataset.publisherZone);
    if (!required.has(zone)) return;
    if (element instanceof HTMLImageElement) {
      if (!element.complete || !element.naturalWidth || !element.naturalHeight) return;
    } else {
      const src = element.getAttribute("src")?.trim();
      // A blank/default iframe load is not a loaded creative.
      if ((!src || src === "about:blank") && !element.srcdoc.trim()) return;
      if (src && !/^https?:\/\//i.test(src) && !element.srcdoc.trim()) return;
    }
    evidence.current.set(zone, element);
    check.current();
  }, []);

  const bindRoot = useCallback((node: HTMLDivElement | null) => {
    if (root.current) root.current.removeEventListener("load", observeCreative, true);
    root.current = node;
    if (node) node.addEventListener("load", observeCreative, true);
    else evidence.current.clear();
  }, [observeCreative]);

  useEffect(() => {
    let alive = true;
    let sessionId: string | undefined;
    let startedAt = 0;
    let submitted = false;
    let retries = 0;
    let timer: number | undefined;
    const host = root.current;
    const scan = () => {
      if (!alive || !host) return;
      // Cached images may complete before a load handler runs.
      for (const [zone, element] of evidence.current) {
        if (!host.contains(element)) evidence.current.delete(zone);
      }
      for (const image of host.querySelectorAll<HTMLImageElement>("[data-publisher-zone] img")) {
        if (image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
          const zone = Number(image.closest<HTMLElement>("[data-publisher-zone]")?.dataset.publisherZone);
          if (required.has(zone)) evidence.current.set(zone, image);
        }
      }
      void attemptCredit();
    };
    const attemptCredit = async () => {
      if (!alive || submitted || !sessionId || !host ||
          PAYABLE_AD_ZONES.some(zone => !host.contains(evidence.current.get(zone) ?? null))) return;
      const elapsed = performance.now() - startedAt;
      if (elapsed < MIN_WAIT_MS) {
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => { void attemptCredit(); }, MIN_WAIT_MS - elapsed + 100);
        return;
      }
      submitted = true;
      try {
        const response = await fetch("/api/watch-earnings/complete", {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, zones: PAYABLE_AD_ZONES }),
          keepalive: true,
        });
        if (response.status >= 500) throw new Error("Temporary completion failure");
        // A declined or already-counted session is final. Never retry declines.
      } catch {
        if (alive && retries++ < 2) {
          submitted = false;
          if (timer) window.clearTimeout(timer);
          timer = window.setTimeout(() => { void attemptCredit(); }, 2000 * retries);
        }
      }
    };
    check.current = scan;
    const watcher = new MutationObserver(scan);
    if (host) watcher.observe(host, { subtree: true, childList: true });
    scan();
    void (async () => {
      try {
        const response = await fetch("/api/watch-earnings/start", {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mediaId }),
        });
        if (!response.ok) return;
        const result = await response.json() as { eligible?: boolean; sessionId?: string };
        if (!alive || !result.eligible || !result.sessionId) return;
        sessionId = result.sessionId;
        startedAt = performance.now();
        scan();
      } catch { /* Do not disrupt playback. */ }
    })();
    const timeout = window.setTimeout(() => {
      alive = false;
      watcher.disconnect();
    }, MAX_WAIT_MS);
    return () => {
      alive = false;
      check.current = () => {};
      watcher.disconnect();
      window.clearTimeout(timeout);
      if (timer) window.clearTimeout(timer);
    };
  }, [mediaId]);

  return <div ref={bindRoot}><StaticPageAdPair /></div>;
}
