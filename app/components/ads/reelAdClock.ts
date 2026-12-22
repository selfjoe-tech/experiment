export const intervalMs = 5 * 60 * 1000;
export type ReelClock = {elapsed: number};

// The page owns elapsed time. Each active card owns only its event listeners.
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
    clock.elapsed += Math.min(1000, Math.max(0,last-previous));
    if (clock.elapsed < intervalMs || (video.duration > 30 && video.currentTime >= 30)) return;
    fired = true;
    clock.elapsed = 0;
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
