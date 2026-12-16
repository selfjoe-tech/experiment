"use server";

import { createClient } from "@/lib/supabase/server";

/** Only return availability, never conversation data, to the main ad-bearing site. */
export async function getDMAccess(targetUsername?: string): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_DM_ENABLED === "false") return false;
  try {
    const client = await createClient();
    const {data:{user},error:authError} = await client.auth.getUser();
    if (authError || !user || user.is_anonymous) return false;
    const account = await client.rpc("dm_ui_v1", {action:"account",args:{}});
    if (account.error || account.data?.id !== user.id || account.data?.enabled !== true) return false;
    if (targetUsername === undefined) return true;
    const username=targetUsername.trim().toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(username)) return false;
    const peer=await client.rpc("dm_ui_v1",{action:"search",args:{username}});
    return !peer.error && Array.isArray(peer.data) && peer.data.some((p:{id?:string})=>p.id&&p.id!==user.id);
  } catch {
    return false;
  }
}
