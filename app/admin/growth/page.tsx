import SearchDemand from "./SearchDemand";
import {requireAdmin} from "@/lib/server/requireAdmin";
import {getSupabaseAdmin} from "@/lib/supabaseAdmin";
import {runRewards} from "@/lib/server/rewards";
import {mediaCopy,caption} from "@/lib/seo/metadata";
import {revalidatePath} from "next/cache";

async function review(form:FormData){
 "use server";
 await requireAdmin();
 const decision=form.get("decision");
 if(decision!=="approve"&&decision!=="reject")throw Error("Choose a decision");
 await runRewards("review",null,{id:form.get("id"),decision});
 revalidatePath("/admin/growth");
}
async function save(form:FormData){
 "use server";
 await requireAdmin();
 const id=Number(form.get("id")),title=caption(String(form.get("title")||"")),description=caption(String(form.get("description")||""));
 if(!Number.isSafeInteger(id)||!title||title.length>96||description.length>240)throw Error("Check your title and description");
 const db=getSupabaseAdmin();
 const {data}=await db.from("public_seo_media").select("id").eq("id",id).eq("media_type","video").maybeSingle();
 if(!data)throw Error("Video unavailable");
 const {error}=await db.from("media").update({title,description}).eq("id",id).eq("media_type","video").select("id").single();
 if(error)throw Error("Update failed");
 revalidatePath("/admin/growth");revalidatePath("/watch/[id]","page");
}
type Held={id:number;username:string;kind:string;delta:number;at_time:string};
export default async function Growth({searchParams}:{searchParams:Promise<{page?:string}>}){
 await requireAdmin();
 const offset=(Math.max(1,Math.floor(Number((await searchParams).page)||1))-1)*50;
 const {data,count,error}=await getSupabaseAdmin().from("public_seo_media")
 .select("id,username,title,description,thumbnail_path,storage_path,created_at,tags,duration_seconds",{count:"exact"})
 .eq("media_type","video").order("id",{ascending:false}).range(offset,offset+49);
 if(error)throw Error("Unable to read public videos");
 const queue:Held[]=await runRewards("queue",null);
 return <main className="mx-auto max-w-5xl space-y-5 p-5">
 <h1 className="text-2xl font-bold">SEO and rewards</h1>
 <SearchDemand/>
 <h2 className="font-semibold">Referral review</h2>
 {!queue.length&&<p>No held awards.</p>}
 {queue.map(e=><form key={e.id} action={review} className="flex flex-wrap gap-4 rounded-lg border p-3">
 <input type="hidden" name="id" value={e.id}/>@{e.username} · {e.kind} · {e.delta} GC · {e.at_time}
 <button name="decision" value="approve" className="text-blue-500">Approve</button>
 <button name="decision" value="reject" className="text-red-500">Reject</button></form>)}
 <h2 className="font-semibold">Video metadata · {count} public videos</h2>
 <p>Expand a row to edit the published title and description. These changes are visible on the original post. Indexing status is available in <a className="underline" href="https://search.google.com/search-console">Search Console</a>.</p>
 {(data||[]).map(row=>{
 const copy=mediaCopy(row);
 const issues=[!caption(row.title)&&"Missing title",!caption(row.description)&&"Missing description",!row.thumbnail_path&&"Missing thumbnail",!row.tags?.length&&"Missing tags",!row.duration_seconds&&"Missing duration",/https?:|www\./i.test((row.title||"")+(row.description||""))&&"Source link"].filter(Boolean);
 return <details className="rounded-lg border p-4" key={row.id}><summary className="cursor-pointer break-words">#{row.id} · {copy.title}<p className="text-sm text-amber-600">{issues.join(" · ")||"Complete"}</p></summary>
 <form action={save} className="mt-3 grid gap-3"><input type="hidden" name="id" value={row.id}/>
 <label>Title<input name="title" required maxLength={96} className="block w-full rounded border bg-transparent p-2" defaultValue={copy.title}/></label>
 <label>Description<textarea name="description" maxLength={240} className="block w-full rounded border bg-transparent p-2" defaultValue={caption(row.description)||copy.description}/></label>
 <button className="rounded bg-blue-600 p-2 text-white">Save public post</button></form></details>})}
 <nav className="flex gap-5">{offset>0&&<a href={"?page="+offset/50}>Previous</a>}{offset+50<(count||0)&&<a href={"?page="+(offset/50+2)}>Next</a>}</nav>
 </main>
}
