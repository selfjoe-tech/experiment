import JuicyBanner from "./JuicyBanner";
import { FEED_AD_ZONES, zoneForFeedSlot } from "./feedAdZones";

export const HOME_AD_SLOT_LIMIT = FEED_AD_ZONES.length;
export const HOME_POSTS_PER_AD = 3;
export const HOME_AD_SLOTS = Array.from(
  { length: HOME_AD_SLOT_LIMIT },
  (_, index) => `home-in-feed-${index + 1}`
);

export default function HomeFeedAdPlaceholder({ slot, enabled = true }: { slot: string; enabled?: boolean }) {
  const zone = zoneForFeedSlot(slot);
  if (zone === undefined) return null;
  return (
    <aside aria-label="Advertisement" data-feed-ad-slot={slot}
      className="my-3 rounded-lg border border-white/10 bg-[#111216] px-2 py-3">
      <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-white/50">Advertisement</div>
      <div className="w-full min-w-0">
        <JuicyBanner zone={zone} width={600} height={62} enabled={enabled}/>
      </div>
      {!enabled && <span className="block text-center text-xs text-white/35">Reserved advertising space</span>}
    </aside>
  );
}
