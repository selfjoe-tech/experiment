export const AD_SCRIPT_URL = "https://poweredby.jads.co/js/jads.js";
export type AccessDecision = "allowed" | "blocked" | "brave" | "unavailable";
export function decideAdAccess(input: {
  brave: boolean; cosmetic: boolean; firstPartyBlocked: boolean;
  vendorReachable: boolean; controlReachable: boolean; vendorHealthy: boolean;
}): AccessDecision {
  if (input.brave) return "brave";
  if (input.cosmetic || input.firstPartyBlocked) return "blocked";
  if (input.vendorReachable) return "allowed";
  if (input.controlReachable && input.vendorHealthy) return "blocked";
  return "unavailable";
}
