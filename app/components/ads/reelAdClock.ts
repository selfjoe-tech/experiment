export const intervalMs = 5 * 60 * 1000;
export const firstDelayMs = 5000;
export const retryMs = 30000;
const storageKey = "goongram:reel-ad-clock:v2";
export type ReelClock = { remaining: number; retry: number };

// Remember only playback intervals in this tab, including document navigations
// away from Reels. No wall-clock time is credited in the background.
export function createReelClock(): ReelClock {
  try {
    const [remaining, retry] = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    if (Number.isFinite(remaining) && remaining >= 0 && remaining <= intervalMs &&
        Number.isFinite(retry) && retry >= retryMs && retry <= intervalMs) {
      return {remaining, retry};
    }
  } catch { /* Storage can be unavailable in a private tab. */ }
  return {remaining: firstDelayMs, retry: retryMs};
}

export function saveReelClock(clock: ReelClock) {
  try { sessionStorage.setItem(storageKey, JSON.stringify([clock.remaining, clock.retry])); }
  catch { /* The in-memory timer still works. */ }
}

export function reelAdShown(clock: ReelClock) {
  clock.remaining = intervalMs;
  clock.retry = retryMs;
  saveReelClock(clock);
}

// The page owns the countdown. Each active card owns only its event listeners.
// Use wall time bounded by real playback events so a seek never adds watch time.
export function trackReelTime(video: HTMLVideoElement, clock: ReelClock, due: () => void) {
  const gate = video.closest("[data-age-confirmed]");
  let visible = !("IntersectionObserver" in window);
  let last: number | null = null;
  let fired = false;
  function eligible() {
    return visible && !document.hidden && (!gate || gate.getAttribute("data-age-confirmed")==="true")
      && !video.paused && !video.seeking && !video.ended && video.readyState >= 3;
  }
  function reset() {
    last = eligible() ? performance.now() : null;
  }
  function sample() {
    if (fired) return;
    const previous = last;
    reset();
    if (previous === null || last === null) return;
    clock.remaining = Math.max(0, clock.remaining - Math.min(1000, Math.max(0,last-previous)));
    if (clock.remaining > 0 || (video.duration > 30 && video.currentTime >= 30)) return;
    fired = true;
    // Reserve the opportunity across swipes. Only a real impression starts
    // the five-minute interval. Back off on empty, failed or abandoned loads.
    clock.remaining = clock.retry;
    clock.retry = Math.min(intervalMs, clock.retry * 2);
    saveReelClock(clock);
    due();
  }
  const observer = visible ? null : new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
    reset();
  },{threshold: [0,0.5]});
  observer?.observe(video);
  const events = ["playing","waiting","seeking","seeked","pause","ended"];
  for (const name of events) video.addEventListener(name,reset);
  document.addEventListener("visibilitychange",reset);
  video.addEventListener("timeupdate",sample);
  reset();
  return () => {
    observer?.disconnect();
    for (const name of events) video.removeEventListener(name,reset);
    document.removeEventListener("visibilitychange",reset);
    video.removeEventListener("timeupdate",sample);
  };
}
