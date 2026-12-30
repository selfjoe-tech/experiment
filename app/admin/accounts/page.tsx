import { requireAdmin } from "@/lib/server/requireAdmin";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import Accounts from "./Accounts";

export default async function Page() {
  await requireAdmin();
  const db = getSupabaseAdmin();
  const { data, error } = await db.from("console_accounts").select("owner_id");
  if (error) throw Error("Could not load managed accounts.");
  const profiles = data.length
    ? await db
        .from("profiles")
        .select("id,username,bio,links,avatar_url")
        .in(
          "id",
          data.map((r) => r.owner_id),
        )
        .order("username")
    : { data: [], error: null };
  if (profiles.error) throw Error("Could not load profiles.");
  return <Accounts profiles={profiles.data} />;
}
