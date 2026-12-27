"use client";
import {useAdFree} from "../RewardSession";

import { useEffect, useRef, useState } from "react";
import AdDismissButton from "./AdDismissButton";

import {AD_SCRIPT_URL} from "../../../lib/adAccess";
import {zones, type DisplayZone} from "./displayPlan";
let providerReady: Promise<void> | undefined;

// One asynchronous loader per document, shared by all placements.
export function loadProvider() {
  return providerReady ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.type = "application/javascript";
    script.src = AD_SCRIPT_URL;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      providerReady = undefined;
      reject(new Error("Display provider unavailable"));
    };
    document.head.append(script);
  });
}

// Expose only the eligible placement to the provider's document-wide scan.
export function servePlacement(slot: HTMLElement, zone: string, className: string) {
  const ins = document.createElement("ins");
  ins.className = className;
  Object.assign(ins.dataset, {
    zoneid: zone, keywords: "keywords", sub: "123450000", blockAdTypes: "0", exAv: "name",
  });
  ins.style.cssText = "display:block;max-width:100%";
  slot.append(ins);
  const provider = window as Window & {AdProvider?: Array<{serve: object}>};
  (provider.AdProvider = provider.AdProvider || []).push({serve: {}});
}

type Props = {
  zone: DisplayZone;
  tile?: boolean;
  onDismiss?: () => void;
};

export default function ExoDisplayAd({zone, tile = false, onDismiss}: Props) {
  if(useAdFree())return null;
  return <Placement zone={zone} tile={tile} onDismiss={onDismiss}/>;
}
function Placement({zone,tile,onDismiss}:Props){
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  const close = () => {
    setClosed(true);
    dismiss.current?.();
  };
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

    let timeout: number | undefined;
    // An empty response should leave no sponsor header or blank card.
    const size = new ResizeObserver(() => {
      const visible = slot.offsetHeight > 0;
      if (visible) window.clearTimeout(timeout);
      setFilled(visible);
    });
    size.observe(slot);

    const eligible = () => !disposed && !served.current && slot.isConnected && near &&
      !document.hidden && (!gate || gate.getAttribute("data-age-confirmed") === "true");

    const serve = async () => {
      if (loading || !eligible()) return;
      loading = true;
      try {
        // Never strand the viewer on an empty swipeable Reel.
        if (dismiss.current) timeout = window.setTimeout(() => {
          if (!disposed && !slot.offsetHeight) close();
        }, 4500);
        await loadProvider();
        if (!eligible()) {
          window.clearTimeout(timeout);
          return;
        }
        // A global serve command can scan all matching ins elements. Only expose
        // the eligible slot, leaving offscreen and age-gated slots empty.
        served.current = true;
        servePlacement(slot, zone, zone === zones.recommendations ? "eas6a97888e20" : "eas6a97888e2");
      } catch {
        if (!disposed) close();
      } finally {
        loading = false;
      }
    };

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
      window.clearTimeout(timeout);
      size.disconnect();
      visibility?.disconnect();
      age?.disconnect();
      document.removeEventListener("visibilitychange", serve);
    };
  }, [closed, zone]);

  if (closed) return null;
  const recommendation = zone === zones.recommendations;
  const label = recommendation ? "Sponsored recommendations" : "Sponsored";
  return (
    <aside aria-label={label} data-display-zone={zone} data-display-filled={filled || undefined}
      className={zone===zones.watchLandscape?"w-full min-w-0 overflow-x-auto text-white "+(filled?"my-3":""):tile ? "relative flex h-full w-full items-center justify-center overflow-hidden bg-[#18191e]"
        : "w-full min-w-0 overflow-hidden text-white" + (filled && !recommendation ? " my-2 rounded-xl border border-white/10 bg-[#111216] p-2" : "")}>
      {filled && (
        <div className={tile ? "absolute inset-x-1 top-1 z-10 flex items-start justify-between"
          : "mb-2 flex min-h-10 items-center justify-between gap-2" + (recommendation ? " mt-6 border-t border-white/10 pt-3" : "")}>
          <span className="rounded bg-black/65 px-1.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white/80">Sponsored</span>
          <AdDismissButton label={"Close " + label.toLowerCase()} onClick={close} />
        </div>
      )}
      <div ref={host} className="w-full min-w-0 text-center [&_iframe]:max-w-full [&_img]:max-w-full" />
    </aside>
  );
}
