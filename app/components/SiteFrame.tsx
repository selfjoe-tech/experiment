"use client";
import {ReferralConsent} from "@/app/components/Rewards";
import {useAdFree} from "./RewardSession";

import { useParams, usePathname } from "next/navigation";
import type { ReactNode } from "react";
import AdDocumentNavigation from "@/app/components/ads/AdDocumentNavigation";
import AdultAgeGate from "@/app/components/age/AdultAgeGate";
import {PublicMode} from "./seo/PublicMode";
import AdBlockGate from "@/app/components/ads/AdBlockGate";
import VideoMenuGuard from "@/app/components/VideoMenuGuard";
import PwaProvider from "@/app/components/pwa/PwaProvider";
import ActivityProvider from "@/app/components/activity/ActivityProvider";
import StoryProvider from "@/app/components/stories/StoryProvider";

// Only these public information pages contain no adult media or ad placements.
const publicInfo = new Set(["/about", "/terms", "/privacy", "/cookies", "/copyright"]);

export default function SiteFrame({children,verifiedCrawler}:{children:ReactNode;verifiedCrawler:boolean}) {
  const adFree=useAdFree();
  const path = usePathname();
  const params = useParams();
  const discoverable = /^\/search(?:\/[a-z0-9-]+\/[a-z0-9-]+)?$/.test(path) || /^\/(?:watch\/(?:[a-z0-9]+-)*\d+|image\/\d+|trending(?:\/(?:daily|weekly|monthly))?|creators|videos|images|reels|download|monetization|explore\/(?:videos|images|creators|niches)(?:\/[\w-]+)?)?$/.test(path)
    || (typeof params?.username==="string" && path==="/"+params.username);
  const preview=discoverable?<PublicMode.Provider value={true}>{children}</PublicMode.Provider>:null;
  if(verifiedCrawler && preview)return preview;
  if (path === "/admin" || path.startsWith("/admin/")) return <>{children}</>;
  if (publicInfo.has(path.replace(/\/$/, ""))) return <>{children}</>;
  // Keep pasted post links and import previews outside third-party ad scripts.
  if (path.replace(/\/$/, "") === "/upload/import/x") return <AdultAgeGate>{children}</AdultAgeGate>;
  if (path.startsWith("/auth/")) return <AdultAgeGate>{children}</AdultAgeGate>;
  return <>
        <VideoMenuGuard />
        <PwaProvider>
        <AdultAgeGate>
          <AdBlockGate preview={preview}>
            {!adFree&&<AdDocumentNavigation />}
            <ReferralConsent/>
            <ActivityProvider><StoryProvider>{children}</StoryProvider></ActivityProvider>
          </AdBlockGate>
        </AdultAgeGate>
        </PwaProvider>
  </>;
}

