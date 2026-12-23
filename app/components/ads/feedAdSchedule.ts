import type {AdPlayback} from "./watchAdSlot";

// A feed visit owns the counters and any interrupted pre-rolls.
export function createFeedAdSchedule(due: (position: number) => boolean = position => position % 3 === 0) {
  const visited = new Set<string>();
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
  function take(key: string) {
    if (visited.has(key)) return false;
    visited.add(key);
    return due(visited.size);
  }

  return {
    enqueue, take,
    has: (key: string) => visited.has(key),
    needsCheck: (key: string) => !visited.has(key) || pending.has(key),
    reserve(key: string, offerBreak?: (key: string, position: number) => boolean) {
      const saved = pending.get(key);
      if (saved) return saved;
      if (!take(key) || offerBreak?.(key, visited.size)) return null;
      const playback: AdPlayback = {};
      pending.set(key, playback);
      return playback;
    },
    complete(key: string) { pending.delete(key); },
  };
}
export type FeedAdSchedule = ReturnType<typeof createFeedAdSchedule>;
