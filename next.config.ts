import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep asset cache keys distinct when an older tab outlives a deployment.
  deploymentId: process.env.NEXT_DEPLOYMENT_ID || process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA,
  async headers() {
    return [{
      source: "/auth/:path*",
      headers: [
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
  async redirects() {
    return [
      { source: "/explore/gifs", destination: "/explore/videos", permanent: true },
      { source: "/explore/gifs/:tag", destination: "/explore/videos/:tag", permanent: true },
      { source: "/:username", has: [{ type: "query", key: "tag", value: "gif" }], destination: "/:username?tag=video", permanent: true },
    ];
  },
  
    matcher: ['/((?!api|_next/static|_next/image|sitemap\\.xml|sitemap/|robots\\.txt|favicon\\.ico).*)'],

  htmlLimitedBots: /bot|crawler|spider|facebookexternalhit|Twitterbot|Slackbot|redditbot/i,
  serverExternalPackages: ["ffmpeg-static", "nodemailer"],
  outputFileTracingIncludes: {
    "/api/trim-video": ["./node_modules/ffmpeg-static/**"],
    "/api/seo/thumbnails": ["./node_modules/ffmpeg-static/**"],
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },

  experimental: {
    serverActions: {
      bodySizeLimit: "200mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "media.goongram.com",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "dzgpkywovaezlaabuxhl.supabase.co", 
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "dzgpkywovaezlaabuxhl.supabase.co",
        pathname: "/storage/v1/object/sign/**",
      },
       {
        protocol: "https",
        hostname: "tkplsmxyouexyirhkqlf.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
