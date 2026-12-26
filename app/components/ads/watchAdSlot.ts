import {adDebug, isInStream, requestCreative, seconds, type Placement} from "./watchVast";

type Creative = NonNullable<Awaited<ReturnType<typeof requestCreative>>>;

// Keep only the parsed creative, its idempotent trackers and the playhead
// between visits. No detached player or decoder is held by the feed.
export type AdPlayback = {started?: boolean; creative?: Creative; time?: number};

const control = "inline-flex min-h-10 items-center justify-center rounded-full border border-white/25 bg-black/80 px-4 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-white";

function button(text: string, action: () => void) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = control;
  el.textContent = text;
  el.onclick = action;
  return el;
}

function link(ad: Creative) {
  const el = document.createElement("a");
  el.href = ad.href;
  el.target = "_blank";
  el.rel = "sponsored noopener noreferrer";
  el.setAttribute("aria-label","Visit advertiser in a new tab");
  el.onclick = () => ad.fire("click");
  return el;
}

// Own only the ad slot. The creator's element retains its source and playhead.
export function mountWatchAd(
  slot: HTMLElement, placement: Placement, finish: (resume: boolean) => void,
  playback?: AdPlayback, onShown?: () => void, mutedOnly = false,
) {
  const vertical = placement === "reelVertical";
  const compact = placement === "explorePreroll";
  const threshold = vertical || compact ? 0.5 : 0.25;
  const linear = isInStream(placement);
  const controller = new AbortController();
  const {signal} = controller;
  if (linear) {
    const spinner = document.createElement("span");
    spinner.className = "h-6 w-6 animate-spin rounded-full border-2 border-white/30 border-t-white";
    slot.append(spinner);
  }
  const gate = slot.closest("[data-age-confirmed]");
  let visible = false;
  let requested = false;
  let shown = false;
  let ready = false;
  let timeout = 0;
  let ad: Creative | null = null;
  let player: HTMLVideoElement | undefined;
  let observer: IntersectionObserver | undefined;
  let gateObserver: MutationObserver | undefined;

  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    window.clearTimeout(timeout);
    observer?.disconnect();
    gateObserver?.disconnect();
    document.removeEventListener("visibilitychange", check);
    if (player) {
      if (playback && shown && player.currentTime > 0) {
        playback.time = player.ended ? 0 : player.currentTime;
        if (!player.ended && !player.paused) ad?.fire("pause");
      }
      player.pause();
      player.removeAttribute("src");
      player.replaceChildren();
      player.load();
    }
    slot.replaceChildren();
  }

  function done(resume = false) {
    if (signal.aborted) return;
    playback = undefined;
    dispose();
    finish(resume);
  }

  function fail(code: string) {
    if (signal.aborted) return;
    adDebug(placement, "playback error " + code);
    ad?.fire("error",code);
    done();
  }

  function guard(ms: number, code: string) {
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => fail(code), ms);
  }

  function eligible() {
    return visible && !document.hidden && (!gate || gate.getAttribute("data-age-confirmed")==="true");
  }

  function impression() {
    if (shown || !ad || !ready || !eligible() || signal.aborted) return;
    shown = true;
    onShown?.();
    if (playback?.time) ad.fire("resume");
    window.clearTimeout(timeout);
    adDebug(placement, linear ? "video shown" : "banner shown");
    ad.fire("impression");
    ad.fire("creativeView");
    if (linear) ad.fire("start");
  }

  function banner(creative: Creative) {
    const panel = document.createElement("div");
    panel.className = "pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/55 p-3";
    panel.hidden = true;
    panel.style.display = "none";
    const image = new Image();
    image.alt = "Advertisement";
    image.className = "block max-h-full max-w-full rounded-lg object-contain";
    image.onload = () => {
      if (signal.aborted) return;
      panel.hidden = false;
      panel.style.display = "";
      ready = true;
      impression();
    };
    image.onerror = () => fail("502");
    const holder = creative.href ? link(creative) : document.createElement("div");
    holder.className = "flex max-h-[65%] max-w-full justify-center";
    holder.append(image);
    const actions = document.createElement("div");
    actions.className = "flex flex-wrap items-center justify-center gap-2";
    actions.append(button("Close ad", () => {
      creative.fire("close");
      done();
    }),button("Resume video", () => done(true)));
    panel.append(holder,actions);
    slot.replaceChildren(panel);
    image.src = creative.src;
  }

  function preroll(creative: Creative) {
    const video = document.createElement("video");
    player = video;
    video.playsInline = true;
    video.muted = true;
    video.disablePictureInPicture = true;
    video.className = "absolute inset-0 h-full w-full bg-black object-contain";
    const label = document.createElement("span");
    label.className = "absolute left-3 top-3 rounded-md bg-black/80 px-3 py-1.5 text-xs font-medium tabular-nums text-white";
    if (compact) label.className = "absolute left-1 top-1 rounded bg-black/80 px-1 py-0.5 text-[10px] tabular-nums text-white";
    label.textContent = vertical ? "Sponsored" : "Ad";
    const mute = button("Unmute ad", () => {
      video.muted = !video.muted;
      mute.textContent = video.muted ? "Unmute ad" : "Mute ad";
      creative.fire(video.muted ? "mute" : "unmute");
    });
    mute.classList.add("absolute","right-3","top-3");
    const skip = button("Skip ad", () => {
      if (!shown || skip.disabled) return;
      creative.fire("skip");
      done();
    });
    skip.disabled = true;
    skip.style.display = "none";
    skip.classList.add("absolute","bottom-4","right-3","disabled:opacity-80");
    if (compact) skip.className = "absolute bottom-1 right-1 rounded bg-black/80 px-2 py-1.5 text-[11px] text-white";
    slot.replaceChildren(video,label);
    if (!mutedOnly) slot.append(mute);
    if (!vertical) slot.append(skip);
    if (vertical && creative.title) {
      const title = document.createElement("p");
      title.textContent = creative.title;
      title.className = "absolute bottom-18 left-3 right-12 line-clamp-2 text-sm font-semibold text-white drop-shadow-md";
      slot.append(title);
    }
    if (creative.href) {
      const visit = link(creative);
      visit.textContent = "Learn more";
      visit.className = control + " absolute bottom-4 left-3";
      if (compact) {
        visit.textContent = "Visit";
        visit.className = "absolute top-1 right-1 rounded bg-black/80 px-2 py-1 text-[11px] text-white";
      }
      slot.append(visit);
    }
    const update = () => {
      if (!shown || signal.aborted || !Number.isFinite(video.duration)) return;
      const time = video.currentTime;
      const duration = video.duration;
      creative.advance(time,duration);
      if (vertical) return;
      label.textContent = "Ad · " + Math.max(0,Math.ceil(duration-time)) + "s";
      const offset = seconds(creative.skip,duration,5);
      if (offset >= duration) return;
      skip.style.display = "";
      const left = Math.ceil(offset-time);
      skip.disabled = left > 0;
      skip.textContent = left > 0 ? "Skip in " + left + "s" : "Skip ad";
    };
    if (playback?.time) {
      const resumeAt = playback.time;
      video.addEventListener("loadedmetadata", () => {
        if (resumeAt < video.duration) video.currentTime = resumeAt;
      }, {once:true, signal});
    }
    let lastTime = -1;
    video.addEventListener("playing", () => {
      ready = true;
      impression();
      if (eligible()) guard(6000,"402");
      update();
    },{signal});
    video.addEventListener("timeupdate", () => {
      if (shown && !video.paused && eligible() && video.currentTime > lastTime) {
        lastTime = video.currentTime;
        guard(6000,"402");
      }
      update();
    },{signal});
    video.addEventListener("ended", () => {
      if (shown) {
        creative.advance(video.duration,video.duration);
        creative.fire("complete");
      }
      if (vertical && !signal.aborted) {
        lastTime = -1;
        video.currentTime = 0;
        check();
        return;
      }
      done();
    },{signal});
    video.addEventListener("error", () => fail("405"),{signal});
    if (creative.alternate) {
      // Let the browser try another file for the same creative before giving up.
      for (const src of [creative.src, creative.alternate]) {
        const source = document.createElement("source");
        source.src = src;
        video.append(source);
      }
    } else video.src = creative.src;
    check();
  }

  async function request() {
    requested = true;
    adDebug(placement, playback?.creative ? "resuming creative" : "request");
    guard(3500,"301");
    try {
      const creative = playback?.creative ?? await requestCreative(placement,signal);
      if (signal.aborted) return;
      if (!creative) return done();
      ad = creative;
      if (playback) playback.creative = creative;
      guard(4000,linear ? "402" : "502");
      if (linear) preroll(creative);
      else banner(creative);
    } catch {
      if (!signal.aborted) adDebug(placement, "request failed or blocked");
      done();
    }
  }

  function check() {
    if (signal.aborted) return;
    if (!eligible()) {
      if (player && !player.paused) {
        player.pause();
        if (shown) ad?.fire("pause");
        window.clearTimeout(timeout);
      }
      return;
    }
    if (!requested) { void request(); return; }
    if (!player) { impression(); return; }
    if (player.paused && !player.ended) {
      guard(5000,"402");
      if (shown) ad?.fire("resume");
      void player.play().catch(() => {
        if (eligible()) fail("405");
      });
    }
  }

  if (gate && gate.getAttribute("data-age-confirmed")!=="true") {
    gateObserver = new MutationObserver(check);
    gateObserver.observe(gate,{attributes:true,attributeFilter:["data-age-confirmed"]});
  }
  document.addEventListener("visibilitychange",check);
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= threshold;
      check();
    },{threshold:[0,threshold]});
    observer.observe(slot);
  } else {
    visible = true;
    check();
  }
  return dispose;
}
