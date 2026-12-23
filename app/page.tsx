import {Interactive} from "@/app/components/seo/PublicMode";
import Discovery from "@/app/components/seo/Discovery";
import type { Metadata } from "next";
import HomeTimeline from "@/app/components/feed/HomeTimeline";
import { getHomeInitialFeed } from "@/lib/server/homeInitialFeed";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {absolute:"Goongram | Adult videos, photos and creators"},
  description: "Browse new adult videos and photos, follow creators and explore topics on Goongram.",
  alternates: { canonical: "https://www.goongram.com/" },
};

export default async function HomePage() {
  const initial = await getHomeInitialFeed();
  return <Interactive fallback={<Discovery heading="Goongram videos and creators"/>}><HomeTimeline initial={initial} /></Interactive>;
}
