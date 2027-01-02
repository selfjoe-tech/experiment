import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRoom } from "@/lib/communities";
import Room from "../Room";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await getRoom(await createClient(), slug);
  if (!result) notFound();
  return <Room key={slug} {...result} />;
}
