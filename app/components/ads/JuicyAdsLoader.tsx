"use client";

import Script from "next/script";
import { useEffect,useState } from "react";

function report(status: "loaded" | "error") {
  document.documentElement.dataset.juicyLoader = status;
  window.dispatchEvent(new CustomEvent("goongram:juicy-loader", { detail: status }));
  if (new URLSearchParams(window.location.search).has("adsDebug") || status === "error") {
    const queue = window.adsbyjuicy;
    console.info("[Goon Gram ads] vendor script", status, {
      host: window.location.hostname,
      queuePresent: Boolean(queue),
      queueLength: Array.isArray(queue) ? queue.length : null,
    });
  }
}

/** Preserve the vendor's original script and one loader per document. */
export default function JuicyAdsLoader() {
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    // Give mounted ad placements one paint to register their initial queue.
    let second=0;
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>setReady(true));});
    return ()=>{cancelAnimationFrame(first);if(second)cancelAnimationFrame(second);};
  },[]);
  if(!ready)return null;
  return <Script
    id="goongram-juicyads-loader"
    src="https://poweredby.jads.co/js/jads.js"
    strategy="afterInteractive"
    data-cfasync="false"
    onReady={() => report("loaded")}
    onError={() => report("error")}
  />;
}
