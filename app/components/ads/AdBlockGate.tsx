"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AD_SCRIPT_URL, decideAdAccess, type AccessDecision } from "@/lib/adAccess";
import { usePathname } from "next/navigation";
import { isAdAccessExempt, isUnsupportedBrowser } from "@/lib/browserAccess";
import { ShieldAlert, RefreshCw, WifiOff } from "lucide-react";

type GateState = "checking" | AccessDecision;


function cosmeticProbe(): boolean {
  const control = document.createElement("div");
  const bait = document.createElement("div");
  bait.className = "adsbox ad-banner adsbygoogle ad-unit advertisement";
  for (const node of [control, bait]) {
    node.setAttribute("aria-hidden", "true");
    node.style.cssText = "position:absolute;left:-10000px;top:0;width:32px;height:32px;pointer-events:none;";
    document.body.appendChild(node);
  }
  try {
    const hidden = (node: HTMLElement) => {
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return !node.isConnected || style.display === "none" || style.visibility === "hidden" || rect.width === 0 || rect.height === 0;
    };
    return !hidden(control) && hidden(bait);
  } finally {
    control.remove();
    bait.remove();
  }
}

async function isDeniedBrowser(): Promise<boolean> {
  const browser = navigator as Navigator & {
    brave?: { isBrave?: () => Promise<boolean> };
    userAgentData?: { brands?: { brand: string }[] };
  };
  const brands = browser.userAgentData?.brands?.map(entry => '"' + entry.brand + '"').join(", ") ?? "";
  if (isUnsupportedBrowser(browser.userAgent, brands)) return true;
  try {
    return await Promise.race([
      browser.brave?.isBrave?.() ?? Promise.resolve(false),
      new Promise<boolean>(resolve => window.setTimeout(() => resolve(false), 1000)),
    ]);
  } catch { return false; }
}

async function textProbe(path: string, signal: AbortSignal) {
  try {
    const response = await fetch(path, { cache: "no-store", signal });
    return response.ok && (await response.text()).trim() === "goongram-probe" ? "ok" : "unknown";
  } catch { return signal.aborted ? "unknown" : "failed"; }
}

async function vendorProbe(signal: AbortSignal) {
  try {
    // No credentials, no script execution, no ad request or impression.
    const response = await fetch(AD_SCRIPT_URL, {
      mode: "no-cors", credentials: "omit", cache: "no-store", signal,
    });
    return response.type === "opaque" || response.ok;
  } catch { return false; }
}

async function providerHealthy(signal: AbortSignal) {
  try {
    const response = await fetch("/api/connectivity/provider", { signal, cache: "no-store" });
    return response.ok && (await response.json()).healthy === true;
  } catch { return false; }
}

function livePlacementHidden() {
  // Only inspect mounted placements that were actually queued. Empty/no-fill
  // ads, responsive hidden ancestors and unmounted/closed ads are not evidence.
  for (const wrapper of document.querySelectorAll<HTMLElement>("[data-juicy-zone]")) {
    if (!["queued", "markup-present"].includes(wrapper.dataset.adStatus ?? "")) continue;
    const node = wrapper.querySelector("ins");
    if (!node || !wrapper.parentElement?.getClientRects().length) continue;
    const hidden = (element: HTMLElement) => {
      const style = getComputedStyle(element);
      return style.display === "none" || style.visibility === "hidden";
    };
    if (hidden(wrapper) || (wrapper.getBoundingClientRect().width > 0 && hidden(node))) return true;
  }
  return false;
}

function waitForLoader(signal: AbortSignal): Promise<boolean> {
  const status = () => document.documentElement.dataset.juicyLoader;
  if (status() === "loaded") return Promise.resolve(true);
  if (status() === "error" || signal.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const finish = (ok: boolean) => {
      window.removeEventListener("goongram:juicy-loader", changed);
      signal.removeEventListener("abort", aborted);
      resolve(ok);
    };
    const changed = () => { if (status() === "loaded" || status() === "error") finish(status() === "loaded"); };
    const aborted = () => finish(false);
    window.addEventListener("goongram:juicy-loader", changed);
    signal.addEventListener("abort", aborted, { once: true });
    changed();
    if (signal.aborted) aborted();
  });
}

