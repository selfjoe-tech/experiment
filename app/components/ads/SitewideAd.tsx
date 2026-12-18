
"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import AdDismissButton from "@/app/components/ads/AdDismissButton";

const ZONE = 1130842;

declare global {
  interface Window {
    adsbyjuicy?: Array<{ adzone: number }>;
  }
}

export default function SitewideAd({ reelsGroup = false, homeRail = false }: { reelsGroup?: boolean; homeRail?: boolean } = {}) {
  const pathname = usePathname();
  if ((pathname === "/") !== homeRail || pathname === "/app" || (pathname === "/reels") !== reelsGroup) return null;
  return <SitewidePlacement key={pathname === "/" ? "home" : "standard"} reelsGroup={reelsGroup} homeRail={homeRail}/>;
}

function SitewidePlacement({ reelsGroup, homeRail }: { reelsGroup: boolean; homeRail: boolean }) {
  const requested = useRef(false);
  const [closed, setClosed] = useState(false);


  useEffect(() => {
    if (requested.current) return;

    requested.current = true;

    try {
      (window.adsbyjuicy = window.adsbyjuicy || []).push({
        adzone: ZONE,
      });

      if (
        new URLSearchParams(window.location.search).has("adsDebug")
      ) {
        console.info(
          "[Goon Gram ads] queued sitewide zone",
          ZONE
        );
      }
    } catch (error) {
      requested.current = false;

      console.warn(
        "[Goon Gram ads] unable to queue sitewide placement",
        error
      );
    }
  }, []);

  // Dismiss immediately in production and development.
  if (closed) {
    return null;
  }

  return (
    <aside
      aria-label="Sponsored advertisement"
      className={reelsGroup
        ? "relative w-[125px] shrink-0 snap-start overflow-y-auto rounded-sm bg-white/[.025] text-white h-[96px] lg:pointer-events-none lg:fixed lg:top-4 lg:right-4 lg:z-[45] lg:h-auto lg:w-[137px] lg:overflow-hidden lg:rounded-lg lg:border lg:border-white/10 lg:bg-[#101115] lg:p-[5px] lg:shadow-lg"
        : homeRail ? "pointer-events-none fixed isolate right-2 top-[68px] z-[45] w-[137px] overflow-hidden rounded-lg border border-white/10 bg-[#101115] p-[5px] shadow-lg lg:static lg:z-auto lg:shrink-0 lg:shadow-none" : "pointer-events-none fixed isolate right-2 top-[68px] z-[45] w-[137px] overflow-hidden rounded-lg border border-white/10 bg-[#101115] p-[5px] shadow-lg lg:right-4 lg:top-4"}
    >
      <div className={`relative min-h-11 items-center justify-between gap-1 pb-1 ${reelsGroup ? "hidden lg:flex" : "flex"}`}>
        <span className="text-[9px] font-medium uppercase tracking-wide text-white/50">Sponsored</span>
        <AdDismissButton onClick={() => setClosed(true)} label="Close floating advertisement"/>
      </div>

      <ins
        id={String(ZONE)}
        data-width="125"
        data-height="137"
        className="pointer-events-auto block"
        style={{
          width: 125,
          height: 137,
        }}
      />
    </aside>
  );
}
