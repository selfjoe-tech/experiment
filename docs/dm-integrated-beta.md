# Account-based messages

New messages, photos, edits and story replies use a server-managed conversation key. This permits access after sign-in and gives the service the ability to decrypt messages. Never advertise this mode as end-to-end encrypted. The isolated Messages origin imports each conversation key into memory and clears its cache on sign-out. The existing transport enforces sender identity and conversation permissions. The authenticated message includes the conversation, message ID, sender and revision.

Apply the dm_account_access migration before deploying both the main site and Messages. Keep the Vault secret dm_conversations_v2 intact during releases, restoration and rollback. Prior clients cannot read new messages. Refresh older tabs after rollout. Keep the v2 reader available if rolling back other changes.

A browser with an old key verifies earlier messages and saves encrypted account copies. A sender can supply both sides. A recipient can only restore their own view. An old queued first message is delivered once from its sender’s original browser. Missing old keys cannot be regenerated from a new login. Edits and unsends invalidate copies.

## Historical device-only beta

The following describes the earlier prototype.


The isolated live client uses existing Supabase email/password auth, in-memory sessions, allowlist verification, local device enrollment, recovery, manual fingerprint pinning, signed link approval export, encrypted send/edit, reply, text forwarding, encrypted attachments, read receipts, typing, requests, blocks, username search and polling every six seconds while visible. Navigation is disabled unless NEXT_PUBLIC_DM_ENABLED=true. No user is enrolled. The public sample preview is unchanged.

Build: DM_PUBLIC_KEY=<publishable key> node services/private-messaging/build.mjs from repository root after npm ci. Deploy only isolated dist files with live/vercel.json security headers. Never deploy the client on the ad-bearing origin. No service-role key or plaintext analytics. No automatic release.

Known limitations: polling, not push; recovery secret is manually saved; signed linking proof import/registration and cross-device history sync still need full integration. Existing non-ratcheting JOSE prototype does not provide forward secrecy or post-compromise security. Local rollback detection is not a cryptographically append-only log and unsigned server tombstones are trusted; server directory can withhold keys. Do not treat this as Instagram-equivalent audited E2EE. Photo forwarding, orphan cleanup, rate limits at API edge, notification opt-in, consent-based reporting, session revocation verification, browser accessibility and real cross-account tests are release blockers. The interface explicitly indicates closed beta; no private data should be entered until tested. No paid services or real account enrollment.

Update: private Supabase Realtime broadcasts carry empty invalidation payloads scoped to each enrolled account; polling remains fallback. Optional browser notifications are generic and only while the tab is running, not background push. Photo forwarding decrypts locally and reencrypts under fresh attachment keys. Explicit confirmation is required. Actual cross-device, browser notification and websocket tests are still pending.