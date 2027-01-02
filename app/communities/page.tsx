import { createClient } from "@/lib/supabase/server";
import Directory from "./Directory";
export default async function Communities() {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  return <Directory viewerId={user && !user.is_anonymous ? user.id : null} />;
}
