
"use server";

import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { toTitleCase, slugify } from "@/lib/utils/text";

/**
 * Fetch initial tag suggestions.
 * Uses the publishable key and your public SELECT RLS policy.
 */
export async function fetchInitialTagSuggestions(
  limit = 50
): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tags")
    .select("label")
    .order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(100, Math.trunc(limit) || 50)));

  if (error) {
    console.error("fetchInitialTagSuggestions error", error);
    throw new Error("Unable to load tag suggestions. Please try again.");
  }

  const labels =
    data
      ?.map((row) => (row.label as string | null)?.trim())
      .filter((v): v is string => !!v) ?? [];

  return [...new Set(labels.map(toTitleCase))];
}

/**
 * Search tags.
 * Uses the publishable key and your public SELECT RLS policy.
 */
export async function searchTagSuggestions(
  query: string,
  limit = 50
): Promise<string[]> {
  const q = toTitleCase(query.slice(0, 80));

  if (!q) {
    return fetchInitialTagSuggestions(limit);
  }

  const supabase = await createClient();
  const escaped = q.replace(/[\\%_]/g, "\\$&");
  const { data, error } = await supabase
    .from("tags")
    .select("label")
    .ilike("label", "%" + escaped + "%")
    .order("label", { ascending: true })
    .limit(Math.max(1, Math.min(100, Math.trunc(limit) || 50)));

  if (error) {
    console.error("searchTagSuggestions error", error);
    throw new Error("Unable to load tag suggestions. Please try again.");
  }

  const labels =
    data
      ?.map((row) => (row.label as string | null)?.trim())
      .filter((v): v is string => !!v) ?? [];

  return [...new Set(labels.map(toTitleCase))];
}

/** Create a tag for a verified Supabase Auth session. */
export async function ensureTagAction(input: {
  label: string;
  slug?: string;
}) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user || user.is_anonymous) {
      return {
        success: false as const,
        message: "You must be logged in to create tags.",
      };
    }

    const userId = user.id;

    // 2. Validate input.
    if (typeof input?.label !== "string" || input.label.length > 80) {
      return { success: false as const, message: "Tags must be 1–80 characters long." };
    }
    const label = toTitleCase(input.label);
    const slug = slugify(label);

    if (!label || !slug) {
      return {
        success: false as const,
        message: "Invalid tag.",
      };
    }

    // 3. Use the existing server-only admin client.
    const admin = getSupabaseAdmin();

    // 4. Verify that the profile exists.
    const { data: profile, error: profileError } =
      await admin
        .from("profiles")
        .select("id")
        .eq("id", userId)
        .maybeSingle();

    if (profileError || !profile) {
      console.error("Tag authentication failed:", profileError);

      return {
        success: false as const,
        message: "Unable to verify your account.",
      };
    }

    // 5. Check whether the tag already exists.
    const { data: existing, error: existingError } =
      await admin
        .from("tags")
        .select("label, slug")
        .eq("slug", slug)
        .maybeSingle();

    if (existingError) {
      return {
        success: false as const,
        message: "Unable to check this tag. Please try again.",
      };
    }

    if (existing) {
      return {
        success: true as const,
        tag: existing,
      };
    }

    // 6. Insert the new tag.
    const { data: inserted, error: insertError } =
      await admin
        .from("tags")
        .insert({ label, slug })
        .select("label, slug")
        .single();

    if (!insertError) {
      return {
        success: true as const,
        tag: inserted,
      };
    }

    // 7. Handle a possible duplicate insertion race.
    const { data: retry } = await admin
      .from("tags")
      .select("label, slug")
      .eq("slug", slug)
      .maybeSingle();

    if (retry) {
      return {
        success: true as const,
        tag: retry,
      };
    }

    console.error("ensureTagAction insert error:", insertError);

    return {
      success: false as const,
      message: "Unable to save this tag. Please try again.",
    };
  } catch (error) {
    console.error("ensureTagAction unexpected error:", error);

    return {
      success: false as const,
      message: "Something went wrong while creating the tag.",
    };
  }
}
