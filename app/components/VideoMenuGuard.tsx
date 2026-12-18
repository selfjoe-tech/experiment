"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function VideoMenuGuard() {
  const pathname = usePathname();
  const exempt = pathname === "/upload" || pathname?.startsWith("/upload/");

  useEffect(() => {
    if (exempt) return;

    // Capture also covers videos added by infinite scroll and fullscreen portals.
    function blockVideoMenu(event: Event) {
      if (event.target instanceof HTMLVideoElement) event.preventDefault();
    }
    function protect(video: HTMLVideoElement) {
      const controls = video.getAttribute("controlslist") || "";
      if (controls.split(/\s+/).includes("nodownload")) return;
      video.setAttribute("controlslist", (controls + " nodownload").trim());
      video.dataset.goongramNoDownload = "true";
    }
    function onLoad(event: Event) {
      if (event.target instanceof HTMLVideoElement) protect(event.target);
    }

    document.documentElement.setAttribute("data-video-menu-guard", "");
    document.addEventListener("contextmenu", blockVideoMenu, true);
    document.addEventListener("loadstart", onLoad, true);
    document.querySelectorAll("video").forEach(protect);

    return () => {
      document.removeEventListener("contextmenu", blockVideoMenu, true);
      document.removeEventListener("loadstart", onLoad, true);
      document.documentElement.removeAttribute("data-video-menu-guard");
      document.querySelectorAll<HTMLVideoElement>("video[data-goongram-no-download]").forEach(video => {
        const remaining = (video.getAttribute("controlslist") || "").split(/\s+/)
          .filter(token => token && token !== "nodownload");
        if (remaining.length) video.setAttribute("controlslist", remaining.join(" "));
        else video.removeAttribute("controlslist");
        delete video.dataset.goongramNoDownload;
      });
    };
  }, [exempt]);

  return null;
}
