"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import AdDismissButton from "./AdDismissButton";

/** Reserved inventory only; no ad network request until a real zone exists. */
export default function BottomAdBanner() {
  const pathname = usePathname();
  return <BannerPlacement key={pathname}/>;
}

function BannerPlacement() {
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <aside aria-label="Reserved bottom advertisement" data-feed-ad-slot="sitewide-bottom-banner"
      className="goongram-bottom-banner pointer-events-none fixed inset-x-0 z-[39] flex justify-center px-2 lg:px-4">
      <div className="pointer-events-auto flex h-[64px] w-full max-w-[728px] items-center gap-2 rounded-t-xl border border-white/15 bg-[#111216] px-2 shadow-xl sm:h-[76px] sm:px-3">
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 self-stretch py-2 text-center">
          <span className="text-[9px] uppercase tracking-widest text-white/45">Advertisement</span>
          <span className="text-xs text-white/40">Reserved advertising space</span>
        </div>
        <AdDismissButton label="Close bottom advertisement" onClick={() => setClosed(true)}/>
      </div>
    </aside>
  );
}
