import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { artUrl, getRoom, roomUrl } from "@/lib/communities";
import { SITE, BRAND, DEFAULT_IMAGE } from "@/lib/seo/metadata";
import Room from "../Room";

type Params = { params: Promise<{ slug: string }> };
const loadRoom = cache(async (slug: string) => {
  const result = await getRoom(await createClient(), slug);
  if (!result) notFound();
  return result;
});

export async function generateMetadata({ params }: Params) {
  const { room } = await loadRoom((await params).slug);
  const description = room.description.slice(0, 180) || "Browse community posts and join members in chat.";
  const url = SITE + roomUrl(room.slug);
  const preview = {
    title: room.name + " | " + BRAND,
    description,
    images: [artUrl(room.slug, "icon", room.icon_id) ?? DEFAULT_IMAGE],
  };
  return {
    title: room.name,
    description,
    alternates: { canonical: url },
    openGraph: { ...preview, url, siteName: BRAND },
    twitter: preview,
  };
}

export default async function Page({ params }: Params) {
  const { slug } = await params;
  return <Room key={slug} {...await loadRoom(slug)} />;
}
