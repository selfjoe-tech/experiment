# Strict browser and ad availability policy

Identified Brave, Opera (including GX/Mini), Vivaldi, DuckDuckGo, Adblock
Browser, Firefox Focus, UC and Yandex products are denied on content routes
when their explicit UA or client hints identify them. The server response is
403 and private/no-store. Client detection independently checks the same
identifiers and Brave's API. Generic Chrome/Safari UA strings do not prove
the real product. No fingerprinting or browser spoofing countermeasures.

The existing vendor loader is mounted before the gate (ad zones remain
inside it). Access requires both the browser network probe and a successful
loader event, in addition to existing blocker checks. Inconclusive results
fail closed with a separate advertising-unavailable message. Genuine provider
outages and slow connections may temporarily prevent ordinary browsing.
Existing essential-route exemptions and emergency disable flag remain.
No fake impressions are submitted. A loaded script is not proof that every
ad renders; selective downstream filtering and concealed browser identities
remain possible. Direct public R2 assets and APIs are not protected by this
page gate.

Verify on Chrome, Brave with Shields on/off, Opera, mobile Safari/Chrome,
slow networks, and provider outages before broad rollout. Tests added but
full build and actual browser checks are pending.