async function checkAccess(signal: AbortSignal, mounted: boolean): Promise<AccessDecision> {
  if (await isDeniedBrowser()) return "unsupported";
  if (cosmeticProbe() || (mounted && livePlacementHidden())) return "blocked";
  if (!navigator.onLine) return "unavailable";
  const probeSignal = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
  const [control, bait, vendor] = await Promise.all([
    textProbe("/connectivity-probe.txt", probeSignal),
    textProbe("/ads/ad-banner.txt", probeSignal),
    vendorProbe(probeSignal),
  ]);
  if (probeSignal.aborted || control !== "ok" || bait === "unknown") return "unavailable";
  const firstPartyBlocked = control === "ok" && bait === "failed";
  if (firstPartyBlocked) return "blocked";
  // Initial preflight verifies the vendor URL without executing the script.
  // The real loader runs only after the ad-bearing document is mounted.
  const loaderSignal = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  const loaderReady = !mounted || await waitForLoader(loaderSignal);
  if (loaderSignal.aborted) return "unavailable";
  const vendorReachable = vendor && loaderReady;
  let healthy = false;
  if (!vendorReachable && control === "ok") {
    healthy = await providerHealthy(AbortSignal.any([signal, AbortSignal.timeout(4500)]));
    // Retry the browser request once before classifying a transient failure.
    if (healthy && loaderReady) {
      const retrySignal = AbortSignal.any([signal, AbortSignal.timeout(3500)]);
      if (await vendorProbe(retrySignal)) return "allowed";
      if (retrySignal.aborted) return "unavailable";
    }
  }
  return decideAdAccess({ brave: false, cosmetic: false, firstPartyBlocked,
    vendorReachable, controlReachable: control === "ok", vendorHealthy: healthy });
}

function AdAccessCheck({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>("checking");
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(false);
  const locked = useRef(false);

  useEffect(() => {
    let active = true;
    let running = false;
    let verifyTimer: number | undefined;
    const abort = new AbortController();
    const run = async () => {
      if (running || locked.current || document.visibilityState !== "visible") return;
      running = true;
      try {
        const result = await checkAccess(abort.signal, mounted.current);
        if (!active) return;
        // Strict policy: never grant access when ad availability is unverified.
        // Distinguish connectivity/provider failures from confirmed blocking.
        const next = result;
        const firstMount = next === "allowed" && !mounted.current;
        if (next === "allowed") mounted.current = true;
        else locked.current = true;
        setState(next);
        // Verify actual script execution immediately after mounting; the
        // timed check also catches a loader that never emits an event.
        if (firstMount) verifyTimer = window.setTimeout(() => { void run(); }, 50);
      } catch {
        if (active) { locked.current = true; setState("unavailable"); }
      } finally { running = false; }
    };
    const timer = window.setTimeout(run, 180);
    const interval = window.setInterval(run, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") void run(); };
    const onLoader = () => {
      if (mounted.current) void run();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("goongram:juicy-loader", onLoader);
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (verifyTimer !== undefined) window.clearTimeout(verifyTimer);
      window.clearInterval(interval);
      abort.abort();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("goongram:juicy-loader", onLoader);
    };
  }, [attempt]);

  const recheck = () => {
    // A previously mounted document has one-use ad zones; reload so that
    // legitimate placements can initialize normally after disabling a blocker.
    if (mounted.current || document.documentElement.dataset.juicyLoader === "error") { window.location.reload(); return; }
    locked.current = false;
    setState("checking");
    setAttempt(value => value + 1);
  };

  // Mount publisher ads and media only after the check passes. Do not
  // initialize advertising inventory in a hidden document subtree.
  return (
    <>
      {state === "allowed" && children}
      {state !== "allowed" && (
        <div className="fixed inset-0 z-[250] grid place-items-center overflow-y-auto bg-[#08080b] p-5 text-white">
          {state === "checking" ? (
            <div role="status" className="flex flex-col items-center gap-4 text-sm text-white/65">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-pink-500"/>
              
            </div>
          ) : (
            <section role="alertdialog" aria-modal="true" aria-labelledby="adblock-title" aria-describedby="adblock-description" className="w-full max-w-[430px] rounded-2xl border border-white/10 bg-[#14151a] p-7 text-center shadow-2xl sm:p-10">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-pink-500/10 text-pink-400">{state === "unavailable" ? <WifiOff size={32}/> : <ShieldAlert size={32}/>}</div>
              <h1 id="adblock-title" className="mt-5 text-2xl font-semibold">{state === "unsupported" ? "Unsupported browser" : state === "unavailable" ? "Slow internet" : "Ad blocker detected"}</h1>
              <p id="adblock-description" className="mt-3 text-sm leading-6 text-white/65">{state === "unsupported" ? "This browser is not supported by Goongram." : state === "unavailable" ? "Please check your internet connection." : "Goongram relies on advertising to remain free and support its creators. Disable your ad blocker or allow ads for goongram.com to continue."}</p>
              {state !== "unsupported" && <>
              <button autoFocus type="button" onClick={recheck} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 text-sm font-semibold text-white hover:bg-pink-600 focus-visible:outline-2 focus-visible:outline-white"><RefreshCw size={17}/> Check again</button>
              {state === "blocked" && <p className="mt-4 text-xs text-white/45">You can also reload the page after changing your browser settings.</p>}
              </>}
            </section>
          )}
        </div>
      )}
    </>
  );
}

export default function AdBlockGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (process.env.NEXT_PUBLIC_ADBLOCK_GATE_DISABLED === "true" || isAdAccessExempt(pathname)) return <>{children}</>;
  return <AdAccessCheck>{children}</AdAccessCheck>;
}
