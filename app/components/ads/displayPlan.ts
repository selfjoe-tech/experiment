export const zones = {
  primary: "6147670",
  secondary: "6147672",
  explore: "6147674",
  card: "6147676",
  watchLandscape: "6149582",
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

// Pre-roll after each three distinct active videos, before videos 4, 7, 10, ...
export function homeBreakDue(videoNumber: number) {
  return videoNumber > 1 && (videoNumber - 1) % 3 === 0;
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
