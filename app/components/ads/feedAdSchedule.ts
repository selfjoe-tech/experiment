// Each mounted feed owns one independent schedule across its tabs and pages.
export function createFeedAdSchedule() {
  const visited = new Set<string>();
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
  return {
    enqueue,
    has: (key: string) => visited.has(key),
    take(key: string) {
      if (visited.has(key)) return false;
      visited.add(key);
      // Reserve the position before requesting VAST. A miss on 3 must not
      // cause a retry on 4, or on a replay of 3.
      return visited.size % 3 === 0;
    },
  };
}
export type FeedAdSchedule = ReturnType<typeof createFeedAdSchedule>;
