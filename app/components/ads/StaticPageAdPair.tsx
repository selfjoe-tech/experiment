
"use client";

import { useState, useRef } from "react";
import JuicyBanner from "@/app/components/ads/JuicyBanner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import AdDismissButton from "@/app/components/ads/AdDismissButton";
import SitewideAd from "@/app/components/ads/SitewideAd";

/**
 * Four existing JuicyAds publisher zones.
 * Original 308×2592 dimensions are preserved.
 *
 * Request each unique zone only when its placement is visible. Every placement stays mounted once per page. The visible close button
 * dismisses this group without reloading ads or removing home-only links.
 */

type Zone = {
  key: string;
  id: 1130835 | 1130836 | 1130843 | 1130846;
  title: string;
};

const ZONES: readonly Zone[] = [
  { key: "desktop", id: 1130835, title: "Desktop ad" },
  { key: "mobile", id: 1130836, title: "Mobile ad" },
  {
    key: "desktop-footer",
    id: 1130843,
    title: "Desktop footer ad",
  },
  {
    key: "mobile-footer",
    id: 1130846,
    title: "Mobile footer ad",
  },
];

declare global {
  interface Window {
    adsbyjuicy?: Array<{ adzone: number }>;
  }
}

function StaticAd({
  zone,
  compactOnMobile,
}: {
  zone: Zone;
  compactOnMobile: boolean;
}) {
  return (
    <section
      aria-label={zone.title}
      data-publisher-zone={zone.id}
      className={`shrink-0 snap-start overflow-hidden text-white ${compactOnMobile ? "w-[min(308px,calc(100vw-54px))] lg:w-[328px] lg:rounded-lg lg:border lg:border-white/10 lg:bg-[#111216] lg:p-2" : "w-[328px] rounded-lg border border-white/10 bg-[#111216] p-2"}`}
    >
      <div className={`mb-2 text-[10px] font-medium uppercase tracking-wider text-white/55 ${compactOnMobile ? "hidden lg:block" : ""}`}>
        Sponsored
      </div>

      <div
        className={`
          w-full overflow-x-auto overflow-y-auto
          overscroll-contain rounded-sm
          bg-white/[.025]
          ${
            compactOnMobile
              ? "h-[96px] lg:h-[300px]"
              : "h-[300px] sm:h-[360px]"
          }
        `}
      >
        <JuicyBanner zone={zone.id} width={308} height={2592} />
      </div>
    </section>
  );
}

export default function StaticPageAdPair({
  compactOnMobile = false,
}: {
  compactOnMobile?: boolean;
} = {}) {
  const [closed, setClosed] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const step = (direction: number) => {
    const row = track.current;
    if (!row || row.children.length < 2) return;
    const stride = row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().left;
    row.scrollBy({left:direction*stride,behavior:"smooth"});
  };
  const pathname = usePathname();
  const home = pathname === "/";
  const groupReels = pathname === "/reels" && compactOnMobile;

  // If no content is left on a non-home page, remove the ad section entirely.
  if (closed && !groupReels && !home) return null;

  return (
    <div className={home ? "lg:mb-4 lg:flex lg:flex-wrap lg:items-start lg:justify-center lg:gap-3" : "contents"}>
    <aside
      aria-label="Sponsored advertisements"
      className={`relative isolate z-0 ${closed && home ? "hidden" : ""} ${home ? "lg:flex-1 lg:basis-[328px] lg:[&_[data-publisher-zone]]:w-full lg:[&_[data-publisher-zone]>div]:overscroll-y-auto" : ""} w-full min-w-0 ${compactOnMobile ? "rounded-xl border border-white/15 bg-[#111216] p-2 shadow-xl lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none" : ""} ${closed && groupReels ? "hidden lg:block" : ""}`}
    >
      {!closed && (
        <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
          {home && <div className="hidden items-center gap-2 lg:flex">
            <span className="mr-1 text-sm font-semibold">Sponsored</span>
            <button type="button" aria-label="Previous ad group" onClick={()=>step(-1)} className="grid h-9 w-9 place-items-center rounded-full border border-white/15 hover:bg-white/10"><ChevronLeft size={17}/></button>
            <button type="button" aria-label="Next ad group" onClick={()=>step(1)} className="grid h-9 w-9 place-items-center rounded-full border border-white/15 hover:bg-white/10"><ChevronRight size={17}/></button>
          </div>}
          <AdDismissButton onClick={() => setClosed(true)} label="Close all advertisements"/>
        </div>
      )}
      {(!closed || groupReels) && (
        <div ref={track} className={`flex w-full flex-nowrap items-stretch gap-3 overflow-x-auto overscroll-x-contain pb-3 snap-x snap-mandatory [scrollbar-width:thin] ${compactOnMobile ? "rounded-md bg-black/20 lg:rounded-none lg:bg-transparent" : ""} ${closed ? "hidden lg:contents" : ""}`}>
          {groupReels && <SitewideAd reelsGroup/>}
          {!closed && ZONES.map(zone => (
            <StaticAd key={zone.key} zone={zone} compactOnMobile={compactOnMobile}/>
          ))}
        </div>
      )}

    </aside>
      {home && <SitewideAd homeRail />}
    </div>
  );
}
