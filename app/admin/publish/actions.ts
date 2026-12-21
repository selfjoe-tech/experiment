"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/server/requireAdmin";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export async function togglePublisher(form:FormData){
  await requireAdmin();
  const {error}=await getSupabaseAdmin().from("console_publishers")
    .update({enabled:form.get("enabled")==="true"}).eq("owner_id",String(form.get("id")));
  if(error) throw Error("Could not change account availability.");
  revalidatePath("/admin/publish");
}
