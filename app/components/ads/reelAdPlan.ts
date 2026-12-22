export const REEL_INTERVAL = 8;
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
      if (position % REEL_INTERVAL || now() - lastPause < 30000) return "none";
      // Use the creator ordinal so skips, replays and empty responses never
      // shift a placement. Only the odd breaks may insert a swipeable item.
      const isVerticalTurn = (position / REEL_INTERVAL) % 2 === 1;
      if (!isVerticalTurn || organicCount < MIN_VERTICAL_FEED) return "preroll";
      return hasNext ? "vertical" : "none";
    },
  };
}
