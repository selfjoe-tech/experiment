"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import PolicyLinks from "../PolicyLinks";
import { LongLogo } from "../icons/LongLogo";

export default function AuthDialog({title,children}:{title:string;children:ReactNode}) {
  const router = useRouter();
  const raw = useSearchParams().get("redirect") || "/";
  const redirect = raw.startsWith("/") && !raw.startsWith("//") && !/[\\\x00-\x1f]/.test(raw) ? raw : "/";
  function close() {
    if (window.history.length > 1) router.back();
    else router.replace(redirect);
  }

  // These are standalone routes. A modal focus trap can block provider UI
  // rendered outside the card, and a portal escapes the age gate's inert tree.
  return (
    <main aria-label={title}
      className="flex min-h-dvh flex-col items-center bg-[#0b0d10] px-3 py-6 text-white sm:py-10"
      onClick={event=>{ if (event.target === event.currentTarget) close(); }}
      onKeyDown={event=>{ if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <div className="social-auth-panel dark my-auto w-full min-w-0 max-w-[440px]">
        <div className="relative min-w-0 rounded-2xl border border-white/15 bg-[#14161a] shadow-2xl">
          <button type="button" onClick={close} aria-label="Close"
            className="absolute right-2 top-2 grid size-10 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-[#8ea4ff]">
            <X size={18} aria-hidden="true"/>
          </button>
          <div className="flex justify-center px-12 pb-2 pt-9"><LongLogo/></div>
          <div className="px-5 pb-7 pt-4 sm:px-8 sm:pb-9">{children}</div>
        </div>
        <footer className="pt-4 text-center [&_nav]:justify-center">
          <a data-skip-ad-break="true" href="/about" className="mb-2 inline-block text-xs text-white/80 hover:underline">About Goongram</a>
          <PolicyLinks/>
        </footer>
      </div>
    </main>
  );
}
