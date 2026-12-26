// Browser-side VAST for the Home, Explore, Watch and Reels players. Only passive HTTPS media is supported.
// Never insert creative HTML, execute scripts, or fetch an ad through the server.
export type Placement = "reelVertical" | "preroll" | "pause" | "reelPreroll" | "reelPause" | "homePreroll" | "explorePreroll";

const feedTag = "https://s.magsrv.com/v1/vast.php?idz=6145498&ex-av=name";
const tags: Record<Placement, string> = {
  homePreroll: feedTag,
  explorePreroll: feedTag,
  reelVertical: "https://s.magsrv.com/v1/vast.php?idzone=6147052",
  reelPreroll: "https://s.magsrv.com/v1/vast.php?idz=6145470&ex-av=name",
  reelPause: "https://s.magsrv.com/v1/vast.php?idz=6145472&ex-av=name",
  preroll: "https://s.magsrv.com/v1/vast.php?idz=6145456",
  pause: "https://s.magsrv.com/v1/vast.php?idz=6145468&ex-av=name",
};

function url(value?: string | null) {
  const raw = value?.trim();
  if (!raw) return "";
  try {
    const u = new URL(raw.startsWith("//") ? "https:" + raw : raw);
    if (u.protocol !== "https:" || u.username || u.password) return "";
    return u.href;
  } catch { return ""; }
}

function expand(raw: string, code = "900") {
  const random = String(Math.floor(Math.random() * 90000000) + 10000000);
  return raw.replace(/\[(?:CACHEBUSTING|CACHEBUSTER|RANDOM)\]|%%CACHEBUSTER%%/gi, random)
    .replace(/\[TIMESTAMP\]/gi, encodeURIComponent(new Date().toISOString()))
    .replace(/\[ERRORCODE\]/gi, code);
}

function nodes(root: Element, name: string) {
  return Array.from(root.getElementsByTagNameNS("*", name));
}

function first(root: Element, name: string) {
  return nodes(root, name)[0]?.textContent?.trim() || "";
}

