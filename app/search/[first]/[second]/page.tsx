import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getCatalog } from "@/lib/seo/search";
import { absolute } from "@/lib/seo/public";
import Results from "../../Results";

type Props = {
  searchParams: Promise<{ page?: string }>;
  params: Promise<{ first: string; second: string }>;
};
async function getPair({ params }: Props) {
  const { first, second } = await params;
  if (![first, second].every((s) => /^[a-z0-9-]{2,90}$/.test(s))) notFound();
  const sorted = [first, second].sort();
  const pair = (await getCatalog()).pairs.find(
    (p) => p.first.slug === sorted[0] && p.second.slug === sorted[1],
  );
  if (!pair) notFound();
  if (first !== sorted[0]) permanentRedirect(pair.path);
  return pair;
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const p = await getPair(props);
  const title =
    p.first.label +
    " + " +
    p.second.label +
    (p.count ? " videos" : " related videos");
  const description = p.count
    ? "Browse " +
      p.count +
      " videos tagged with both " +
      p.first.label +
      " and " +
      p.second.label +
      ". Find creators and similar topics on Goongram."
    : "Explore videos for each of these topics on Goongram. No videos currently match both.";
  const url = absolute(p.path);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website" },
    robots: { index: true, follow: true },
  };
}
export default async function Page(props: Props) {
  const pair = await getPair(props);
  return (
    <Results
      page={(await props.searchParams).page}
      query={pair.first.label + " " + pair.second.label}
      pair={pair}
    />
  );
}
