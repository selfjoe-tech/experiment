import type {AdPlayback} from "./watchAdSlot";

// A feed visit owns the counters and any interrupted pre-rolls.
export function createFeedAdSchedule(due: (position: number) => boolean = position => position % 3 === 0) {
  const visited = new Set<string>();
  let position = 0;
  let cursor = 0;
  let latest: string | undefined;
  const pending = new Map<string, AdPlayback>();
  // A tall Home viewport can have multiple visible videos. Serialize their ads.
  const queue = new Set<() => void>();
  function enqueue(start: () => () => void) {
    let dispose: (() => void) | undefined;
    const run = () => { dispose = start(); };
    queue.add(run);
    if (queue.size === 1) run();
    return () => {
      const first = queue.values().next().value === run;
      queue.delete(run);
      dispose?.();
      if (first) queue.values().next().value?.();
    };
  }
  function take(key: string, ordinal = 0) {
    if (visited.has(key)) return false;
    visited.add(key);
    // A fast swipe can skip activation of a preceding card. Advance over
    // those video positions, but never stack missed ads on a single video.
    const next = Math.max(position + 1, ordinal);
    let steps = next - position;
    position = next;
    while (steps-- > 0) {
      if (due(++cursor)) {
        latest = key;
        return true;
      }
    }
    return false;
  }

  return {
    enqueue, take: (key: string) => take(key),
    has: (key: string) => visited.has(key),
    needsCheck: (key: string) => !visited.has(key) || pending.has(key),
    reserve(key: string, offerBreak?: (key: string, position: number) => boolean, ordinal = 0) {
      const saved = pending.get(key);
      if (saved) return saved;
      if (!take(key, ordinal) || offerBreak?.(key, position)) return null;
      const playback: AdPlayback = {};
      pending.set(key, playback);
      return playback;
    },
    complete(key: string, shown = true) {
      if (!pending.delete(key)) return;
      // An empty response, failed start or interrupted load is not an impression.
      // Carry that break forward once, without retrying the same post.
      if (!shown && latest === key) cursor--;
    },
  };
}
export type FeedAdSchedule = ReturnType<typeof createFeedAdSchedule>;
