"use server";

import { cleanupPaths } from "@/lib/removalCleanup";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireAdmin } from "@/lib/server/requireAdmin";
import { revalidatePath } from "next/cache";
import { deleteR2Object, r2KeyFromPublicUrl } from "@/lib/server/r2";

const MEDIA_BUCKET =
  process.env.NEXT_PUBLIC_SUPABASE_MEDIA_BUCKET ?? "media";


async function cleanup(mediaId:number){
  const db=getSupabaseAdmin();
  const {data,error}=await db.from("media_removal_notices").select("owner_id,pending_paths").eq("media_id",mediaId).single();
  if(error||!data)return false;
  const remaining=await cleanupPaths(data.pending_paths,data.owner_id,r2KeyFromPublicUrl,deleteR2Object,async key=>{
    const {error}=await db.storage.from(MEDIA_BUCKET).remove([key]);
    if(error)throw error;
  });
  const saved=await db.from("media_removal_notices").update({pending_paths:remaining}).eq("media_id",mediaId);
  return !saved.error&&!remaining.length;
}

export async function retryRemoval(form:FormData){
  await requireAdmin();
  const id=Number(form.get("id"));
  if(Number.isSafeInteger(id)&&id>0)await cleanup(id);
  revalidatePath("/admin/reports");
}

export async function removeMediaFromReport(formData: FormData) {
  await requireAdmin();
  const reportId=Number(formData.get("reportId"));
  const mediaId=Number(formData.get("mediaId"));
  const reason=String(formData.get("reason")??"").trim();
  if(!reason||reason.length>500)return {error:"Enter a reason of up to 500 characters."};
  if(![reportId,mediaId].every(id=>Number.isSafeInteger(id)&&id>0))return {error:"Invalid report."};
  const {error}=await getSupabaseAdmin().rpc("remove_reported_media_v1",{
    p_report:reportId,p_media:mediaId,p_reason:reason
  });
  if(error){
    console.error("Reported media removal failed",error.code);
    return {error:"Could not confirm removal. Refresh the report and try again."};
  }
  const clean=await cleanup(mediaId).catch(()=>false);
  revalidatePath("/admin/reports");
  revalidatePath("/", "layout");
  return {clean};
}

export async function ignoreReport(formData: FormData) {
  await requireAdmin();
  const supabase = getSupabaseAdmin();
  const reportId = Number(formData.get("reportId"));
  if (!reportId) return;

  const { error } = await supabase
    .from("reports")
    .update({ status: "ignored" })
    .eq("id", reportId).neq("status","media removed");

  if (error) {
    console.error("Failed to update report status to ignored", error);
  }

  revalidatePath("/admin/reports");
}
