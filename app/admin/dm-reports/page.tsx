import {requireAdmin} from "@/lib/server/requireAdmin";
import {getSupabaseAdmin} from "@/lib/supabaseAdmin";
export const dynamic="force-dynamic";
type Report={id:string;reporter:string|null;reported:string|null;reason:string;excerpt:string|null;created_at:string;status:string;message_version:number};
export default async function DMReports(){
 await requireAdmin();
 const {data,error}=await getSupabaseAdmin().rpc("dm_moderation_reports_v1");
 const reports:Report[]=Array.isArray(data)?data:[];
 return <section className="mx-auto max-w-4xl space-y-5 text-white"><h1 className="text-2xl font-semibold">Private message reports</h1><p className="text-sm text-white/65">Only submitted reports are shown. Excerpts are voluntarily disclosed by reporters and may not be independently verified. No conversation browsing or decryption keys are available here.</p>{error?<p role="alert">Reports could not be loaded.</p>:reports.length===0?<p className="rounded-xl border border-white/10 p-6 text-white/65">No reports.</p>:reports.map(r=><article key={r.id} className="space-y-3 rounded-xl border border-white/10 bg-[#14161a] p-5"><div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">{r.reason.replaceAll("_"," ")}</h2><span className="text-xs text-white/60">{r.status} · {new Date(r.created_at).toISOString().slice(0,16).replace("T"," ")} UTC</span></div><p className="break-all text-xs text-white/60">Reporter: {r.reporter??"Deleted account"} · Reported: {r.reported??"Deleted account"}</p>{r.excerpt?<p className="whitespace-pre-wrap break-words rounded-lg border border-white/10 p-3 text-sm">{r.excerpt}</p>:<p className="text-sm text-white/60">No excerpt disclosed.</p>}<p className="text-xs text-white/50">Report {r.id} · version {r.message_version}</p></article>)}</section>;
}
