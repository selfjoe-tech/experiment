import { requireAdmin } from "@/lib/server/requireAdmin";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { togglePublisher } from "./actions";
import Composer from "./Composer";

export const maxDuration=120;
export default async function Publish({searchParams}:{searchParams:Promise<{owner?:string}>}){
  await requireAdmin();
  const db=getSupabaseAdmin();
  const {data:allowed,error}=await db.from("console_publishers").select("owner_id,enabled");
  if(error) throw Error("Could not load publishing accounts.");
  const profiles=await db.from("profiles").select("id,username").in("id",allowed.map(a=>a.owner_id)).order("username");
  if(profiles.error) throw Error("Could not load profiles.");
  const owners=profiles.data.map(p=>({id:String(p.id),username:String(p.username),enabled:!!allowed.find(a=>a.owner_id===p.id)?.enabled}));
  const selected=(await searchParams).owner;
  const defaultOwner=owners.find(p=>p.enabled&&p.id===selected)?.id;
  return <div className="mx-auto max-w-5xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Publish posts</h1>
      <details className="group rounded-xl border border-white/15 bg-[#14161b] px-4 py-2 text-sm">
        <summary className="cursor-pointer">Manage accounts</summary>
        {owners.map(p=><form key={p.id} action={togglePublisher} className="flex items-center justify-between gap-5 border-t border-white/10 py-2 first:mt-3">
          <input type="hidden" name="id" value={p.id}/><input type="hidden" name="enabled" value={String(!p.enabled)}/>
          @{p.username}<button className="text-[#9eb4ff]">{p.enabled?"Disable":"Enable"}</button>
        </form>)}
      </details>
    </header>
    <Composer defaultOwner={defaultOwner} owners={owners.filter(p=>p.enabled)}/>
  </div>;
}

