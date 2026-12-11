/**
 * Reserve a finite pool of in-feed advertising positions. These are inert
 * placeholders: no ad network requests, impression tracking or vendor IDs.
 * A real placement should be initialized in its final visible position
 * using the network's supported integration.
 */
export const HOME_AD_SLOT_LIMIT = 15;
export const HOME_VIDEOS_PER_AD = 3;
export const HOME_AD_SLOTS = Array.from(
  { length: HOME_AD_SLOT_LIMIT },
  (_, index) => `home-in-feed-${index + 1}`
);

export default function HomeFeedAdPlaceholder({ slot }: { slot: string }) {
  return (
    <aside
      aria-label="Reserved advertisement placement"
      data-feed-ad-slot={slot}
      className="my-3 rounded-lg border border-white/10 bg-[#111216] px-3 py-3"
    >
      <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-white/50">
        Advertisement
      </div>
      <div className="flex min-h-[100px] items-center justify-center rounded-md border border-dashed border-white/10 bg-white/[.025] text-xs text-white/35">
        Reserved advertising space
      </div>
    </aside>
  );
}
