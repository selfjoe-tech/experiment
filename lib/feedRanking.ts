/** Lightweight, bounded-pool recommendation ranker. No external service. */
export type RankingRow = {
  id: number | string;
  like_count?: number | null;
  view_count?: number | null;
  created_at?: string | null;
  owner_id?: string | null;
  owner?: unknown;
  tags?: string[] | null;
  storage_path?: string | null;
};

export type Affinity = { tags?: string[]; creators?: string[] };

const DAY = 86400000;
const count = (n: unknown) => Math.max(0, Number(n) || 0);

function creator(row: RankingRow): string {
  const owner = (Array.isArray(row.owner) ? row.owner[0] : row.owner) as { id?: string } | null;
  return row.owner_id || owner?.id || "";
}

export const FRESH_DAYS = 7;
export type FeedMix = { offset?: number; mixSeed?: number };

// One random slot per 20 organic posts, stable across differently sized pages.
// Shift the slot in subsequent groups so the pattern does not repeat.
export function trendingSlot(position: number, seed: number) {
  const group = Math.floor(position / 20);
  const fraction = (seed + group * 0.61803398875) % 1;
  return position % 20 === Math.floor(fraction * 20);
}

export function trendScore(row: RankingRow, age: number) {
  // Approximate momentum from lifetime engagement per day since upload.
  return (count(row.like_count) * 5 + count(row.view_count)) / Math.max(1, age);
}

export function mixPool<T extends {age: number; trend: number}>(pool: T[], trending: boolean) {
  if (trending) {
    const older = pool.filter(p => p.age > FRESH_DAYS && p.trend > 0)
      .sort((a,b) => b.trend - a.trend);
    if (older.length) return {items: older.slice(0, Math.ceil(older.length / 4)), trending: true};
  }
  const week = pool.filter(p => p.age <= FRESH_DAYS);
  if (week.length) return {items: week, trending: false};
  // When the week runs out, expand from the newest remaining upload.
  const youngest = pool.reduce((n,p) => Math.min(n,p.age), Infinity);
  return {items: pool.filter(p => p.age <= youngest + FRESH_DAYS), trending: false};
}

export function rankFeed<T extends RankingRow>(
  candidates: T[], limit: number, affinity: Affinity = {},
  random: () => number = Math.random, now = Date.now(), mix: FeedMix = {}
): T[] {
  const unique = new Map<string, T>();
  for (const row of candidates) {
    if (row.storage_path) unique.set(String(row.id), row);
  }
  const tags = new Set(affinity.tags ?? []);
  const creators = new Set(affinity.creators ?? []);
  const pool = [...unique.values()].map(row => {
    const likes = count(row.like_count);
    const views = count(row.view_count);
    const date = Date.parse(row.created_at ?? "");
    const age = Number.isFinite(date) ? Math.max(0, (now - date) / DAY) : 365;
    const rate = (likes + 3) / (Math.max(views, likes) + 100);
    const relevance = (row.tags ?? []).some(tag => tags.has(tag)) ? 0.8 : 0;
    const follow = creators.has(creator(row)) ? 0.65 : 0;
    const score = 0.8 * Math.log1p(likes) + 0.18 * Math.log1p(views)
      + 3 * Math.sqrt(rate) + 4 * Math.exp(-age / 3) + relevance + follow;
    return { row, age, score, trend: trendScore(row, age) };
  });
  const size = Math.min(Math.max(0, Math.floor(limit)), pool.length);
  const seed = mix.mixSeed ?? random();
  const selected: T[] = [];
  const ownerCounts = new Map<string, number>();
  for (let i = 0; i < size; i++) {
    const {items, trending} = mixPool(pool, trendingSlot((mix.offset ?? 0) + i, seed));
    let eligible = items;
    const newest = eligible.filter(p => p.age <= 2);
    if (newest.length) eligible = newest;
    const last = selected.length ? creator(selected[selected.length - 1]) : "";
    const diverse = eligible.filter(p => !last || creator(p.row) !== last);
    if (diverse.length) eligible = diverse;
    const weights = eligible.map(p => {
      const diversity = 1 / (1 + (ownerCounts.get(creator(p.row)) ?? 0));
      const weight = trending ? 1 + Math.log1p(p.trend)
        : (1 + 3 * Math.exp(-p.age / 0.6)) * (1 + 0.1 * p.score);
      return weight * diversity;
    });
    let threshold = random() * weights.reduce((a, b) => a + b, 0);
    let index = 0;
    for (; index < weights.length - 1; index++) {
      threshold -= weights[index];
      if (threshold < 0) break;
    }
    const chosen = eligible[index];
    selected.push(chosen.row);
    const key = creator(chosen.row);
    ownerCounts.set(key, (ownerCounts.get(key) ?? 0) + 1);
    pool.splice(pool.indexOf(chosen), 1);
  }
  return selected;
}
