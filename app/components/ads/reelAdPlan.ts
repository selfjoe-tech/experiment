// Long feeds insert a swipeable video after every pair. Short feeds
// use an in-stream ad before the next creator in the same gap.
export const reelBreakDue = (position: number) => position >= 2;
export const MIN_VERTICAL_FEED = 20;
const PAUSE_COOLDOWN = 5 * 60 * 1000;

export function createReelAdPlan(now = () => Date.now()) {
  let nextPause = 0;
  let lastPause = -Infinity;

  function shown() {
    nextPause = now() + PAUSE_COOLDOWN;
  }

  return {
    shown,
    tryPause() {
      if (now() < nextPause) return false;
      lastPause = now();
      shown();
      return true;
    },
    select(position: number, organicCount: number, hasNext: boolean) {
      // Never stack two formats on one break or interrupt right after a pause ad.
      if (!reelBreakDue(position) || now() - lastPause < 30000) return "none";
      if (organicCount < MIN_VERTICAL_FEED) return position % 2 === 1 ? "preroll" : "none";
      return position % 2 === 0 && hasNext ? "vertical" : "none";
    },
  };
}
