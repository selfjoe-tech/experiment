/** Indexable canonical landing pages. Do not list redirects or private tools. */
export const STATIC_SITEMAP_PATHS = [
  "/", "/search", "/trending", "/trending/weekly", "/trending/monthly", "/creators", "/reels", "/ads", "/videos", "/images",
  "/explore/videos", "/explore/images", "/explore/creators", "/explore/niches",
  "/monetization", "/download", "/app", "/about", "/terms", "/privacy", "/copyright", "/cookies",
] as const;
