"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AD_SCRIPT_URL, decideAdAccess, type AccessDecision } from "@/lib/adAccess";
import { usePathname } from "next/navigation";
import { ShieldAlert, RefreshCw } from "lucide-react";

type GateState = "checking" | AccessDecision;

// Keep essential account, legal and upload operations accessible even when
// the publisher's advertising is unavailable.
const EXEMPT = /^\/(?:api|_next|admin|auth|app|upload|verify|edit-profile|earn|preferences|privacy|terms|contact|ads|logout|reset-password)(?:\/|$)/;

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

async function isBrave(): Promise<boolean> {
  const browser = navigator as Navigator & {
    brave?: { isBrave?: () => Promise<boolean> };
    userAgentData?: { brands?: { brand: string }[] };
  };
  if (/\\bBrave\\//i.test(browser.userAgent) ||
      browser.userAgentData?.brands?.some(entry => entry.brand.toLowerCase() === "brave")) return true;
  try {
    return await Promise.race([
      browser.brave?.isBrave?.() ?? Promise.resolve(false),
      new Promise<boolean>(resolve => window.setTimeout(() => resolve(false), 700)),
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

async function checkAccess(signal: AbortSignal, mounted: boolean): Promise<AccessDecision> {
  if (await isBrave()) return "brave";
  if (cosmeticProbe() || (mounted && livePlacementHidden())) return "blocked";
  const probeSignal = AbortSignal.any([signal, AbortSignal.timeout(3500)]);
  const [control, bait, vendor] = await Promise.all([
    textProbe("/connectivity-probe.txt", probeSignal),
    textProbe("/ads/ad-banner.txt", probeSignal),
    vendorProbe(probeSignal),
  ]);
  const firstPartyBlocked = control === "ok" && bait === "failed";
  if (firstPartyBlocked) return "blocked";
  const loaderFailed = mounted && document.documentElement.dataset.juicyLoader === "error";
  const vendorReachable = vendor && !loaderFailed;
  let healthy = false;
  if (!vendorReachable && control === "ok") {
    healthy = await providerHealthy(AbortSignal.any([signal, AbortSignal.timeout(4500)]));
    // Retry the browser request once before classifying a transient failure.
    if (healthy && !loaderFailed && await vendorProbe(AbortSignal.any([signal, AbortSignal.timeout(3000)]))) return "allowed";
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
    const abort = new AbortController();
    const run = async () => {
      if (running || locked.current || document.visibilityState !== "visible") return;
      running = true;
      try {
        const result = await checkAccess(abort.signal, mounted.current);
        if (!active) return;
        // A confirmed provider outage or uncertain network must not be labeled
        // ad blocking. Existing sessions remain usable during an outage.
        const next = result === "unavailable" ? "allowed" : result;
        if (next === "allowed") mounted.current = true;
        else locked.current = true;
        setState(next);
      } catch {
        if (active) { mounted.current = true; setState("allowed"); }
      } finally { running = false; }
    };
    const timer = window.setTimeout(run, 180);
    const interval = window.setInterval(run, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") void run(); };
    const onLoader = () => {
      if (document.documentElement.dataset.juicyLoader === "error") void run();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("goongram:juicy-loader", onLoader);
    return () => {
      active = false;
      window.clearTimeout(timer);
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
    if (mounted.current) { window.location.reload(); return; }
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
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-pink-500/10 text-pink-400"><ShieldAlert size={32}/></div>
              <h1 id="adblock-title" className="mt-5 text-2xl font-semibold">{state === "brave" ? "Unsupported browser" : "Ad blocker detected"}</h1>
              <p id="adblock-description" className="mt-3 text-sm leading-6 text-white/65">{state === "brave" ? "Goongram does not support Brave. Please open goongram.com in another browser with ads enabled." : "Goongram relies on advertising to remain free and support its creators. Disable your ad blocker or allow ads for goongram.com to continue."}</p>
              <button autoFocus type="button" onClick={recheck} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 text-sm font-semibold text-white hover:bg-pink-600 focus-visible:outline-2 focus-visible:outline-white"><RefreshCw size={17}/> Check again</button>
              <p className="mt-4 text-xs text-white/45">You can also reload the page after changing your browser settings.</p>
            </section>
          )}
        </div>
      )}
    </>
  );
}

export default function AdBlockGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (process.env.NEXT_PUBLIC_ADBLOCK_GATE_DISABLED === "true" || EXEMPT.test(pathname)) return <>{children}</>;
  return <AdAccessCheck>{children}</AdAccessCheck>;
}
