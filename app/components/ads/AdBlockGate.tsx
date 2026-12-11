"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ShieldAlert, RefreshCw } from "lucide-react";

type GateState = "checking" | "blocked" | "allowed";

// Keep essential account, legal and upload operations accessible even when
// the publisher's advertising is unavailable.
const EXEMPT = /^\/(?:api|_next|admin|auth|upload|verify|edit-profile|earn|preferences|privacy|terms|contact|ads|logout|reset-password)(?:\/|$)/;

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

async function resourceProbe(signal: AbortSignal): Promise<boolean> {
  // Both files are first-party, non-executable test responses. A provider
  // outage is deliberately not treated as proof of blocking.
  const request = async (path: string) => {
    try {
      const response = await fetch(path, { cache: "no-store", signal });
      return response.ok && (await response.text()).trim() === "goongram-probe"
        ? "ok" : "unknown";
    } catch {
      return signal.aborted ? "unknown" : "failed";
    }
  };
  const [control, bait] = await Promise.all([
    request("/connectivity-probe.txt"),
    request("/ads/ad-banner.txt"),
  ]);
  return control === "ok" && bait === "failed";
}

function AdAccessCheck({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    const timeout = window.setTimeout(() => abort.abort(), 1800);
    const timer = window.setTimeout(async () => {
      try {
        // Recheck after a short delay to let browser cosmetic filters apply.
        const cosmetic = cosmeticProbe();
        const resource = cosmetic ? false : await resourceProbe(abort.signal);
        if (active) setState(cosmetic || resource ? "blocked" : "allowed");
      } catch {
        if (active) setState("allowed");
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
      abort.abort();
    };
  }, [attempt]);

  const recheck = () => {
    setState("checking");
    setAttempt(value => value + 1);
  };

  // Keep content in the initial server output for discovery, but prevent
  // interaction and visibility during the check. Unmount on confirmed block.
  return (
    <>
      {state !== "blocked" && (
        <div hidden={state !== "allowed"} inert={state !== "allowed"} aria-hidden={state !== "allowed"}>
          {children}
        </div>
      )}
      {state !== "allowed" && (
        <div className="fixed inset-0 z-[250] grid place-items-center overflow-y-auto bg-[#08080b] p-5 text-white">
          {state === "checking" ? (
            <div role="status" className="flex flex-col items-center gap-4 text-sm text-white/65">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-pink-500"/>
              Checking advertising availability…
            </div>
          ) : (
            <section role="alertdialog" aria-modal="true" aria-labelledby="adblock-title" aria-describedby="adblock-description" className="w-full max-w-[430px] rounded-2xl border border-white/10 bg-[#14151a] p-7 text-center shadow-2xl sm:p-10">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-pink-500/10 text-pink-400"><ShieldAlert size={32}/></div>
              <h1 id="adblock-title" className="mt-5 text-2xl font-semibold">Ad blocker detected</h1>
              <p id="adblock-description" className="mt-3 text-sm leading-6 text-white/65">Goongram relies on advertising to remain free and support its creators. Disable your ad blocker or allow ads for goongram.com to continue.</p>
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
