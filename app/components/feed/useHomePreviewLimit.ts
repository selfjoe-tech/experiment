"use client";

import {useEffect, type RefObject} from "react";
import {HOME_PREVIEW_SECONDS, shouldStopHomePreview} from "@/lib/carouselDownloads";

// Use the media clock, so pausing, buffering and pre-rolls never consume preview time.
export function useHomePreviewLimit(
  ref: RefObject<HTMLVideoElement | null>,
  active: boolean,
  item: number,
  ended: boolean,
  setEnded: (value: boolean) => void,
) {
  useEffect(() => {
    const video = ref.current;
    if (!video || !active) return;
    let timer: number | undefined;
    let locked = ended;
    function check() {
      if (!video) return;
      window.clearTimeout(timer);
      if (locked || shouldStopHomePreview(video.currentTime, video.duration)) {
        video.pause();
        if (video.currentTime > HOME_PREVIEW_SECONDS) video.currentTime = HOME_PREVIEW_SECONDS;
        if (!locked) {
          locked = true;
          setEnded(true);
        }
        return;
      }
      // timeupdate alone can arrive several frames late, especially on mobile.
      if (video.paused || video.seeking || video.readyState < 3 || video.playbackRate <= 0) return;
      if (video.duration > 0 && video.duration <= HOME_PREVIEW_SECONDS) return;
      const remaining = (HOME_PREVIEW_SECONDS - video.currentTime) / video.playbackRate;
      timer = window.setTimeout(check, Math.max(10, remaining * 1000));
    }
    const events = ["play", "playing", "pause", "seeking", "seeked", "ratechange", "timeupdate", "durationchange", "ended"];
    events.forEach(name => video.addEventListener(name, check));
    check();
    return () => {
      window.clearTimeout(timer);
      events.forEach(name => video.removeEventListener(name, check));
    };
  }, [ref, active, item, ended, setEnded]);
}
