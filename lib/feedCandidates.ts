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
