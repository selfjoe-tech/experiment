"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download, Share, SquarePlus, Smartphone } from "lucide-react";
import { usePwa } from "@/app/components/pwa/PwaProvider";

export default function InstallApp() {
  const { ready, device, installed, canPrompt, install } = usePwa();
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const requestInstall = async () => {
    if (pending.current) return;
    if (device === "ios" && !canPrompt) {
      setManual(true);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setManual(false);
    try {
      const result = await install(controller.signal);
      if (result === "unavailable" && !controller.signal.aborted) {
        setManual(true);
      }
    } finally {
      pending.current = null;
      setBusy(false);
    }
  };

  return <main className="min-h-dvh bg-[#0b0d10] px-4 py-3 text-white sm:px-8 sm:py-6">
    <div className="mx-auto max-w-md pb-[env(safe-area-inset-bottom)]">
      <Link prefetch={false} href="/" data-skip-ad-break="true" className="inline-flex items-center gap-2 rounded-lg px-2 py-3 text-sm text-white/65 hover:text-white"><ArrowLeft size={18}/> Back to Goongram</Link>
      <section className="mt-3 rounded-3xl border border-white/10 bg-[#13151a] p-5 text-center sm:mt-7 sm:p-8">
        <Image unoptimized src="/favicon.png" width={96} height={96} alt="Goongram" priority className="mx-auto h-16 w-16 rounded-2xl object-contain sm:h-24 sm:w-24 sm:rounded-3xl"/>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Download Goongram</h1>
        <p className="mt-3 text-sm leading-6 text-white/60">Add Goongram to your home screen.</p>
        {installed ? (
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[.04] p-4">
            <CheckCircle2 className="mx-auto text-pink-400" size={28}/>
            <p className="mt-2 text-sm font-semibold">Goongram is installed</p>
            <Link prefetch={false} href="/" data-skip-ad-break="true" className="mt-4 block rounded-xl bg-pink-500 px-4 py-3 text-sm font-semibold">Open Goongram</Link>
          </div>
        ) : <>
          <button type="button" onClick={requestInstall} disabled={busy} aria-busy={busy}
            aria-describedby="install-status" data-testid="install-goongram"
            className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 py-3 text-sm font-semibold hover:bg-pink-400 disabled:opacity-70">
            <Download size={20} aria-hidden="true"/>
            {busy ? (canPrompt ? "Opening installer…" : "Checking installation…") : "Install Goongram"}
          </button>
          <p id="install-status" role="status" className="mt-3 text-sm leading-5 text-white/75">
            {ready && !busy && (canPrompt ? (manual ? "Installation is ready. Tap Install Goongram." : null)
              : device === "ios" ? (manual ? "In Safari, tap Share, then Add to Home Screen." : "iPhone and iPad use Safari’s Share menu.")
              : manual ? "Chrome hasn’t offered direct installation yet. You can install from its menu."
              : "Open this page in a regular Chrome tab outside Incognito. You can also install from the Chrome menu.")}
          </p>
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[.025] p-4 text-left">
            <h2 className="flex items-center gap-2 font-semibold"><Smartphone size={19}/>{device === "ios" ? "Install on iPhone or iPad" : device === "android" ? "Install on Android" : "Install on your device"}</h2>
            {device === "ios" ? <ol className="mt-4 space-y-4 text-sm text-white/75">
              <li className="flex gap-3"><span className="text-pink-400">1.</span><span>Open this page in Safari, then tap <strong>Share</strong> <Share size={16} className="inline align-text-bottom"/>.</span></li>
              <li className="flex gap-3"><span className="text-pink-400">2.</span><span>Choose <strong>Add to Home Screen</strong> <SquarePlus size={16} className="inline align-text-bottom"/>.</span></li>
              <li className="flex gap-3"><span className="text-pink-400">3.</span><span>Enable <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</span></li>
            </ol> : <ol className="mt-4 space-y-3 text-sm leading-6 text-white/75">
              <li>1. Open the three-dot menu in Chrome.</li>
              {device === "android" ? (
                <li>2. Tap <strong>Install and create shortcut</strong> or <strong>Add to Home screen</strong>.</li>
              ) : (
                <li>2. Select <strong>Cast, save, and share</strong>, then <strong>Install page as app</strong>.</li>
              )}
              <li>3. Select <strong>Install</strong> to confirm.</li>
            </ol>}
            <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-5 text-white/50">If you opened this link inside another app, copy the link and paste it into {device === "ios" ? "Safari" : "Chrome"}.</p>
          </div>
        </>}
        <p className="mt-5 text-xs text-white/45">You’ll need an internet connection. You can use your existing account.</p>
      </section>
      <p className="mt-5 text-center text-xs text-white/45">For adults aged 18 and over.</p>
    </div>
  </main>;
}
