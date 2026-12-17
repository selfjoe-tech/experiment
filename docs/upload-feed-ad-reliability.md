# Upload, feed, ad and download fixes

- A single selected file bypasses the carousel editor; multiple files still enter the reorder editor. Returning from a carousel reduced to one file uses the single-media preview.
- Scrollbars are 3px in Chromium/WebKit and native thin in Firefox. Main site and separate messaging CSS updated.
- A generic provider 401/403 is reported as provider access denied, not evidence of a private/deleted post. Confirmed restrictions remain denied. No access-control bypass, authenticated scraping or additional provider credentials. Existing documented public compatibility lookup remains.
- The navigation break retains 50% probability with a 60-second session cooldown (formerly ten minutes). Eligible router navigations now participate, excluding return from the break and non-ad-bearing origins.
- Visible grouped ad slots register synchronously before the single vendor loader executes; observe clipping ancestors, retain lazy loading of offscreen groups and one request per zone per document. Re-observe unsubmitted slots when the vendor script loads. No automatic refresh or artificial impressions. Zone IDs/dimensions unchanged. Actual fill requires browser verification and provider zone configuration.
- More videos on the Watch page now uses the existing affinity model (recent watch time, likes, bookmarks and interaction signals), mixed fresh/popular/discovery pools, selected audience, creator diversity and session rotation. Excludes the current and already displayed videos. Home also refreshes initial SSR batch using current-session signals for returning signed-in users.
- Shared relative date formatter used on Home, carousel via PostCard, Reels, image page/card and suggested videos. Watch detail shows exact date in UTC. Administrative dates and machine-readable publication timestamps untouched. Test boundary cases included.
- Production public messaging enrollment was separately applied and verified: 153/153 accounts at time of check; trigger installed for future profiles. No change to encryption or message authorization.

Full build and authenticated/live-browser tests pending. No example public URL was supplied for reproducing downloader errors. Existing provider refusal may still prevent retrieval. Ad provider fill and browser/zone settings are not controlled by this patch.
