/** Bounded refresh rotation shared across recommendation surfaces. Only IDs of recent batches,
 * no tags, account identifiers or interaction history. Never a hard exclusion.
 */
export const HOME_ROTATION_COOKIE="gg_home_rotation_v1";
export const HOME_ROTATION_LIMIT=192;
export function parseHomeRotation(value:string|undefined|null):number[]{
 if(!value)return [];
 return [...new Set(value.split(".").map(Number).filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,HOME_ROTATION_LIMIT);
}
export function mergeHomeRotation(current:readonly number[],previous:readonly number[]):number[]{
 return [...new Set([...current,...previous].filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,HOME_ROTATION_LIMIT);
}

export function readRotation(): number[] {
  try {
    const entry = document.cookie.split(";").map(v=>v.trim()).find(v=>v.startsWith(HOME_ROTATION_COOKIE+"="));
    return parseHomeRotation(entry?.split("=")[1]);
  } catch { return []; }
}

export function rememberRotation(batch: number[]) {
  if (!batch.length) return;
  try {
    const ids = mergeHomeRotation(batch,readRotation());
    document.cookie=`${HOME_ROTATION_COOKIE}=${ids.join(".")}; Path=/; Max-Age=86400; SameSite=Lax${location.protocol==="https:"?"; Secure":""}`;
  } catch { /* Cookies may be disabled. In-feed exclusion still applies. */ }
}
