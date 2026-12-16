# Grouped advertising initialization

The four 308x2592 placements keep their original zone IDs and dimensions.
They now use the shared JuicyBanner queue/visibility logic with one request
per zone per browser document. The grouped card itself is observed so a
scrollable ad creative is not mistaken for a fully visible tall placement.
Existing group layout and dismiss controls are unchanged.

The strict browser/ad gate previously initialized the vendor script before
mounting any advertising containers. Restore the loader inside the gate:
first check browser identity, cosmetic signals and vendor URL reachability;
then mount the real page and immediately verify the actual vendor loader.
If that fails the existing restriction screen blocks the page. There is
a brief initial mount between successful network preflight and loader
verification. Keep strict fail-closed behavior on unsuccessful checks,
server-side browser denial, and periodic rechecks.

No duplicate vendor scripts, new zones, automatic ad retries or artificial
impressions. Other ad placements retain their implementations. The changes
address a plausible initialization and simultaneous-request issue; vendor
fill, configuration and browser-side execution have not been verified.

Manual check on a supported browser with blockers disabled: load a normal
page with ?adsDebug, inspect four distinct IDs 1130835, 1130836, 1130843,
1130846, scroll horizontally to each group, verify one queue event per
visible zone, inspect creative network responses, then check watch and
ad-break pages and the existing access gate. No provider-side settings
changed. Full browser/build tests pending.
