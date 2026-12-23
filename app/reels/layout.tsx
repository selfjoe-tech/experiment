import {Interactive} from "@/app/components/seo/PublicMode";
import Discovery from "@/app/components/seo/Discovery";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reels",
  description: "Explore a fullscreen feed of trending Goon Gram videos.",
  alternates: { canonical: "https://www.goongram.com/reels" },
};

export default function ReelsLayout({ children }: { children: React.ReactNode }) {
  return <Interactive fallback={<Discovery heading="Latest reels"/>}>{children}</Interactive>;
}
