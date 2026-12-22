"use client";

import { useEffect, useRef, useState } from "react";
import AdDismissButton from "./AdDismissButton";

const providerUrl = "https://a.magsrv.com/ad-provider.js";
let providerReady: Promise<void> | undefined;

// One asynchronous loader per document, including client-side Watch navigation.
function loadProvider() {
  return providerReady ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.type = "application/javascript";
    script.src = providerUrl;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      providerReady = undefined;
      reject(new Error("Recommendation widget unavailable"));
    };
    document.head.append(script);
  });
}

export default function WatchRecommendationWidget() {
  const host = useRef<HTMLDivElement>(null);
  const served = useRef(false);
  const [filled, setFilled] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const slot = host.current;
    if (closed || !slot) return;
    const gate = slot.closest("[data-age-confirmed]");
    let near = !("IntersectionObserver" in window);
    let disposed = false;
    let loading = false;

    // An empty response should leave no sponsor header or blank card.
    const size = new ResizeObserver(() => setFilled(slot.offsetHeight > 0));
    size.observe(slot);

    const eligible = () => !disposed && !served.current && slot.isConnected && near &&
      !document.hidden && (!gate || gate.getAttribute("data-age-confirmed") === "true");

    async function serve() {
      if (loading || !eligible()) return;
      loading = true;
      try {
        await loadProvider();
        if (!eligible()) return;
        served.current = true;
        const provider = window as Window & {AdProvider?: Array<{serve: object}>};
        (provider.AdProvider = provider.AdProvider || []).push({serve: {}});
      } catch {
        if (!disposed) setClosed(true);
      } finally {
        loading = false;
      }
    }

    const visibility = near ? null : new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      void serve();
    }, {rootMargin: "200px 0px"});
    visibility?.observe(slot);
    const age = gate ? new MutationObserver(serve) : null;
    if (gate) age?.observe(gate, {attributes: true, attributeFilter: ["data-age-confirmed"]});
    document.addEventListener("visibilitychange", serve);
    void serve();
    return () => {
      disposed = true;
      size.disconnect();
      visibility?.disconnect();
      age?.disconnect();
      document.removeEventListener("visibilitychange", serve);
    };
  }, [closed]);

  if (closed) return null;
  return (
    <aside aria-label="Sponsored recommendations" className="w-full min-w-0 overflow-hidden">
      {filled && (
        <div className="mb-2 mt-6 flex min-h-11 items-center justify-between gap-2 border-t border-white/10 pt-3">
          <span className="text-xs font-medium uppercase tracking-wider text-white/65">Sponsored</span>
          <AdDismissButton label="Close sponsored recommendations" onClick={() => setClosed(true)} />
        </div>
      )}
      <div ref={host} className="w-full min-w-0 [&_iframe]:max-w-full [&_img]:max-w-full">
        <ins className="eas6a97888e20" data-zoneid="6147054" data-keywords="keywords"
          data-sub="123450000" data-block-ad-types="0" data-ex-av="name"
          style={{display: "block", maxWidth: "100%"}} />
      </div>
    </aside>
  );
}
