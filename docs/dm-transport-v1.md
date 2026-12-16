# Closed-beta messaging transport

This migration implements a protocol-neutral opaque-envelope transport in the existing Goongram Supabase project. It is not Matrix, and does not implement or claim end-to-end encryption. If the final audited protocol requires a Matrix homeserver, this transport will remain disabled rather than attempting to imitate Matrix. No public account is enabled by default; don't enroll real users before security review.

## API
Authenticated callers may call `dm_transport_v1(action,args)` only when explicitly enrolled by a database administrator. Anonymous auth sessions are excluded. No public direct table grants. Actions:
- request {peer: uuid}; accept/decline {conversation_id}; block {peer}
- inbox {}; fetch {conversation_id,before_seq?} (latest 100, descending)
- send {conversation_id,id: client UUID,envelope: base64 ciphertext}; accepted rooms only; identical retry idempotent
- edit {conversation_id,id,version,envelope}; sender only, before original creation + 15 minutes, optimistic version check
- unsend {conversation_id,id}; sender only, before original creation + 30 minutes; replaces payload with tombstone
- hide {conversation_id,id}; hides for requesting account
- read {conversation_id,seq}; monotonic read position

No plaintext field, password, device private key, attachment key or quoted text column exists. **Base64 is not encryption**: the service cannot prove the envelope is encrypted, and this API must never be used by an unencrypted client. The eventual cryptographic client must authenticate conversation/sender/message identifiers, revisions, reply references and attachment metadata as part of encrypted/authenticated events.

No live messaging UI or protocol client, encrypted object storage, typing, device registration/recovery, notifications, realtime change stream, message search, reaction support, or consent-based reporting is implemented in this migration. Inbox limits and polling are prototype constraints. Unsend does not erase copies, transaction history or backups. Further testing: concurrency, account deletion, session revocation, abuse/reporting, delivery/replay, membership, key changes, photo encryption, independent security review. Do not add real accounts to enabled_accounts or advertise E2EE until gates pass. The private origin must remain free of third-party scripts.
