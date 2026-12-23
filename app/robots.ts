import type { MetadataRoute } from "next";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent:"*",
      allow:["/","/api/oembed"],
      // Keep noindex pages crawlable so search engines can read their directives.
      disallow:["/api/","/admin/"],
    }],
    sitemap:"https://www.goongram.com/sitemap.xml",
    host:"https://www.goongram.com",
  };
}
