import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import NextTopLoader from "nextjs-toploader";
import JuicyAdsLoader from "@/app/components/ads/JuicyAdsLoader";
import AdDocumentNavigation from "@/app/components/ads/AdDocumentNavigation";
import SitewideAd from "@/app/components/ads/SitewideAd";
import AdultAgeGate from "@/app/components/age/AdultAgeGate";
import AdBlockGate from "@/app/components/ads/AdBlockGate";
import BottomAdBanner from "@/app/components/ads/BottomAdBanner";
import VideoMenuGuard from "@/app/components/VideoMenuGuard";
import PwaProvider from "@/app/components/pwa/PwaProvider";
import ActivityProvider from "@/app/components/activity/ActivityProvider";
import StoryProvider from "@/app/components/stories/StoryProvider";


const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_NAME = "Goon Gram";
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://goongram.com").replace(/\/$/, "");
const DEFAULT_TITLE = `${SITE_NAME} | Porn Videos & Clips`;
const DEFAULT_DESCRIPTION =
  "Goon Gram is a short-form adult video platform. Discover trending creators, niches, and content in a continuous feed.";
const DEFAULT_OG_IMAGE =
  "https://goongram.com/icons/logo7.png";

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
        "juicyads-site-verification": "50181bcfdf34b852dbb8a24813c6930a",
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="icon" href="/favicon.png" />
        <meta name="juicyads-site-verification" content="d154c93bad30202f17ebc96da399812a"></meta>
        <meta name="google-site-verification" content="dp1vZyGCsv8Y2cnMBWxwkWzR5WplxcyIFFEhl7MV9TU" />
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
        <VideoMenuGuard />
        <PwaProvider>
        <AdultAgeGate>
          <AdBlockGate>
            <AdDocumentNavigation />
            <JuicyAdsLoader />
            <SitewideAd />
            <ActivityProvider><StoryProvider>{children}</StoryProvider></ActivityProvider>
            <BottomAdBanner/>
          </AdBlockGate>
        </AdultAgeGate>
        </PwaProvider>
      </body>
    </html>
  );
}
