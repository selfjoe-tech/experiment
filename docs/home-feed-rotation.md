# Recommendation freshness

Home For You, Reels discovery, and Watch recommendations share a ranker. With sufficient unseen inventory, each 20 organic positions contain 19 uploads from the past seven days and one older post weighted by engagement and relevance. The first three positions are fresh. The position of the older post varies by block and session. Page offsets and a shared seed keep the schedule consistent as viewers scroll.

Recent posts are shuffled with a stronger preference for the newest uploads. Creator diversity and Home's photo and carousel preference apply within the selected age group. If an age group runs out, other unseen posts come first. Following stays chronological.

A host-only cookie holds up to 192 recently served media IDs and expires after 24 hours of inactivity. It contains no account IDs, tags or interest scores. The newest query skips recent IDs before limiting results, keeping unseen posts reachable across refreshes and surfaces. If there are too few unseen posts, the query retries without the cookie exclusions and the ranker fills remaining positions least recently served first. The current feed's exclusions and audience filters stay in place on both queries. Blocked cookies limit repeat protection to the open feed.

Run the regression tests with Node 24.

```sh
node --test tests/homeRanking.test.mjs tests/homeRotation.test.mjs tests/feedRanking.test.mjs
```
