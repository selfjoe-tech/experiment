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

export async function publishTextStory(owner:string,id:string,caption:string,background:string){
  await requireAdmin();
  const body=caption.trim();
  if(!owner||!body||body.length>500||!/^#[0-9a-f]{6}$/i.test(background))return {error:"Choose an account and enter up to 500 characters."};
  const {error}=await getSupabaseAdmin().rpc("console_stories",{batch:[{owner_id:owner,id,body,kind:"text",background}]});
  if(error)return {error:error.code==="P0020"?"An account can have up to 20 active stories.":"Could not publish this story. Check the account and retry."};
  return {ok:true};
}
