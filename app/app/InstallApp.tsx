"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowLeft, CheckCircle2, Download, Share, SquarePlus, Smartphone } from "lucide-react";
import { usePwa } from "@/app/components/pwa/PwaProvider";

export default function InstallApp() {
  const { ready, device, installed, canPrompt, install } = usePwa();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const requestInstall = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await install();
      if (outcome !== "accepted") setMessage("You can also install using the browser menu below.");
    } finally { setBusy(false); }
  };

  return <main className="min-h-dvh bg-[#0b0d10] px-5 py-6 text-white sm:px-8">
    <div className="mx-auto max-w-md pb-[env(safe-area-inset-bottom)]">
      <a href="/" data-skip-ad-break="true" className="inline-flex items-center gap-2 rounded-lg px-2 py-3 text-sm text-white/65 hover:text-white"><ArrowLeft size={18}/> Back to Goongram</a>
      <section className="mt-7 rounded-3xl border border-white/10 bg-[#13151a] p-6 text-center sm:p-8">
        <Image unoptimized src="/favicon.png" width={96} height={96} alt="Goongram" priority className="mx-auto h-24 w-24 rounded-3xl object-contain"/>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight">Download Goongram</h1>
        <p className="mt-3 text-sm leading-6 text-white/60">Add the official web app to your home screen. No app store or APK required.</p>
        {!ready ? <p role="status" className="mt-6 text-sm text-white/60">Checking installation options…</p> : installed ? (
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[.04] p-4">
            <CheckCircle2 className="mx-auto text-pink-400" size={28}/>
            <p className="mt-2 text-sm font-semibold">Goongram is installed</p>
            <a href="/" data-skip-ad-break="true" className="mt-4 block rounded-xl bg-pink-500 px-4 py-3 text-sm font-semibold">Open Goongram</a>
          </div>
        ) : <>
          {canPrompt && <button type="button" onClick={requestInstall} disabled={busy} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 py-3 text-sm font-semibold hover:bg-pink-400 disabled:opacity-60"><Download size={20}/>{busy ? "Opening installer…" : "Install Goongram"}</button>}
          {!canPrompt && device !== "ios" && !message && (
            <div role="status" className="mt-6 rounded-xl border border-sky-400/30 bg-sky-400/10 px-4 py-3 text-sm leading-6">
              <p className="font-semibold">No install button? Open this page in Google Chrome.</p>
              <p className="text-white/75">Use a regular tab outside Incognito. Already in Chrome? Follow the steps below.</p>
            </div>
          )}
          {message && <p role="status" className="mt-3 text-xs text-white/60">{message}</p>}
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
        <p className="mt-5 text-xs text-white/45">An internet connection is required. Existing accounts work in the app; you may need to sign in again.</p>
      </section>
      <p className="mt-5 text-center text-xs text-white/45">For adults aged 18 and over.</p>
    </div>
  </main>;
}
