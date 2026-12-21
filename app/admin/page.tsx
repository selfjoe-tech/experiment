import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/server/requireAdmin";
export default async function AdminHome(){
  await requireAdmin();
  redirect("/admin/dashboard");
}

