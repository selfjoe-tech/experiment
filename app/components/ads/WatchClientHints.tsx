"use client";

import {usePathname} from "next/navigation";

import {isAdAccessExempt} from "@/lib/browserAccess";

const hints = [
  "Sec-CH-UA", "Sec-CH-UA-Mobile", "Sec-CH-UA-Arch", "Sec-CH-UA-Model",
  "Sec-CH-UA-Platform", "Sec-CH-UA-Platform-Version", "Sec-CH-UA-Bitness",
  "Sec-CH-UA-Full-Version-List", "Sec-CH-UA-Full-Version",
].map(name => name + " https://s.magsrv.com;").join(" ");

// Display and video placements share one ad-serving domain.
export default function WatchClientHints() {
  const pathname = usePathname();
  return !isAdAccessExempt(pathname)
    ? <meta httpEquiv="Delegate-CH" content={hints} />
    : null;
}
