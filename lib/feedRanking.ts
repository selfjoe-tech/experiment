/** Lightweight, bounded-pool recommendation ranker. No external service. */
export type RankingRow = {
  id: number | string;
  like_count?: number | null;
  view_count?: number | null;
  created_at?: string | null;
  owner_id?: string | null;
  owner?: unknown;
  media_type?: string | null;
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
export type FeedMix = {
  offset?: number;
  mixSeed?: number;
  recentIds?: readonly number[];
  previousCreator?: string;
  creatorCounts?: ReadonlyMap<string, number>;
};

type Slot = "fresh" | "popular" | "archive";

// Shuffle each half separately so even a short visit gets a mix. Recreate
// the same schedule across SSR and pages of 3, 6 or 7 organic posts.
export function feedSlot(position: number, seed: number): Slot {
  let state = (Math.floor(seed * 4294967296) ^ Math.imul(Math.floor(position / 10), 0x9e3779b1)) >>> 0;
  function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const extraFresh = next() < 0.5;
  const first = position % 10 < 5;
  const slots: Slot[] = ["fresh","fresh","popular","archive", first === extraFresh ? "fresh" : "popular"];
  // Advance to an independent shuffle for the second half.
  if (!first) for (let i=0; i<4; i++) next();
  for (let i=4; i>0; i--) {
    const j = Math.floor(next() * (i+1));
    [slots[i],slots[j]] = [slots[j],slots[i]];
  }
  return slots[position % 5];
}

type Interest = { relevance: number; watched?: number };

export function selectPosts<T extends RankingRow>(
  rows: T[], limit: number, mix: FeedMix, random: () => number, now: number,
  interest: (row: T, owner: string) => Interest, includePhotos = false
): T[] {
  const recent = new Map((mix.recentIds ?? []).map((id,i) => [id,i]));
  const pool = [...new Map(rows.map(row => [String(row.id),row])).values()].map(row => {
    const date = Date.parse(row.created_at ?? "");
    const age = Number.isFinite(date) ? Math.max(0,(now-date)/DAY) : 365;
    const owner = creator(row);
    const {relevance, watched = 0} = interest(row,owner);
    const likes = count(row.like_count), views = count(row.view_count);
    // Compress large lifetime totals and smooth the rate for small samples.
    const engagement = 0.32*Math.log1p(likes) + 0.08*Math.log1p(views)
      + 2*Math.sqrt((likes+3)/(Math.max(views,likes)+100));
    const photo = row.media_type === "image" || row.media_type === "carousel";
    return {row, owner, age, relevance, watched, engagement, photo, seen:recent.get(Number(row.id))};
  });
  const seed = mix.mixSeed ?? random();
  const size = Math.min(Math.max(0,Math.floor(limit)),pool.length);
  const result: T[] = [];
  const counts = new Map<string,number>();
  let last = mix.previousCreator ?? pool.find(p=>p.seen===0)?.owner;
  let hasPhoto = false;
  for (let i=0; i<size; i++) {
    const slot = feedSlot((mix.offset ?? 0)+i,seed);
    let available = pool.filter(p=>p.seen===undefined);
    if (!available.length) {
      // A small library can run out. Recycle least recently served first.
      const oldest = Math.max(...pool.map(p=>p.seen ?? 0));
      available = pool.filter(p=>(p.seen ?? 0) >= oldest-Math.floor(pool.length/4));
    }
    const prefer = (test: (p: typeof pool[number])=>boolean) => {
      const subset = available.filter(test);
      if (subset.length) available = subset;
    };
    if (includePhotos && !hasPhoto && i===Math.min(size-1,3)) prefer(p=>p.photo);
    if (last) prefer(p=>p.owner!==last);
    if (slot==="fresh") prefer(p=>p.age<=FRESH_DAYS);
    if (slot==="archive") prefer(p=>p.age>FRESH_DAYS);
    prefer(p=>!counts.has(p.owner));

    // Gumbel-max sampling gives every eligible post a chance. Archive
    // discoveries do not have to beat the view counts of established hits.
    let chosen = available[0], best = -Infinity;
    for (const p of available) {
      const weight = slot==="popular" ? p.engagement + p.relevance
        : slot==="fresh" ? 1.2*Math.exp(-p.age/2) + 0.45*p.relevance
        : 0.25*p.relevance;
      const history = Math.min(4,mix.creatorCounts?.get(p.owner) ?? 0);
      const noise = -Math.log(-Math.log(Math.max(Number.EPSILON,random())));
      const score = weight + noise - 2.5*p.watched - 0.5*history - (counts.get(p.owner) ?? 0);
      if (score>best) { best=score; chosen=p; }
    }
    result.push(chosen.row);
    hasPhoto ||= chosen.photo;
    last = chosen.owner;
    counts.set(last,(counts.get(last) ?? 0)+1);
    pool.splice(pool.indexOf(chosen),1);
  }
  return result;
}

export function rankFeed<T extends RankingRow>(
  candidates: T[], limit: number, affinity: Affinity = {},
  random: () => number = Math.random, now = Date.now(), mix: FeedMix = {}
): T[] {
  const tags = new Set(affinity.tags ?? []);
  const creators = new Set(affinity.creators ?? []);
  return selectPosts(candidates.filter(row=>row.storage_path),limit,mix,random,now,(row,owner)=>({
    relevance: ((row.tags ?? []).some(tag=>tags.has(tag)) ? 1.5 : 0) + (creators.has(owner) ? 1 : 0)
  }));
}
