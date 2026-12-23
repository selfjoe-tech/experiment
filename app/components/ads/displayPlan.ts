export const zones = {
  primary: "6147670",
  secondary: "6147672",
  explore: "6147674",
  card: "6147676",
  recommendations: "6147054",
} as const;

export type DisplayZone = typeof zones[keyof typeof zones];
export const CARD_INTERVAL = 5;

// Preserve each media index even when images and sponsored cards share the grid.
export function withFeedCards<T>(items: T[], isVideo: (item: T) => boolean, previous = 0) {
  let count = previous;
  return items.map((item, index) => ({
    item, index, showCard: isVideo(item) && ++count % CARD_INTERVAL === 0,
  }));
}

// Leave the first video after a sponsored card uninterrupted.
export function homeBreakDue(position: number) {
  const step = position % CARD_INTERVAL;
  return step === 2 || step === 4 || step === 0;
}
