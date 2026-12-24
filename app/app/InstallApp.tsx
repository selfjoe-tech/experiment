"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download } from "lucide-react";
import { usePwa } from "@/app/components/pwa/PwaProvider";

export default function InstallApp() {
  const { device, installed, canPrompt, install } = usePwa();
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"dismissed" | "unavailable" | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  const requestInstall = async () => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setResult(null);
    try {
      // Ask the browser on every tap, even before React has seen the offer.
      const outcome = await install(controller.signal);
      if (outcome !== "accepted") setResult(outcome);
    } finally {
      pending.current = null;
      setBusy(false);
    }
  };

  return <main className="min-h-dvh bg-[#0b0d10] px-5 py-6 text-white sm:px-8">
    <div className="mx-auto max-w-md pb-[env(safe-area-inset-bottom)]">
      <Link prefetch={false} href="/" data-skip-ad-break="true" className="inline-flex items-center gap-2 rounded-lg px-2 py-3 text-sm text-white/65 hover:text-white"><ArrowLeft size={18}/> Back to Goongram</Link>
      <section className="mt-7 rounded-3xl border border-white/10 bg-[#13151a] p-6 text-center sm:p-8">
        <Image unoptimized src="/favicon.png" width={96} height={96} alt="Goongram" priority className="mx-auto h-24 w-24 rounded-3xl object-contain"/>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight">Download Goongram</h1>
        <p className="mt-3 text-sm leading-6 text-white/60">Add the official web app to your home screen. No app store or APK required.</p>
        {installed ? (
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[.04] p-4">
            <CheckCircle2 className="mx-auto text-pink-400" size={28}/>
            <p className="mt-2 text-sm font-semibold">Goongram is installed</p>
            <Link prefetch={false} href="/" data-skip-ad-break="true" className="mt-4 block rounded-xl bg-pink-500 px-4 py-3 text-sm font-semibold">Open Goongram</Link>
          </div>
        ) : <>
          <button type="button" onClick={requestInstall} disabled={busy} aria-busy={busy}
            className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 py-3 text-sm font-semibold hover:bg-pink-400 disabled:opacity-60">
            <Download size={20} aria-hidden="true"/>{busy ? "Opening installer…" : "Download Goongram"}
          </button>
          <p role="status" className="mt-3 min-h-5 text-sm leading-5 text-white/75">
            {result === "dismissed" ? "Installation cancelled." :
              result === "unavailable" && canPrompt ? "Tap Download Goongram to try again." :
              result === "unavailable" && device === "ios" ? "Safari requires Share → Add to Home Screen." :
              result === "unavailable" ? "Installation unavailable here. Try a regular Chrome or Edge tab outside Incognito." :
              null}
          </p>
        </>}
        <p className="mt-5 text-xs text-white/45">An internet connection is required. You may need to sign in again.</p>
      </section>
      <p className="mt-5 text-center text-xs text-white/45">For adults aged 18 and over.</p>
    </div>
  </main>;
}
