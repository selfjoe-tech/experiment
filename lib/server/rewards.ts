import "server-only";
import {cookies} from "next/headers";
import {createClient} from "@/lib/supabase/server";
import {getSupabaseAdmin} from "@/lib/supabaseAdmin";

export const ticket="gg_visit";
export async function runRewards(op:string,actor:string|null,args:Record<string,unknown>={}){
 const {data,error}=await getSupabaseAdmin().rpc("gg_rewards_v1",{op,actor,args});
 if(error) throw new Error(error.message);
 return data;
}
export async function viewer(){
 const db=await createClient();
 return (await db.auth.getUser()).data.user;
}
export async function sessionRewards(visit=false){
 const jar=await cookies();
 const token=jar.get(ticket)?.value;
 if(!visit && !jar.getAll().some(c=>/^sb-.*-auth-token/.test(c.name)))return {};
 const user=await viewer();
 if(!user&&!visit)return {};
 return runRewards(visit?"visit":"session",user?.id??null,{
  token:token&&/^[a-f0-9-]{36}$/.test(token)?token:null,
  verified:Boolean(user?.email_confirmed_at),created:user?.created_at
 });
}
