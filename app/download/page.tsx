import { Interactive } from "@/app/components/seo/PublicMode";
import type { Metadata } from "next";
import { ArrowDownToLine } from "lucide-react";
import DesktopShell from "@/app/components/feed/layout/DesktopShell";
import MobileChrome from "@/app/components/feed/layout/MobileChrome";
import StaticPageAdPair from "@/app/components/ads/StaticPageAdPair";
import UrlDownloaderClient from "./UrlDownloaderClient";

export const metadata: Metadata = {
  title: "Video and Image Downloader for X, Redgifs and Goongram",
  description: "Download photos and videos from public X posts, direct image links and supported Goongram and Redgifs videos.",
  alternates: { canonical: "https://www.goongram.com/download" },
};

export default function DownloadPage() {
  return (
    <div className="min-h-[100dvh] bg-[#0b0d10] text-white">
      <Interactive><DesktopShell /></Interactive>
      <Interactive><MobileChrome /></Interactive>

      <main className="mx-auto w-full max-w-[1540px] px-4 pb-[120px] pt-[125px] sm:px-6 lg:pl-[104px] lg:pr-8 lg:pt-14 min-[1360px]:pl-[125px]">
        <div className="mx-auto w-full max-w-[1190px]">
          <header className="max-w-2xl">
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[.06]">
              <ArrowDownToLine size={23} />
            </div>
            <h1 className="text-[35px] font-semibold leading-[1.08] tracking-[-.045em] sm:text-[48px]">
              Download videos and images.
            </h1>
            <p className="mt-4 max-w-[580px] text-[14px] leading-7 text-white/55 sm:text-[15px]">
              Paste a public X post to choose a photo or video. You can also download Goongram and Redgifs videos or use a direct file link.
            </p>
          </header>

          <div className="mt-9 grid min-w-0 grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_328px] lg:gap-7">
            <section className="min-w-0">
              <Interactive><UrlDownloaderClient /></Interactive>
            </section>

            <aside aria-label="Sponsored ad placements" className="min-w-0 border-t border-white/10 pt-5 lg:border-t-0 lg:pt-0">
              <Interactive><StaticPageAdPair /></Interactive>
            </aside>
          </div>

        </div>
      </main>
    </div>
  );
}
