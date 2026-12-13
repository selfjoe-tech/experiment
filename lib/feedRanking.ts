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

export function rankFeed<T extends RankingRow>(
  candidates: T[], limit: number, affinity: Affinity = {},
  random: () => number = Math.random, now = Date.now()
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
      + 3 * Math.sqrt(rate) + 1.6 * Math.exp(-age / 14) + relevance + follow;
    return { row, age, views, score };
  });
  const slots: ("ranked" | "fresh" | "discover")[] = [];
  const size = Math.min(Math.max(0, Math.floor(limit)), pool.length);
  const fresh = Math.round(size * 0.3);
  const discover = Math.round(size * 0.2);
  for (let i = 0; i < size; i++) {
    slots.push(i < fresh ? "fresh" : i < fresh + discover ? "discover" : "ranked");
  }
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const selected: T[] = [];
  const ownerCounts = new Map<string, number>();
  for (const slot of slots) {
    let eligible = slot === "fresh" ? pool.filter(p => p.age <= 7) : pool;
    if (!eligible.length) eligible = pool;
    const last = selected.length ? creator(selected[selected.length - 1]) : "";
    const diverse = eligible.filter(p => !last || creator(p.row) !== last);
    if (diverse.length) eligible = diverse;
    const weights = eligible.map(p => {
      const diversity = 1 / (1 + (ownerCounts.get(creator(p.row)) ?? 0));
      const weight = slot === "discover" ? 1 + 2 / Math.sqrt(1 + p.views)
        : slot === "fresh" ? (1 + 2 * Math.exp(-p.age / 3)) * (1 + 0.1 * p.score)
        : Math.pow(1 + p.score, 2);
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
