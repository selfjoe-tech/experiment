# External downloader regression checks

- On a preview deployment, open /download and paste a public X video you have permission to save.
- Confirm the list includes only actual MP4 variants, showing their original dimensions (including portrait/non-standard sizes).
- Select a lower resolution and a higher one separately; verify the downloaded MP4 dimensions in a local media player. A missing resolution must produce an error, not silently substitute a different one.
- Check a post containing multiple videos; this implementation handles the first video only.
- Check a deleted/private post: show an error without attempting to access restricted content.
- Check Redgifs HD/SD, a Goongram watch link, and a direct HTTPS MP4 from a CORS-enabled host.
- Verify browser download on Android Chrome and iOS Safari/PWA.
- No new API subscription, storage, or hosting configuration is required. The existing public FxTwitter provider is still an external dependency.

## Intermittent provider errors

- Mock v2 returning an ordinary 404 with no tombstone, then legacy returning a public video: resolution selection must succeed with real MP4 variants only.
- Mock both endpoints returning 404: inspect returns 422 with code UPSTREAM_NOT_FOUND and a clear message.
- Mock private/restricted/deleted tombstone, HTTP 401/403 or 429: no fallback request is made.
- Mock v2 timeout or 5xx followed by legacy success: one bounded fallback only.
- Check deployment logs for the structured code and upstream status; do not log source URLs or content.
