import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import NextTopLoader from "nextjs-toploader";
import WatchClientHints from "@/app/components/ads/WatchClientHints";
import { installBootstrap } from "@/lib/installOffer";
import { chunkRecovery } from "@/lib/chunkRecovery";
import {sessionRewards} from "@/lib/server/rewards";
import {RewardsProvider} from "@/app/components/Rewards";
import SiteFrame from "@/app/components/SiteFrame";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

import { SITE as SITE_URL, BRAND as SITE_NAME, DEFAULT_IMAGE as DEFAULT_OG_IMAGE } from "@/lib/seo/metadata";
const DEFAULT_TITLE = `${SITE_NAME} | Porn Videos & Clips`;
const DEFAULT_DESCRIPTION =
  "Goon Gram is a short-form adult video platform. Discover trending creators, niches, and content in a continuous feed.";

const siteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: SITE_URL,
};

function SiteJsonLd() {
  // Next recommends rendering JSON-LD script tags in layout/page components.
  // Also: replace "<" to avoid accidental HTML parsing (extra-safe pattern).
  const json = JSON.stringify(siteJsonLd).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(SITE_URL),

    title: {
      default: DEFAULT_TITLE,
      template: `%s | ${SITE_NAME}`,
    },

    description: DEFAULT_DESCRIPTION,

    // Search engines primarily use page content and links; avoid keyword stuffing.
    other: { rating: "adult" },


    // Put arbitrary verification meta tags in metadata (lands in <head>)
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
      other: {
        ...(process.env.BING_SITE_VERIFICATION
          ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION }
          : {}),
      },
    },

    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-video-preview": -1,
        "max-snippet": -1,
      },
    },


    openGraph: {
      type: "website",
      url: SITE_URL,
      siteName: SITE_NAME,
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      images: [
        {
          url: DEFAULT_OG_IMAGE,
          alt: `${SITE_NAME} logo`,
        },
      ],
    },

    twitter: {
      card: "summary_large_image",
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      images: [DEFAULT_OG_IMAGE],
    },

    appleWebApp: { capable: true, title: "Goongram", statusBarStyle: "default" },
    icons: { apple: [{ url: "/pwa-icons/180.png", sizes: "180x180", type: "image/png" }] },
    applicationName: SITE_NAME,
    creator: SITE_NAME,
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
};

import {headers} from "next/headers";
import {googleCrawler} from "@/lib/seo/crawler";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const rewards=await sessionRewards().catch(()=>({}));
  if(!(Date.parse(rewards.until)>Date.now()))delete rewards.until;
  return (
    <html lang="en" className="dark">
      <head>
        <script dangerouslySetInnerHTML={{ __html: chunkRecovery }} />
        <script dangerouslySetInnerHTML={{ __html: installBootstrap }} />
        <link rel="manifest" href="/manifest.webmanifest" />
        <WatchClientHints />
        <link rel="icon" href="/favicon.png" />
        <meta name="google-site-verification" content="dp1vZyGCsv8Y2cnMBWxwkWzR5WplxcyIFFEhl7MV9TU" />
        <meta name="6a97888e-site-verification" content="d6aae1e37a4f23bf284a711f2b913891" />
      </head>

      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <NextTopLoader
          color="#ec4899"
          height={3}
          showSpinner={false}
          crawl={true}
          speed={200}
        />

        <SiteJsonLd />
        <RewardsProvider session={rewards}><SiteFrame verifiedCrawler={process.env.VERCEL==="1" && await googleCrawler(await headers())}>{children}</SiteFrame></RewardsProvider>
      </body>
    </html>
  );
}
