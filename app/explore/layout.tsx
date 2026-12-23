"use client";
import {Interactive} from "@/app/components/seo/PublicMode";


import DesktopShell from "@/app/components/feed/layout/DesktopShell";
import MobileChrome from "@/app/components/feed/layout/MobileChrome";

export default function ExploreLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0b0d10] text-white">
      <Interactive><DesktopShell /><MobileChrome /></Interactive>
      {children}
    </div>
  );
}