export function seconds(raw: string, duration: number, fallback: number) {
  if (/^\d+(\.\d+)?%$/.test(raw)) return duration * parseFloat(raw) / 100;
  const parts = raw.match(/^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (parts) return Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
  return /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : fallback;
}

function tracking() {
  const events = new Map<string, Set<string>>();
  const sent = new Set<string>();
  const progress: string[] = [];
  function add(name: string, node: Element) {
    const value = node.textContent?.trim();
    if (!value || !url(expand(value))) return;
    if (!events.has(name)) events.set(name, new Set());
    events.get(name)!.add(value);
  }
  function collect(ad: Element, creative?: Element) {
    for (const el of Array.from(ad.children)) {
      if (el.localName === "Impression") add("impression", el);
      if (el.localName === "Error") add("error", el);
    }
    if (!creative) return;
    for (const el of nodes(creative, "Tracking")) {
      const event = el.getAttribute("event");
      if (!event) continue;
      if (event === "progress") {
        const offset = el.getAttribute("offset") || "";
        progress.push(offset);
        add("progress:" + offset, el);
      } else add(event, el);
    }
    for (const tag of ["ClickTracking", "NonLinearClickTracking"]) {
      for (const el of nodes(creative, tag)) add("click", el);
    }
  }
  function fire(name: string, code?: string) {
    if (sent.has(name) && !["click","mute","unmute","pause","resume"].includes(name)) return;
    sent.add(name);
    for (const raw of events.get(name) || []) {
      const src = url(expand(raw, code));
      if (src) {
        // An image element can reuse the previous placement's cached pixel.
        // Keep each genuine event independent, including on link navigation.
        void fetch(src, {
          mode: "no-cors", cache: "no-store", keepalive: true, credentials: "omit",
          referrerPolicy: "strict-origin-when-cross-origin",
        }).catch(() => {});
      }
    }
  }
  function advance(time: number, duration: number) {
    if (!(duration > 0) || !Number.isFinite(duration)) return;
    if (time >= duration / 4) fire("firstQuartile");
    if (time >= duration / 2) fire("midpoint");
    if (time >= duration * 0.75) fire("thirdQuartile");
    for (const offset of progress) {
      if (time >= seconds(offset, duration, Infinity)) fire("progress:" + offset);
    }
  }
  return {collect, fire, advance};
}

export function isInStream(placement: Placement) {
  return placement === "reelVertical" || placement === "explorePreroll" || placement === "homePreroll" || placement === "reelPreroll" || placement === "preroll";
}

export function adDebug(placement: Placement, event: string) {
  if (new URLSearchParams(location.search).get("adDebug") === "1") {
    console.info("[Goongram ads]", placement, event);
  }
}

export async function requestCreative(placement: Placement, signal: AbortSignal) {
  const kind = isInStream(placement) ? "Linear" : "NonLinearAds";
  const tracker = tracking();
  let target = tags[placement];
  // Separate real feed opportunities in intermediary caches. Keep the zone,
  // its frequency controls and every downstream wrapper URL intact.
  if (placement === "explorePreroll" || placement === "homePreroll" || placement === "reelPreroll") target += expand("&cb=[CACHEBUSTING]");
  const visited = new Set<string>();
  let inheritedClick = "";
  for (let depth = 0; depth < 4 && target && !visited.has(target); depth++) {
    visited.add(target);
    const response = await fetch(target, {
      signal, cache: "no-store", credentials: "omit", referrerPolicy: "strict-origin-when-cross-origin",
    });
    if (!response.ok || response.status === 204) {
      adDebug(placement, response.status === 204 ? "no fill" : "HTTP " + response.status);
      return null;
    }
    const body = await response.text();
    if (!body.trim()) { adDebug(placement, "no fill"); return null; }
    if (body.length > 1000000 || /<!DOCTYPE/i.test(body)) { adDebug(placement, "invalid response"); return null; }
    const root = new DOMParser().parseFromString(body, "application/xml").documentElement;
    if (root.localName !== "VAST") { adDebug(placement, "invalid VAST"); return null; }
    const wrapper = nodes(root, "Wrapper")[0];
    const inlineAds = nodes(root, "InLine");
    if (wrapper && !inlineAds.length) {
      const part = nodes(wrapper, kind)[0];
      tracker.collect(wrapper, part);
      if (part) inheritedClick = url(expand(first(part, part.localName === "Linear" ? "ClickThrough" : "NonLinearClickThrough"))) || inheritedClick;
      target = url(expand(first(wrapper, "VASTAdTagURI")));
      continue;
    }
    if (!inlineAds.length) { adDebug(placement, "no fill"); return null; }
    // A response can include companion banners and multiple inlines. Pick one
    // playable creative and track only its own ad and the traversed wrappers.
    const choices = inlineAds.flatMap(inline =>
      nodes(inline, kind).map(creative => ({inline, creative})));
    for (const {inline, creative} of choices) {
      const linear = creative.localName === "Linear";
      const resources = nodes(creative, linear ? "MediaFile" : "StaticResource");
      const mime = (el: Element) => (el.getAttribute(linear ? "type" : "creativeType") || "").split(";")[0].trim().toLowerCase();
      const files = resources.filter(el => {
        if (el.getAttribute("apiFramework") || !url(expand(el.textContent || ""))) return false;
        return linear ? /^(video\/(mp4|webm))$/.test(mime(el)) : /^image\/(png|jpe?g|gif|webp)$/.test(mime(el));
      }).sort((a,b) => Number(mime(b)==="video/mp4") - Number(mime(a)==="video/mp4"));
      const media = files[0];
      if (!media) continue;
      const alternate = linear && files.find(el => el.textContent?.trim() !== media.textContent?.trim());
      tracker.collect(inline, creative);
      const click = linear ? first(creative,"ClickThrough") : first(media.parentElement || creative,"NonLinearClickThrough");
      return {
        linear,
        title: first(inline, "AdTitle").slice(0, 100),
        src: url(expand(media.textContent!)),
        alternate: alternate ? url(expand(alternate.textContent!)) : undefined,
        href: url(expand(click)) || inheritedClick,
        skip: creative.getAttribute("skipoffset") || media.parentElement?.getAttribute("skipoffset") || "00:00:05",
        fire: tracker.fire, advance: tracker.advance,
      };
    }
    adDebug(placement, "unsupported creative");
    tracker.collect(inlineAds[0]);
    tracker.fire("error", "403");
    return null;
  }
  adDebug(placement, "wrapper limit");
  tracker.fire("error", "302");
  return null;
}
