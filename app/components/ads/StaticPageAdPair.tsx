import ExoDisplayAd from "./ExoDisplayAd";
import {zones} from "./displayPlan";

export default function StaticPageAdPair({compactOnMobile = false}: {compactOnMobile?: boolean}) {
  return (
    <div className={`flex w-full min-w-0 snap-x snap-mandatory items-start gap-2 overflow-x-auto overscroll-x-contain [scrollbar-width:thin] [&>aside]:snap-center [&>aside]:shrink-0 lg:grid lg:grid-cols-[repeat(auto-fit,minmax(min(100%,310px),1fr))] ${compactOnMobile ? "[&>aside]:my-0" : "sm:[&>aside]:w-[calc(50%-4px)] lg:[&>aside]:w-full"}`}>
      <ExoDisplayAd zone={zones.primary} />
      <ExoDisplayAd zone={zones.secondary} />
    </div>
  );
}
