"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { hasInstaller, promptInstall, subscribeInstaller } from "@/lib/installOffer";

type Device = "ios" | "android" | "desktop";
type InstallResult = "accepted" | "dismissed";
type PwaState = {
  ready: boolean;
  device: Device;
  installed: boolean;
  canPrompt: boolean;
  install: (signal: AbortSignal) => Promise<InstallResult | "unavailable">;
};
const PwaContext = createContext<PwaState>({
  ready: false, device: "desktop", installed: false, canPrompt: false,
  install: async () => "unavailable",
});
export function usePwa() { return useContext(PwaContext); }

const subscribeDevice = () => () => {};
function currentDevice(): Device {
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desktop";
}

export default function PwaProvider({ children }: { children: ReactNode }) {
  const platform = useSyncExternalStore(subscribeDevice, currentDevice, () => null);
  const [installed, setInstalled] = useState(false);
  const canPrompt = useSyncExternalStore(subscribeInstaller, hasInstaller, () => false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const iosStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const syncDisplay = () => setInstalled(standalone.matches || iosStandalone());
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    standalone.addEventListener("change", syncDisplay);
    syncDisplay();
    if (window.isSecureContext && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => { /* Manual installation remains available. */ });
    }
    return () => {
      window.removeEventListener("appinstalled", onInstalled);
      standalone.removeEventListener("change", syncDisplay);
    };
  }, []);

  const install = async (signal: AbortSignal) => {
    const outcome = await promptInstall(signal);
    if (outcome === "accepted") setInstalled(true);
    return outcome;
  };

  return <PwaContext.Provider value={{ ready: platform !== null, device: platform ?? "desktop", installed, canPrompt, install }}>
    {children}
  </PwaContext.Provider>;
}
