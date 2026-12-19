import "server-only";
import { cookies, headers } from "next/headers";
import { ADMIN_COOKIE,onAdminHost,verifyAdminJwt } from "@/lib/adminJwt";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { notFound } from "next/navigation";

export async function requireConsoleHost() {
  const h=await headers();
  if(!onAdminHost(h.get("host"))) notFound();
  const origin=h.get("origin");
  if(origin && origin!=="https://"+process.env.ADMIN_HOST) notFound();
  return h;
}

export async function requireAdmin() {
  await requireConsoleHost();
  const token=(await cookies()).get(ADMIN_COOKIE)?.value;
  if(!token) throw new Error("Admin authentication required.");
  const session=await verifyAdminJwt(token);
  const {data,error}=await getSupabaseAdmin().from("admin_users").select("id").eq("id",session.sub).maybeSingle();
  if(error||!data) throw new Error("Admin account unavailable.");
  return session;
}

