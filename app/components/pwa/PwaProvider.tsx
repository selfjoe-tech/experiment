"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { canInstall, requestInstallation } from "@/lib/pwaInstall";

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

// The platform is stable for the lifetime of a document.
const subscribeDevice = () => () => {};
function currentDevice(): Device {
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desktop";
}

export default function PwaProvider({ children }: { children: ReactNode }) {
  const platform = useSyncExternalStore(subscribeDevice, currentDevice, () => null);
  const [installed, setInstalled] = useState(false);
  const [canPrompt, setCanPrompt] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const iosStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const syncDisplay = () => setInstalled(standalone.matches || iosStandalone());
    const syncPrompt = () => setCanPrompt(canInstall());
    const onInstalled = () => {
      setInstalled(true);
      setCanPrompt(false);
    };
    window.addEventListener("goongram:installchange", syncPrompt);
    syncPrompt();
    window.addEventListener("appinstalled", onInstalled);
    standalone.addEventListener("change", syncDisplay);
    syncDisplay();
    if (window.isSecureContext && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => { /* Manual installation remains available. */ });
    }
    return () => {
      window.removeEventListener("goongram:installchange", syncPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      standalone.removeEventListener("change", syncDisplay);
    };
  }, []);

  const install = async (signal: AbortSignal): Promise<InstallResult | "unavailable"> => {
    const result = await requestInstallation(signal);
    if (result === "accepted") setInstalled(true);
    setCanPrompt(canInstall());
    return result;
  };

  return <PwaContext.Provider value={{ ready: platform !== null, device: platform ?? "desktop", installed, canPrompt, install }}>
    {children}
  </PwaContext.Provider>;
}
