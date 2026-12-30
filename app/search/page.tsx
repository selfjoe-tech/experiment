import type { Metadata } from "next";
import { cleanQuery } from "@/lib/seo/topics";
import { absolute } from "@/lib/seo/public";
import Results from "./Results";

type Props = {
  searchParams: Promise<{ q?: string | string[]; page?: string }>;
};
export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const filtered = (await searchParams).q !== undefined;
  return {
    title: "Search videos, creators and topics",
    description:
      "Browse Goongram by topic or combine topics to find videos and creators.",
    referrer: "no-referrer",
    robots: { index: !filtered, follow: true },
    ...(!filtered ? { alternates: { canonical: absolute("/search") } } : {}),
  };
}
export default async function Page({ searchParams }: Props) {
  const { q, page } = await searchParams;
  return <Results query={cleanQuery(q)} page={page} />;
}
