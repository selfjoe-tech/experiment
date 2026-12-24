// Explicit product identifiers only. Do not infer identity from a generic
// Chromium or Safari UA: privacy browsers can deliberately mask their brand.
const BLOCKED_PRODUCT = /(?:^|[\s;(",])(?:Brave|OPR|Opera(?: Mini| Mobi| GX)?|Vivaldi|DuckDuckGo|DDG|AdblockBrowser|Adblock Browser|Free Adblocker Browser|FAB|Firefox Focus|Focus|Klar|UCBrowser|UC Browser|YaBrowser|YandexBrowser)(?=\/|[\s;)",]|$)/i;
export function isUnsupportedBrowser(userAgent: string, clientHints: string): boolean {
  return BLOCKED_PRODUCT.test(userAgent) || BLOCKED_PRODUCT.test(clientHints);
}
const EXEMPT = /^\/(?:api|_next|inventory|rewards|leaderboard|store|admin|auth|app|upload|verify|edit-profile|earn|preferences|about|privacy|terms|cookies|copyright|contact|ads|logout|reset-password)(?:\/|$)/;
export function isAdAccessExempt(path: string): boolean {
  return EXEMPT.test(path) || /^\/(?:sitemap(?:\.xml|\/)|robots\.txt$|manifest\.webmanifest$|connectivity-probe\.txt$)/.test(path)
    || /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|txt|xml)$/i.test(path);
}
