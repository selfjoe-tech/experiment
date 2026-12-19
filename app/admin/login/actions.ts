"use server";

import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { ADMIN_COOKIE, signAdminJwt } from "@/lib/adminJwt";
import { requireConsoleHost } from "@/lib/server/requireAdmin";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type LoginFormState = {error:string|null};
async function authenticate(form:FormData, setup:boolean):Promise<LoginFormState> {
  const h=await requireConsoleHost();
  if(h.get("origin")!=="https://"+process.env.ADMIN_HOST) return {error:"Invalid request."};
  const db=getSupabaseAdmin();
  const email=String(form.get("email")??"").trim().toLowerCase();
  const password=String(form.get("password")??"");
  const ip=h.get("x-vercel-forwarded-for")||h.get("x-real-ip")||"unknown";
  const bucket_key=createHash("sha256").update(String(setup)+":"+ip).digest("hex");
  const limit=await db.rpc("console_attempt",{bucket_key});
  if(limit.error || !limit.data) return {error:"Try again in 15 minutes."};
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!password||Buffer.byteLength(password)>72)
    return {error:"Enter a valid email and password (maximum 72 bytes)."};
  if(setup) {
    const code=String(form.get("code")??"").trim();
    if(password.length<14||password!==form.get("confirm")) return {error:"Use 14 or more characters and match both passwords."};
    if(!/^[a-f0-9]{64}$/.test(code)) return {error:"Check your setup code."};
    const created=await db.rpc("console_bootstrap",{code_input:code,email_input:email,hash_input:await bcrypt.hash(password,12)});
    if(created.error||!created.data) return {error:"Invalid code or setup already completed."};
    redirect("/admin/login");
  }
  const {data:admin,error}=await db.from("admin_users").select("id,password_hash").eq("email",email).maybeSingle();
  if(error||!admin||!(await bcrypt.compare(password,admin.password_hash))) return {error:"Invalid email or password."};
  (await cookies()).set(ADMIN_COOKIE,await signAdminJwt(String(admin.id)),{
    httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:3600,
  });
  redirect("/admin/dashboard");
}
export async function loginAction(_:LoginFormState,form:FormData){return authenticate(form,false);}
export async function setupAction(_:LoginFormState,form:FormData){return authenticate(form,true);}
export async function logoutAction(){
  await requireConsoleHost();
  (await cookies()).set(ADMIN_COOKIE,"",{httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:0});
  redirect("/admin/login");
}

