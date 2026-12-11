import JuicyBanner from "./JuicyBanner";
import { FEED_AD_ZONES, zoneForFeedSlot } from "./feedAdZones";

export const REEL_AD_LIMIT = FEED_AD_ZONES.length;
export const REELS_PER_AD = 3;
export const REEL_AD_SLOTS = Array.from(
  { length: REEL_AD_LIMIT },
  (_, index) => `reels-in-feed-${index + 1}`
);

export default function ReelAdPlaceholder({ slot, enabled = true }: { slot: string; enabled?: boolean }) {
  const zone = zoneForFeedSlot(slot);
  if (zone === undefined) return null;
  return (
    <aside aria-label="Sponsored Reel" data-feed-ad-slot={slot}
      className="flex h-full w-full min-w-0 flex-col items-center justify-center bg-[#0b0d10] px-3 pb-[calc(145px+env(safe-area-inset-bottom))] pt-24 text-white lg:pb-24 lg:pt-12">
      <div className="flex min-h-[180px] w-full max-w-[640px] min-w-0 flex-col items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#15161a] p-3 text-center">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-white/50">Sponsored</span>
        <JuicyBanner zone={zone} width={600} height={62} enabled={enabled}/>
        <span className="text-xs text-white/35">Scroll to continue</span>
      </div>
    </aside>
  );
}
