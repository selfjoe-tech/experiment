"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { socials, socialUrl, websiteUrl } from "@/lib/profileSocials";
import { PROVIDER_KEYS } from "@/app/components/verify/providers";

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function updateProfileLinks(input: Record<string, string>) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error("Not signed in.");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, username")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    throw new Error("Profile not found.");
  }

  const cleaned: Record<string, string> = {};

  const website = String(input.website ?? "").trim();
  if (website) {
    const url = websiteUrl(website);
    if (!url) throw new Error("Enter a valid website address.");
    cleaned.website = url;
  }

  for (const key of PROVIDER_KEYS) {
    const raw = String(input[key] ?? "").trim();
    if (!raw) continue;

    if (!isValidHttpUrl(raw)) {
      throw new Error(`Invalid URL for ${key}. Use http(s)://`);
    }

    cleaned[key] = raw;
  }

  for (const site of socials) {
    const raw=String(input[site.key]??"").trim();
    if(!raw)continue;
    const url=socialUrl(site.key,raw);
    if(!url)throw Error("Invalid "+site.label+" link.");
    cleaned[site.key]=url;
  }

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ links: cleaned })
    .eq("id", user.id);

  if (updateError) {
    console.error("updateProfileLinks update error", updateError);
    throw new Error("Failed to update links.");
  }

  revalidatePath("/edit-profile");
  if (profile.username) revalidatePath(`/${profile.username}`);

  return { ok: true, links: cleaned };
}
