export const FEED_AD_ZONES = [
  1139629, 1139630, 1139631, 1139634, 1139635,
  1139636, 1139637, 1139638, 1139639, 1139640,
  1139641, 1139642, 1139643, 1139644, 1139646,
] as const;

export const BOTTOM_AD_ZONE = 1139649;

export function zoneForFeedSlot(slot: string): number | undefined {
  const match = /^(?:home|reels)-in-feed-(\d+)$/.exec(slot);
  if (!match) return undefined;
  return FEED_AD_ZONES[Number(match[1]) - 1];
}
