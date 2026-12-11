/** Inert, full-height sponsored slide. Do not request ads in unused slots. */
export const REEL_AD_LIMIT = 15;
export const REELS_PER_AD = 3;
export const REEL_AD_SLOTS = Array.from(
  { length: REEL_AD_LIMIT },
  (_, index) => `reels-in-feed-${index + 1}`
);

export default function ReelAdPlaceholder({ slot }: { slot: string }) {
  return (
    <aside aria-label="Reserved sponsored Reel" data-feed-ad-slot={slot}
      className="flex h-full w-full flex-col items-center justify-center bg-[#0b0d10] px-4 pb-[calc(145px+env(safe-area-inset-bottom))] pt-24 text-white lg:pb-24 lg:pt-12">
      <div className="flex min-h-[180px] w-full max-w-[430px] flex-col items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#15161a] p-6 text-center">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-white/50">Sponsored</span>
        <span className="text-sm text-white/50">Reserved advertising space</span>
        <span className="text-xs text-white/35">Scroll to continue</span>
      </div>
    </aside>
  );
}
