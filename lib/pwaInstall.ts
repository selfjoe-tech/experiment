// This runs in the document head. An install offer can arrive before hydration
// or while the user is still on a different page in the same document.
export const captureInstallOffer = `
  window.addEventListener("beforeinstallprompt", function (event) {
    if (typeof event.prompt !== "function") return;
    if (location.pathname === "/app") event.preventDefault();
    window.__goongramInstallOffer = event;
    function clear() {
      if (window.__goongramInstallOffer === event) {
        delete window.__goongramInstallOffer;
        window.dispatchEvent(new Event("goongram:installchange"));
      }
    }
    if (event.userChoice) event.userChoice.then(clear, clear);
    window.dispatchEvent(new Event("goongram:installchange"));
  });
  window.addEventListener("appinstalled", function () {
    delete window.__goongramInstallOffer;
  });
`;

type Choice = "accepted" | "dismissed";
interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: Choice }>;
}
declare global {
  interface Window {
    __goongramInstallOffer?: InstallOffer;
  }
}

function webInstall() {
  const browser = navigator as Navigator & { install?: () => Promise<unknown> };
  return typeof browser.install === "function" ? browser.install.bind(browser) : null;
}

export function canInstall() {
  return Boolean(window.__goongramInstallOffer || webInstall());
}

// A first tap can itself make the site eligible. Only use an offer arriving
// during this tap's transient activation, while the page is still visible.
function waitForOffer(signal: AbortSignal) {
  return new Promise<boolean>(resolve => {
    const finish = (allowed: boolean) => {
      clearTimeout(timer);
      window.removeEventListener("goongram:installchange", onChange);
      window.removeEventListener("pagehide", cancel);
      signal.removeEventListener("abort", cancel);
      resolve(allowed);
    };
    const cancel = () => finish(false);
    const onChange = () => {
      if (canInstall()) finish(navigator.userActivation.isActive && !document.hidden);
    };
    const timer = setTimeout(cancel, 2500);
    window.addEventListener("goongram:installchange", onChange);
    window.addEventListener("pagehide", cancel);
    signal.addEventListener("abort", cancel);
  });
}

export async function requestInstallation(signal?: AbortSignal): Promise<Choice | "unavailable"> {
  if (signal?.aborted) return "unavailable";
  if (signal && !canInstall() && navigator.userActivation?.isActive && "onbeforeinstallprompt" in window) {
    if (!await waitForOffer(signal) || signal.aborted) return "unavailable";
  }
  const install = webInstall();
  const offer = window.__goongramInstallOffer;
  // Consume the offer before awaiting. A later offer is a separate gesture.
  delete window.__goongramInstallOffer;
  try {
    if (install) {
      await install();
      return "accepted";
    }
    if (!offer) return "unavailable";
    await offer.prompt();
    return (await offer.userChoice).outcome;
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "dismissed" : "unavailable";
  }
}
