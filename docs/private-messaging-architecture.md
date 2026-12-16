# Private messaging — implementation and release requirements

Status: architecture proposal, not a deployed messaging feature. No live DM routes, storage, users, credentials, or infrastructure are created by this design PR.

## Product
- Inbox with recent conversations, local decrypted previews, unread counts, username search, message requests, block and report.
- Direct messages from profiles; split inbox/conversation on desktop, full-height conversation on mobile and PWA.
- Encrypted text and photos, reply/quote, jump to original, forward (re-encrypt for recipient), edit history display, delete for everyone, delete for me, sending/sent/seen indicators, typing, reactions.
- Resolve @username to stable user ID when composing; render links only after decryption using escaped text and validated profile routes. No HTML from messages.
- Edit allowed for 15 minutes, unsend for 30 minutes, measured from original server timestamp; never reset on edit. Sender only. Unsend cannot erase screenshots, saved copies, backups or already-read content.

## Security architecture
Use an established E2EE implementation rather than inventing an AES key exchange. Candidate: Matrix JS SDK Rust/WASM crypto with a separately hosted, non-federated Matrix service. Review supported version, license, deployment and operational costs before adopting. An equivalent reviewed protocol may be selected. Matrix does not directly use Supabase as its homeserver: separate messaging backend needed; Supabase remains authoritative for Goongram profiles/account identity and minimal opaque account mapping.

Host messaging UI on isolated HTTPS origin (e.g. messages.goongram.com) with independent deployment, host-only auth cookies, strict CSP, no ads, analytics, session replay, third-party JS, external link previews or shared service worker. Do not embed messages in the existing site DOM: its ad scripts can access plaintext if they execute on the same origin. External links use noreferrer/noopener. Use reviewed dependencies with pinned lockfiles, content security policy, no plaintext logs/crash reports/push previews. Never put keys in Vercel environment variables, Supabase tables, server storage or admin dashboards. Use device-bound key store and user-controlled encrypted recovery, verified device linking, key-change warning, revocation. Fail closed if crypto initialization or device trust fails.

Encrypt attachment bytes and filename/caption/mime metadata on device, before upload. Store only encrypted blobs in private authorized storage; put decryption information inside E2EE events. No public media bucket, server-generated plaintext thumbnails, or server-side content scanning of private messages. Decrypt into in-memory object URLs and revoke when closed. Restrict sizes, supported types, and validate decrypted images on client.

Transport/server may know account IDs, room membership, timestamps, message sizes and delivery metadata. They must not learn message text, quoted content, photo content or keys. Verify the security banner against actual encrypted room and device state. Never show an E2EE claim for an unencrypted fallback.

For timed operations use a trusted service enforcing sender, conversation membership, original server time and event relation (metadata), with monotonic event IDs, replay prevention and atomic update. Matrix encrypted edit relations require a specific review: the backend cannot inspect encrypted bodies, so verified clients must also validate decrypted replacement semantics and reject inconsistent or expired edits. Enforce redaction deadline server-side and reject forged redactions on client. Persist no plaintext. Forwards are newly encrypted messages, not permission to reveal a different room's keys. Avoid claims of guaranteed remote erasure.

Authentication: linked stable Goongram account, short-lived scoped session issued through reviewed OIDC or account bridge; never share admin credentials or wildcard cookies. Enforce account and room membership server-side; prevent unsolicited bulk messaging via message requests, rate limits, blocks and abuse controls. User-initiated abuse reports may disclose selected decrypted messages only with explicit consent. No admin-wide access to messages. Adult-only platform rules apply to private messaging too.

## Verification gates
- Cross-account, cross-device, offline, retry, restart and recovery test.
- Inspect actual storage and network payloads for synthetic fixture messages/photos; no plaintext or key leakage; verify encrypted backups and no third-party scripts on message origin.
- Verify device key change / impersonation, membership and IDOR, ciphertext tampering, replay, auth expiry, blocking and consent-based reporting.
- Enforce edit and unsend boundary cases with server timestamps; test replies/forwards and attachment cleanup.
- Independent security review before opening DMs to users. Web operator controls served JS, so no claim of protection against malicious future client changes. Deletion cannot revoke copies already obtained by recipient.
- No production rollout or paid service activation without an approved hosting decision. Do not build an unencrypted interim messaging feature.
