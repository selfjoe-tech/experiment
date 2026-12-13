"use client";

import type { MouseEvent } from "react";
import { Home, Upload } from "lucide-react";

function openForeground(event: MouseEvent<HTMLAnchorElement>) {
  // Preserve native Ctrl/Cmd-click, Shift-click and browser context menus.
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const href = event.currentTarget.href;
  // Open synchronously within the user's click, before any asynchronous work.
  // Request foreground focus; browser and device preferences have final say.
  const tab = window.open("about:blank", "_blank");
  if (!tab) return; // Keep the ordinary target="_blank" link as a fallback.
  event.preventDefault();
  tab.opener = null;
  tab.location.replace(href);
  try { tab.focus(); } catch { /* Browser may decline foreground focus. */ }
}

export default function WhileYouWait() {
  const linkClass = "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white transition hover:border-pink-400/70 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-pink-400";
  return (
    <section aria-label="While you wait" className="space-y-3 rounded-xl border border-white/10 bg-white/[.04] p-4">
      <h3 className="text-sm font-semibold text-white">While you wait</h3>
      <div className="flex flex-wrap gap-2">
        <a href="/" target="_blank" rel="noopener noreferrer" onClick={openForeground} className={linkClass}>
          <Home size={17} aria-hidden="true"/> Home
        </a>
        <a href="/upload" target="_blank" rel="noopener noreferrer" onClick={openForeground} className={linkClass}>
          <Upload size={17} aria-hidden="true"/> Upload another
        </a>
      </div>
      <p className="text-xs leading-5 text-white/55">Opens in a new tab. Keep this upload tab open until it finishes.</p>
    </section>
  );
}
