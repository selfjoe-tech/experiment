// Inline in the initial document. A failed bootstrap script can prevent React
// from mounting, including any client-side error boundary or useEffect.
export const chunkRecovery = String.raw`(() => {
  const key = "goongram:chunk-reload";
  let edited = false;
  let recovering = false;
  const dirty = event => {
    if (event.target?.matches?.("textarea,select,input:not([type=range]),[contenteditable]")) edited = true;
  };
  addEventListener("input", dirty, true);
  addEventListener("change", dirty, true);

  function recover(src) {
    if (!src || recovering || edited || navigator.onLine === false) return;
    if (/^\/(admin|auth|upload|messages|edit-profile|manage|watermark|download)(\/|$)/.test(location.pathname)) return;
    if (location.hostname.startsWith("messages.")) return;
    try {
      const url = new URL(src, location.href);
      if (url.origin !== location.origin || !/^\/_next\/static\/chunks\/[\w./%-]+\.js$/.test(url.pathname)) return;
      const now = Date.now();
      if (now - Number(sessionStorage.getItem(key) || 0) < 120000) return;
      sessionStorage.setItem(key, String(now));
      recovering = true;
      location.reload();
    } catch {
      // Without a persistent retry guard a missing file could loop forever.
    }
  }
  function failure(message) {
    const match = /Failed to load chunk (\S+)|Loading chunk [^\s]+ failed[^)]*?\(\w+: (\S+?)\)/i.exec(message || "");
    if (match) recover(match[1] || match[2]);
  }
  addEventListener("error", event => {
    if (event.target?.tagName === "SCRIPT") recover(event.target.src);
    else failure(event.message);
  }, true);
  addEventListener("unhandledrejection", event => failure(event.reason?.message || event.reason));
})();`;
