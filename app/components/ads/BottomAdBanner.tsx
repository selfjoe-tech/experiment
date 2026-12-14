"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import AdDismissButton from "./AdDismissButton";
import JuicyBanner from "./JuicyBanner";
import { BOTTOM_AD_ZONE } from "./feedAdZones";

export default function BottomAdBanner() {
  const pathname = usePathname();
  const [closedPath, setClosedPath] = useState<string | null>(null);
  const closed = closedPath === pathname;
  if (pathname === "/app") return null;
  // Preserve the same vendor node on client-side routes; a new document
  // naturally receives a fresh zone. Closing never initiates a new request.
  return (
    <aside aria-label="Bottom advertisement" data-feed-ad-slot="sitewide-bottom-banner" data-banner-open={!closed}
      className={`goongram-bottom-banner pointer-events-none fixed inset-x-0 z-[39] justify-center px-2 lg:px-4 ${closed ? "hidden" : "flex"}`}>
      <div className="pointer-events-auto flex items-start gap-2 rounded-t-xl border border-white/15 bg-[#111216] p-2 shadow-xl">
        <div className="w-[133px] shrink-0">
          <span className="mb-1 block text-center text-[9px] uppercase tracking-widest text-white/45">Advertisement</span>
          <JuicyBanner zone={BOTTOM_AD_ZONE} width={133} height={151} enabled={!closed}/>
        </div>
        <AdDismissButton label="Close bottom advertisement" onClick={() => setClosedPath(pathname)}/>
      </div>
    </aside>
  );
}
