"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Device = "ios" | "android" | "desktop";
type InstallResult = "accepted" | "dismissed";
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: InstallResult }>;
}
type PwaState = {
  ready: boolean;
  device: Device;
  installed: boolean;
  canPrompt: boolean;
  install: () => Promise<InstallResult | "unavailable">;
};
const PwaContext = createContext<PwaState>({
  ready: false, device: "desktop", installed: false, canPrompt: false,
  install: async () => "unavailable",
});
export function usePwa() { return useContext(PwaContext); }

export default function PwaProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [device, setDevice] = useState<Device>("desktop");
  const [installed, setInstalled] = useState(false);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const iosStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const syncDisplay = () => setInstalled(standalone.matches || iosStandalone());
    const capturePrompt = (event: Event) => {
      // Leave the browser's install UI available. /app can also prompt from a
      // user gesture until this one-shot event has been consumed.
      const offer = event as InstallPromptEvent;
      setPromptEvent(offer);
      const clear = () => setPromptEvent(current => current === offer ? null : current);
      void offer.userChoice?.then(clear, clear);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", onInstalled);
    standalone.addEventListener("change", syncDisplay);
    syncDisplay();
    const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setDevice(ios ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desktop");
    setReady(true);
    if (window.isSecureContext && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => { /* Manual installation remains available. */ });
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", onInstalled);
      standalone.removeEventListener("change", syncDisplay);
    };
  }, []);

  const install = async (): Promise<InstallResult | "unavailable"> => {
    if (!promptEvent) return "unavailable";
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
      return choice.outcome;
    } catch {
      return "unavailable";
    } finally {
      setPromptEvent(current => current === promptEvent ? null : current);
    }
  };

  return <PwaContext.Provider value={{ ready, device, installed, canPrompt: Boolean(promptEvent), install }}>
    {children}
  </PwaContext.Provider>;
}
