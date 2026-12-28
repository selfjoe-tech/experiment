import { FRESH_DAYS } from "./feedRanking.ts";

export function archiveCutoff(now = Date.now()) {
  return new Date(now - FRESH_DAYS * 86400000).toISOString();
}

// Use the newest batch as an approximate ID ceiling for a random indexed
// seek. Avoid a table count, a large OFFSET or sorting the whole library.
// The caller starts from the same filtered query as all other candidates.
export async function loadCandidatePools<T extends {data: {id: unknown}[] | null}>(
  queries: PromiseLike<T>[], archive: (pivot:number)=>PromiseLike<T>, random = Math.random
) {
  const pending = queries.map(query=>Promise.resolve(query));
  const sample = pending[0].then(async newest=>{
    const ceiling = Math.max(0,...(newest.data ?? []).map(row=>Number(row.id)));
    if (!Number.isSafeInteger(ceiling) || !ceiling) return [];
    const pivot = 1 + Math.floor(random()*ceiling);
    return [await archive(pivot)];
  }).catch(()=>[]);
  const [regular,extra] = await Promise.all([Promise.all(pending),sample]);
  return [...regular, ...extra];
}

// Apply refresh exclusions before LIMIT. A small collection may have fewer
// unseen rows than a page. In that case retrieve enough of the same filtered
// collection for the ranker to fill the tail with least-recently served rows.
export async function newestUnseen<T extends { data: {id: unknown}[] | null; error?: unknown }>(
  recentIds: readonly number[], pageSize: number, poolSize: number,
  read: (skip: readonly number[], size: number) => PromiseLike<T>,
  excluded: readonly number[] = []
): Promise<T> {
  const inFeed = new Set(excluded);
  const skip = recentIds.filter(id=>Number.isSafeInteger(id) && id>0 && !inFeed.has(id));
  if (!skip.length) return read([],poolSize);
  const unseen = await read(skip,poolSize);
  if (!unseen.error && (unseen.data?.length ?? 0) >= pageSize) return unseen;
  const fallback = await read([],Math.max(poolSize,skip.length + pageSize));
  return fallback.error && !unseen.error ? unseen : fallback;
}
