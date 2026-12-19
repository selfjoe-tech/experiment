import {notFound} from "next/navigation";
import {requireConsoleHost} from "@/lib/server/requireAdmin";
import {getSupabaseAdmin} from "@/lib/supabaseAdmin";
import LoginForm from "../login/LoginForm";

export default async function Setup(){
  await requireConsoleHost();
  const {count,error}=await getSupabaseAdmin().from("admin_users").select("id",{count:"exact",head:true});
  if(error || count!==0) notFound();
  return <main className="grid min-h-dvh place-items-center bg-[#090b10] px-4 text-white">
    <section className="w-full max-w-sm space-y-5 rounded-2xl border border-white/10 bg-[#14161a] p-6">
      <h1 className="text-xl font-semibold">Create the first admin</h1>
      <p className="text-sm text-white/60">Use the private setup code and a unique password of at least 14 characters. Setup closes after you save.</p>
      <LoginForm setup/>
    </section>
  </main>;
}

