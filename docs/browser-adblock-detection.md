# Browser-level advertising access checks

Brave identification (when exposed), existing cosmetic and first-party probes,
a credential-free browser fetch of the public JuicyAds loader, and server
availability comparison. No ad zone is requested by the probes. Provider
outages or inconclusive connectivity fail open; a reachable provider with
repeated client-side failure blocks access. The real loader error event and
queued ad CSS visibility are checked, plus focus/visibility and 60-second
checks. No-fill does not count as blocking. Known Brave browsers are refused
even if Shields are disabled. Essential route exemptions and the existing
kill switch remain. This is best-effort client-side enforcement, not a
guarantee against spoofing or selective resource blocking.

Manual verification needed: Chrome with/without extension; Brave with
Shields on/off; other browser built-in blockers; DNS blocking; provider
outage; slow mobile connections; blocker enabled mid-session; retry after
disable; no-fill and user-closed ads. No live browser testing performed.
