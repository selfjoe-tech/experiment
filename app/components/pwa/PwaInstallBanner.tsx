"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";
import { usePwa } from "./PwaProvider";

const DISMISS_KEY = "goongram:pwa-banner-dismissed";
const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

export default function PwaInstallBanner() {
  const { ready, device, installed } = usePwa();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try {
      const last = Number(localStorage.getItem(DISMISS_KEY) || "0");
      setDismissed(last > 0 && Date.now() - last < DISMISS_MS);
    } catch { setDismissed(false); }
  }, []);
  if (!ready || installed || device === "desktop" || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
  };

  return <aside aria-label="Install the app" className="mx-3 my-3 flex items-center gap-3 rounded-xl border border-white/10 bg-[#17181d] p-3 lg:hidden">
    <Image src="/favicon.png" unoptimized width={44} height={44} alt="" className="h-11 w-11 shrink-0 rounded-lg object-contain"/>
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold">Get the Goongram app</p>
      <p className="mt-0.5 text-xs text-white/55">Install it on your home screen.</p>
    </div>
    <Link href="/app" prefetch={false} data-client-navigation="true" className="shrink-0 rounded-lg bg-pink-500 px-3 py-2.5 text-xs font-semibold text-white">Install</Link>
    <button type="button" aria-label="Dismiss app banner" onClick={dismiss} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/60 hover:bg-white/10"><X size={17}/></button>
  </aside>;
}
