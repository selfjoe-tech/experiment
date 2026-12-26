export const zones = {
  primary: "6147670",
  secondary: "6147672",
  explore: "6147674",
  card: "6147676",
  watchLandscape: "6149582",
  recommendations: "6147054",
} as const;

// Standalone ads require a separate Outstream zone. Never use an in-stream
// or Reels tag where there is no matching creator video.
const configured = process.env.NEXT_PUBLIC_EXO_OUTSTREAM_ZONE?.trim();
export const outstreamZone = configured && /^[1-9]\d{4,11}$/.test(configured)
  ? configured as `${number}` : null;
export type DisplayZone = typeof zones[keyof typeof zones] | NonNullable<typeof outstreamZone>;
export const CARD_INTERVAL = 5;

// Preserve each media index even when images and sponsored cards share the grid.
export function withFeedCards<T>(items: T[], isVideo: (item: T) => boolean, previous = 0) {
  let count = previous;
  return items.map((item, index) => ({
    item, index, showCard: isVideo(item) && ++count % CARD_INTERVAL === 0,
  }));
}

// A pre-roll before post 3, 5, 7... follows two organic posts each time.
export function homeBreakDue(position: number) {
  return position > 1 && position % 2 === 1;
}

// Count each Home post once, even when a carousel has several slides.
export function homeDisplaySlot(type: "image" | "carousel" | "video", position: number) {
  if (type === "image" && homeBreakDue(position)) return outstreamZone ? "outstream" : "inline";
  // Keep the display card on odd boundaries only. The even ones lead to video.
  return position % CARD_INTERVAL === 0 && position % 2 === 1 ? "between" : null;
}

type ExploreCell<T> =
  | {type: "organic"; id: string; media: T; index: number}
  | {type: "card"; id: string};

export function exploreCells<T extends {id: string}>(
  items: T[], tab: string, dismissed: ReadonlySet<string>,
) {
  const cells: ExploreCell<T>[] = [];
  items.forEach((media, index) => {
    const key = tab + "-" + media.id;
    cells.push({type:"organic", id:key, media, index});
    const id = "card-" + key;
    if ((index + 1) % CARD_INTERVAL === 0 && !dismissed.has(id)) {
      cells.push({type:"card", id});
    }
  });
  return cells;
}
