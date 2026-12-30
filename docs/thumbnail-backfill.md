# Public video indexing

Regular uploads and admin batches generate permanent JPEG posters in R2 from each eligible public video. The first second is preferred, with a first-frame fallback. Only owned video paths are read. The worker samples the first 32 MiB and up to 8 MiB at the end, so it can generate posters for large uploads without downloading the entire file. Unusual layouts may need a separate poster. Existing posters are preserved.

Production builds from main scan up to 220 missing posters after the Next build succeeds. Three workers share an eight-minute budget. This repair reads credentials only in the build environment and never emits media or secrets to build logs. Local and preview builds skip it. The authenticated daily cron rotates through remaining items with a time limit. The manual script scripts/backfill-video-thumbnails.mjs also accepts a batch count with CRON_SECRET set in the environment.

The canonical sitemap is https://www.goongram.com/sitemap.xml. Each watch page and the video sitemap derive the same title, description and poster. Existing titles and captions remain unchanged. The production sitemap refresh and authenticated cron dispatch pending IndexNow notifications to participating engines. Monitor Google indexing separately in Search Console.
