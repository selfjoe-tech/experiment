"use client";
import {useAdFree} from "../components/RewardSession";

import { useEffect, useState } from "react";
import ExoDisplayAd from "../components/ads/ExoDisplayAd";
import {outstreamZone, zones} from "../components/ads/displayPlan";

const WAIT_SECONDS = 5;
const WAIT_MS = WAIT_SECONDS * 1000;

export default function AdBreakClient({ destination }: { destination: string }) {
  const adFree=useAdFree();
  const [secondsLeft, setSecondsLeft] = useState(WAIT_SECONDS);

  useEffect(() => {
    if(adFree){window.location.replace(destination);return}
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
  }, [destination,adFree]);

  if(adFree)return null;
  return (
    <div className="min-h-[100dvh] bg-[#0b0d10] pb-14 text-white">
      <main className="mx-auto w-full max-w-[1220px] px-4 pb-16 pt-16 sm:px-6 lg:px-10 lg:pt-20">
        <header className="mb-9 max-w-3xl">
          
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
              className="h-full bg-pink-500 transition-[width] duration-150 ease-linear"
              style={{ width: String(((WAIT_SECONDS - secondsLeft) / WAIT_SECONDS) * 100) + "%" }}
            />
          </div>
          
        </header>

        {outstreamZone && <div className="mx-auto max-w-2xl">
          <ExoDisplayAd zone={outstreamZone} />
        </div>}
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
