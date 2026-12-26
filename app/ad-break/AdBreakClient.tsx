"use client";
import {useAdFree} from "../components/RewardSession";

import { useEffect, useRef, useState } from "react";
import ExoDisplayAd from "../components/ads/ExoDisplayAd";
import {mountWatchAd} from "../components/ads/watchAdSlot";
import {zones} from "../components/ads/displayPlan";

const WAIT_SECONDS = 5;
const WAIT_MS = WAIT_SECONDS * 1000;

type Preview = {src:string;poster:string|null};
export default function AdBreakClient({ destination, preview }: { destination: string; preview:Preview|null }) {
  const [stage,setStage]=useState<"waiting"|"starting"|"ad"|"clip"|"failed">("waiting");
  const frame=useRef<HTMLElement>(null);
  const slot=useRef<HTMLDivElement>(null);
  const player=useRef<HTMLVideoElement>(null);

  const adFree=useAdFree();
  const [secondsLeft, setSecondsLeft] = useState(WAIT_SECONDS);

  useEffect(() => {
    if(adFree){window.location.replace(destination);return}
    const gate=frame.current?.closest("[data-age-confirmed]");
    const start=()=>{
      if (!document.hidden && (!gate || gate.getAttribute("data-age-confirmed")==="true")) {
        setStage(s=>s==="waiting"?"starting":s);
      }
    };
    const observer=gate?new MutationObserver(start):null;
    observer?.observe(gate!,{attributes:true,attributeFilter:["data-age-confirmed"]});
    document.addEventListener("visibilitychange",start);
    start();
    return ()=>{observer?.disconnect();document.removeEventListener("visibilitychange",start);};
  }, [adFree,destination]);

  const waiting=stage==="waiting";
  useEffect(()=>{
    if(adFree||waiting)return;
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((WAIT_MS - (Date.now() - startedAt)) / 1000));
      setSecondsLeft(remaining);
    }, 150);
    const redirect = window.setTimeout(() => {
      // Keep the interstitial out of the browser's Back history.
      window.location.replace(destination);
    }, WAIT_MS);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(redirect);
    };
  }, [destination,adFree,waiting]);

  useEffect(()=>{
    if(adFree||!preview)return;
    if(stage==="ad" && slot.current){
      return mountWatchAd(slot.current,"preroll",()=>setStage("clip"),undefined,undefined,true);
    }
    if((stage==="starting" || stage==="clip") && player.current){
      player.current.muted=true;
      const video=player.current;
      void video.play().catch(()=>{if(video.isConnected)setStage(s=>s===stage?"failed":s);});
    }
  },[adFree,stage,preview]);

  if(adFree)return null;
  return (
    <div className="min-h-[100dvh] bg-[#0b0d10] pb-14 text-white">
      <main ref={frame} className="mx-auto w-full max-w-[1220px] px-4 pb-16 pt-16 sm:px-6 lg:px-10 lg:pt-20">
        <header className="mb-5 max-w-3xl">
          
          <h1 className="text-3xl font-semibold tracking-[-0.045em] sm:text-5xl">
            Continuing in ... {secondsLeft} {secondsLeft === 1 ? "second" : "seconds"}.
          </h1>
          
          <div
            role="progressbar"
            aria-label="Redirect countdown"
            aria-valuemin={0}
            aria-valuemax={WAIT_SECONDS}
            aria-valuenow={WAIT_SECONDS - secondsLeft}
            className="mt-5 h-1.5 w-full max-w-lg overflow-hidden rounded-full bg-white/10"
          >
            <div
              className="h-full bg-blue-500 transition-[width] duration-150 ease-linear"
              style={{ width: String(((WAIT_SECONDS - secondsLeft) / WAIT_SECONDS) * 100) + "%" }}
            />
          </div>
          
        </header>

        {preview && !waiting && stage!=="failed" && <section aria-label="Short video preview" className="relative mx-auto mb-5 grid aspect-video max-h-[56dvh] w-full max-w-2xl place-items-center overflow-hidden rounded-xl bg-black">
          {/* An independent player, without creator views, recommendations or payout events. */}
          <video ref={player} aria-label="Short preview" playsInline muted loop disablePictureInPicture
            className="absolute inset-0 h-full w-full object-contain"
            poster={preview.poster??undefined} preload="auto" src={preview.src}
            onPlaying={event=>{
              if(stage!=="starting")return;
              // Only request a pre-roll once a real muted clip can play.
              event.currentTarget.pause();
              setStage("ad");
            }}
            onError={()=>setStage("failed")}/>
          {stage==="ad" && <div ref={slot} role="group" aria-label="Advertisement"
            className="absolute inset-0 grid place-items-center bg-black"/>}
        </section>}
        <section aria-label="Sponsored placements" className="grid min-w-0 items-start gap-3 sm:grid-cols-2">
          {[zones.primary,zones.secondary,zones.explore,zones.card,zones.recommendations].map(zone => (
            <div key={zone} className={zone === zones.recommendations ? "min-w-0 sm:col-span-2" : "min-w-0"}>
              <ExoDisplayAd zone={zone} />
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
