// Chrome can fire beforeinstallprompt before the app shell has hydrated.
// Keep the one-use event for this document, including client-side navigation.
export const installBootstrap = `
(() => {
  const notify = () => window.dispatchEvent(new Event("goongram:installchange"));
  window.addEventListener("beforeinstallprompt", event => {
    if (typeof event.prompt !== "function") return;
    event.preventDefault();
    window.goongramOffer = event;
    const clear = () => {
      if (window.goongramOffer === event) {
        delete window.goongramOffer;
        notify();
      }
    };
    event.userChoice?.then(clear, clear);
    notify();
  });
  window.addEventListener("appinstalled", () => {
    delete window.goongramOffer;
    notify();
  });
})();
`;

type Outcome = "accepted" | "dismissed";
interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{outcome: Outcome}>;
}
declare global {
  interface Window { goongramOffer?: InstallOffer }
}

function nativeInstaller() {
  const browser = navigator as Navigator & { install?: () => Promise<unknown> };
  return typeof browser.install === "function" ? browser.install.bind(browser) : null;
}

export function hasInstaller() {
  return Boolean(window.goongramOffer || nativeInstaller());
}

export function subscribeInstaller(notify: () => void) {
  window.addEventListener("goongram:installchange", notify);
  return () => window.removeEventListener("goongram:installchange", notify);
}

// A tap itself can make the browser offer installation. Don't open a
// delayed prompt after the user has left or the gesture has expired.
function waitForOffer(signal: AbortSignal) {
  return new Promise<boolean>(resolve => {
    const complete = (useOffer: boolean) => {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener("abort", cancel);
      window.removeEventListener("pagehide", cancel);
      resolve(useOffer);
    };
    const cancel = () => complete(false);
    const unsubscribe = subscribeInstaller(() => {
      if (hasInstaller()) complete(navigator.userActivation.isActive && !document.hidden);
    });
    const timer = setTimeout(cancel, 2500);
    signal.addEventListener("abort", cancel);
    window.addEventListener("pagehide", cancel);
  });
}

export async function promptInstall(signal: AbortSignal): Promise<Outcome | "unavailable"> {
  if (signal.aborted) return "unavailable";
  if (!hasInstaller() && navigator.userActivation?.isActive && "onbeforeinstallprompt" in window) {
    if (!await waitForOffer(signal) || signal.aborted) return "unavailable";
  }
  try {
    const offer = window.goongramOffer;
    if (offer) {
      delete window.goongramOffer;
      window.dispatchEvent(new Event("goongram:installchange"));
      await offer.prompt();
      return (await offer.userChoice).outcome;
    }
    const install = nativeInstaller();
    if (!install) return "unavailable";
    await install();
    return "accepted";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "dismissed" : "unavailable";
  }
}
