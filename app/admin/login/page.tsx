import {requireConsoleHost} from "@/lib/server/requireAdmin";
import {getSupabaseAdmin} from "@/lib/supabaseAdmin";
import LoginForm from "./LoginForm";

export default async function AdminLoginPage() {
  await requireConsoleHost();
  const {count}=await getSupabaseAdmin().from("admin_users").select("id",{count:"exact",head:true});
  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111] p-6 space-y-5">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">Admin login</h1>
          <p className="text-xs text-white/60">
            Log in to manage users, reports and ads.
          </p>
        </div>

        <LoginForm />

        {count===0 && <div className="text-[11px] text-white/50 text-center">
          First time here?{" "}
          <a
            href="/admin/setup"
            className="text-blue-400 hover:text-blue-300 underline"
          >
            Create an admin
          </a>
        </div>}
      </div>
    </div>
  );
}

