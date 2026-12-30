# Random Home and Reels feeds

The initial Home render, subsequent pages and Reels call `random_feed_v1`. Each query draws a new sample from all eligible posts using PostgreSQL random ordering. The caller's media and profile access rules still apply. Reels only includes videos. Following samples creators the viewer follows. For You uses the selected audiences.

Each surface sends the IDs already displayed in its current scroll. Refreshing or switching tabs starts a new draw, so a previously seen post can reappear. Upload date, engagement, prior visits, tags and creator popularity do not affect the draw. The Watch page retains its own recommendation logic. Ad placement is unchanged.

Apply the random feed migration before deploying the app. Run `tests/randomFeed.sql` on a disposable database with the console migrations and an empty media table.
