"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import AdDocumentNavigation from "@/app/components/ads/AdDocumentNavigation";
import AdultAgeGate from "@/app/components/age/AdultAgeGate";
import AdBlockGate from "@/app/components/ads/AdBlockGate";
import VideoMenuGuard from "@/app/components/VideoMenuGuard";
import PwaProvider from "@/app/components/pwa/PwaProvider";
import ActivityProvider from "@/app/components/activity/ActivityProvider";
import StoryProvider from "@/app/components/stories/StoryProvider";

// Only these public information pages contain no adult media or ad placements.
const publicInfo = new Set(["/about", "/terms", "/privacy", "/cookies", "/copyright"]);

export default function SiteFrame({children}:{children:ReactNode}) {
  const path = usePathname();
  if (path === "/admin" || path.startsWith("/admin/")) return <>{children}</>;
  if (publicInfo.has(path.replace(/\/$/, ""))) return <>{children}</>;
  // Keep the local archive picker and bookmark list outside third-party ad scripts.
  if (path.replace(/\/$/, "") === "/upload/import/x") return <AdultAgeGate>{children}</AdultAgeGate>;
  if (path.startsWith("/auth/")) return <AdultAgeGate>{children}</AdultAgeGate>;
  return <>
        <VideoMenuGuard />
        <PwaProvider>
        <AdultAgeGate>
          <AdBlockGate>
            <AdDocumentNavigation />
            <ActivityProvider><StoryProvider>{children}</StoryProvider></ActivityProvider>
          </AdBlockGate>
        </AdultAgeGate>
        </PwaProvider>
  </>;
}

