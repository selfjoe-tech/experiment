/** Short-lived, bounded refresh rotation. Only IDs of initial feed batches,
 * no tags, account identifiers or interaction history. Never a hard exclusion.
 */
export const HOME_ROTATION_COOKIE="gg_home_rotation_v1";
export const HOME_ROTATION_LIMIT=28;
export function parseHomeRotation(value:string|undefined|null):number[]{
 if(!value)return [];
 return [...new Set(value.split(".").map(Number).filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,HOME_ROTATION_LIMIT);
}
export function mergeHomeRotation(current:readonly number[],previous:readonly number[]):number[]{
 return [...new Set([...current,...previous].filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,HOME_ROTATION_LIMIT);
}
