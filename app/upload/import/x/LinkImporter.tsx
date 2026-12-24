"use client";

import {videoPath} from "../../../../lib/videoPath";
import {useEffect, useRef, useState} from "react";
import {ArrowLeft, Check, ExternalLink, Film, Loader2} from "lucide-react";
import {BATCH_LIMIT, fetchClip, inspectPost, parsePostLinks, validTags, videoTags, type Clip} from "@/lib/xImport";
import {uploadTrimmedVideo, type AudienceType} from "@/lib/client/mediaUploads";
import {validateSelection} from "@/lib/carousels";

const field = "w-full rounded-xl border border-white/15 bg-neutral-900 p-3 text-sm text-white outline-none focus:border-blue-400 disabled:opacity-60";
const action = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40";
const panel = "space-y-4 rounded-2xl border border-white/10 bg-white/[.035] p-4 sm:p-6";
const audiences: AudienceType[] = ["straight","gay","trans","bisexual","lesbian","animated"];
const explain = (error: unknown) => error instanceof Error ? error.message : "Could not import this video.";
type Row = {clip: Clip; selected: boolean; caption: string; tags: string; includeShared: boolean; error?: string; published?: number};
type Problem = {url: string; error: string};

async function duration(file:File){
  const video=document.createElement("video");
  const url=URL.createObjectURL(file);
  try{
    return await new Promise<number>((resolve,reject)=>{
      const fail=()=>{clearTimeout(timer);reject(Error("Unable to read video duration."));};
      const timer=setTimeout(fail,15000);
      video.onloadedmetadata=()=>{
        clearTimeout(timer);
        if(Number.isFinite(video.duration)&&video.duration>0) resolve(video.duration);
        else fail();
      };
      video.onerror=fail;
      video.preload="metadata";
      video.src=url;
    });
  } finally {video.removeAttribute("src");video.load();URL.revokeObjectURL(url);}
}

export default function LinkImporter({viewerId}: {viewerId:string}) {
  const [input, setInput] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [audience, setAudience] = useState<AudienceType | "">("");
  const [tags, setTags] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [phase, setPhase] = useState<"checking" | "publishing" | null>(null);
  const [message, setMessage] = useState("");
  const [active, setActive] = useState("");
  const [stopping, setStopping] = useState(false);
  const task = useRef<AbortController | null>(null);
  const published = useRef(new Map<string, number>());
  const stop = useRef(false);
  const busy = phase !== null;
  const {urls, invalid, duplicates} = parsePostLinks(input);
  const reviewed = rows.map((row, index) => ({
    ...row, index, labels:videoTags(row.includeShared ? tags : "", row.tags),
  }));
  const selected = reviewed.filter(row => row.selected && !row.published);
  const invalidRow = selected.find(row => !validTags(row.labels));
  const canCheck = urls.length > 0 && urls.length <= BATCH_LIMIT && !invalid.length;
  const canPublish = selected.length > 0 && selected.length <= BATCH_LIMIT && confirmed &&
    audience && !invalidRow;

  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = "";};
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  function update(id: string, changes: Partial<Row>) {
    setRows(old => old.map(row => row.clip.itemId === id ? {...row, ...changes} : row));
  }

  async function checkLinks() {
    if (task.current || !canCheck) return;
    const controller = task.current = new AbortController();
    setPhase("checking");
    setConfirmed(false);
    setProblems([]);
    setRows([]);
    const found = new Map<string, Clip>();
    const issues: Problem[] = [];
    try {
      for (const [index, url] of urls.entries()) {
        if (controller.signal.aborted) return;
        setMessage(`Checking link ${index + 1} of ${urls.length}…`);
        try {
          for (const clip of await inspectPost(url, controller.signal)) {
            if (!found.has(clip.itemId)) found.set(clip.itemId, clip);
          }
        } catch (error) {
          issues.push({url, error:explain(error)});
        }
      }
      if (controller.signal.aborted) return;
      let picked = 0;
      setRows([...found.values()].map(clip => {
        const saved = published.current.get(clip.itemId);
        return {clip, published:saved, selected:!saved && picked++ < BATCH_LIMIT, caption:"", tags:"", includeShared:true};
      }));
      setProblems(issues);
      setMessage(`${found.size} video${found.size === 1 ? "" : "s"} found.` +
        (found.size > BATCH_LIMIT ? " Select up to 20 at a time." : ""));
    } finally {
      task.current = null;
      setPhase(null);
    }
  }

  async function publish() {
    if (task.current || !canPublish || !audience) return;
    const controller = task.current = new AbortController();
    stop.current = false;
    setPhase("publishing");
    setConfirmed(false);
    let saved = 0, failed = 0;
    try {
      // Hold only one file at a time. Resolve its short-lived URL immediately before use.
      for (const [index, {clip, caption, labels}] of selected.entries()) {
        if (stop.current || controller.signal.aborted) break;
        const id = clip.itemId;
        const prefix = `Video ${index + 1} of ${selected.length} · `;
        setActive(id);
        setMessage(prefix + "Retrieving from X…");
        update(id, {error:undefined});
        try {
          const file = await fetchClip(clip, controller.signal);
          const error = validateSelection([file]);
          if (error) throw Error(error);
          const end = await duration(file);
          if (controller.signal.aborted) break;
          const result = await uploadTrimmedVideo({file, start:0, end, muted:false}, {
            audience, tags:labels, description:caption.trim(),
          }, {
            durationSeconds:end, expectedOwnerId:viewerId,
            onUploadProgress:percent => setMessage(prefix + (percent >= 99 ? "Saving…" : "Uploading " + percent + "%")),
          });
          published.current.set(id, result.id);
          update(id, {selected:false, published:result.id});
          saved++;
        } catch (error) {
          if (controller.signal.aborted) break;
          failed++;
          update(id, {error:explain(error)});
        }
      }
      requestAnimationFrame(() => document.getElementById("batch-status")?.scrollIntoView({block:"center"}));
      setMessage(`${saved} of ${selected.length} published.` +
        (failed ? ` ${failed} failed. Check your profile before retrying.` : "") +
        (saved + failed < selected.length ? " Remaining videos are still selected." : ""));
    } finally {
      setActive("");
      setStopping(false);
      task.current = null;
      setPhase(null);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-2xl space-y-6 px-4 pb-32 pt-7 text-white">
      <header className="space-y-3">
        <a href="/upload" className="inline-flex items-center gap-2 text-sm text-white/70 hover:text-white">
          <ArrowLeft size={16}/> Upload
        </a>
        <h1 className="text-3xl font-semibold tracking-tight">Import videos from X</h1>
        <p className="text-sm leading-6 text-white/70">
          On X, open a public post and choose Share → Copy link. Paste up to 20 links here.
          You can also copy links from <a className="text-blue-300 underline" href="https://x.com/i/bookmarks" target="_blank" rel="noreferrer">your bookmarks</a>.
        </p>
      </header>
      <section className={panel}>
        <div className="flex justify-between text-sm">
          <label htmlFor="links" className="font-semibold">X post links</label>
          <span className="text-white/60">{urls.length} / {BATCH_LIMIT}</span>
        </div>
        <textarea id="links" rows={5} disabled={busy} className={field} spellCheck={false}
          autoCapitalize="none" placeholder="https://x.com/username/status/…"
          value={input} onChange={event => {
            setInput(event.target.value);
            setConfirmed(false);
            setRows([]);
            setProblems([]);
            setMessage("");
          }}/>
        <p className="text-xs text-white/65">One link per line. Only public videos can be imported.</p>
        {duplicates > 0 && <p className="text-sm text-white/70">Duplicate links skipped · {duplicates}</p>}
        {invalid.length > 0 && <p role="alert" className="text-sm text-red-300">Use full X or Twitter post links. Check entry {invalid[0]}.</p>}
        {urls.length > BATCH_LIMIT && <p role="alert" className="text-sm text-red-300">Remove {urls.length - BATCH_LIMIT} links to continue.</p>}
        <div className="flex items-center gap-4">
          <button className={action} disabled={busy || !canCheck} onClick={checkLinks}>
            {phase === "checking" && <Loader2 size={16} className="animate-spin"/>} Find videos
          </button>
          {phase === "checking" && <button className="text-sm" onClick={() => {task.current?.abort(); setMessage("Check cancelled.");}}>Cancel</button>}
        </div>
      </section>

      <div id="batch-status" role="status" className={phase === "publishing" ? "fixed inset-x-3 bottom-6 z-50 mx-auto max-w-xl rounded-xl border border-white/15 bg-neutral-900 p-4 text-sm shadow-xl" : "text-sm text-white/80"}>
        {message}
        {phase === "publishing" && <button className="ml-3 text-blue-300" disabled={stopping}
          onClick={() => {stop.current = true; setStopping(true);}}>
          {stopping ? "Stopping after this video…" : "Stop after this video"}
        </button>}
      </div>
      {problems.length > 0 && <div className="space-y-2 text-sm">
        {problems.map(({url,error}) => <p key={url} className="break-words text-red-300">
          <a href={url} target="_blank" rel="noreferrer" className="underline">{url}</a> · {error}
        </p>)}
      </div>}
      {rows.length > 0 && <fieldset disabled={busy} className="min-w-0 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Review videos · {selected.length} selected</h2>
          <button type="button" className="text-sm text-blue-300" onClick={() => {
            let count = 0;
            setConfirmed(false);
            setRows(rows.map(row => ({...row, selected:!row.published && !selected.length && count++ < BATCH_LIMIT})));
          }}>{selected.length ? "Clear selection" : "Select up to 20"}</button>
        </div>
        <div className="divide-y divide-white/10">
          {reviewed.map(({clip, selected:checked, error, published:postId, caption, tags:individual, includeShared, labels, index}) => (
            <article key={clip.itemId} className="flex items-start gap-3 py-4">
              <div className="relative grid aspect-[4/5] w-[22%] max-w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/10">
                {clip.thumbnail ? <img alt="" loading="lazy" referrerPolicy="no-referrer" src={clip.thumbnail}
                  className="absolute inset-0 h-full w-full object-cover"/> : <Film className="text-white/60"/>}
                {active === clip.itemId && <Loader2 className="relative animate-spin rounded-full bg-black/70 p-1" size={32}/>}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  {postId ? <a className="flex items-center gap-1 text-green-300" href={videoPath(postId,{description:caption,tags:labels})} target="_blank" rel="noreferrer">
                    <Check size={16}/> Published
                  </a> : <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" className="size-4 accent-blue-500" checked={checked}
                      disabled={!checked && selected.length >= BATCH_LIMIT}
                      onChange={() => {setConfirmed(false); update(clip.itemId, {selected:!checked});}}/>
                    Video {index + 1}
                  </label>}
                  <a href={clip.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-300">
                    View on X <ExternalLink size={13}/>
                  </a>
                </div>
                <p className="line-clamp-2 break-words text-xs leading-5 text-white/65">
                  {clip.uploader && <strong>@{clip.uploader} · </strong>}{clip.title}
                </p>
                {checked && <input aria-label={"Caption for video " + (index + 1)} placeholder="Add a caption (optional)"
                  className={field} maxLength={1000} value={caption}
                  onChange={event => update(clip.itemId, {caption:event.target.value})}/>}
                {checked && <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 text-white/75">
                      <input type="checkbox" className="size-4 accent-blue-500" checked={includeShared}
                        aria-label={"Use shared tags for video " + (index + 1)}
                        onChange={event => update(clip.itemId, {includeShared:event.target.checked})}/>
                      Use shared tags
                    </label>
                    <span className={validTags(labels) ? "text-white/60" : "text-amber-300"}>
                      {labels.length} / 10 tags
                    </span>
                  </div>
                  <input aria-label={"Tags for video " + (index + 1)} className={field}
                    placeholder={includeShared ? "Add tags for this video" : "Enter 3–10 tags"}
                    value={individual} onChange={event => update(clip.itemId, {tags:event.target.value})}/>
                  {labels.length > 0 && <p className="break-words text-xs leading-5 text-blue-200">
                    {labels.map(tag => "#" + tag).join(" ")}
                  </p>}
                </div>}
                {error && <p className="break-words text-sm text-red-300">{error}</p>}
              </div>
            </article>
          ))}
        </div>
        <section className={panel}>
          <h2 className="font-semibold">Publishing settings</h2>
          <p className="text-sm leading-relaxed text-white/65">
            Each video becomes a separate public post. Only your caption appears in the description. Goongram picks the highest available resolution up to 100 MB.
          </p>
          <label className="block space-y-2 text-sm">
            <span>Audience</span>
            <select className={field} value={audience} onChange={e => setAudience(e.target.value as AudienceType)}>
              <option value="">Choose an audience</option>
              {audiences.map(a => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}
            </select>
          </label>
          <label className="block space-y-2 text-sm">
            <span>Shared tags (optional)</span>
            <input className={field} value={tags} placeholder="Separate tags with commas" onChange={e => setTags(e.target.value)}/>
          </label>
          <p className="text-xs leading-5 text-white/70">
            Each video needs 3–10 unique tags. Add more under a video or uncheck “Use shared tags” to give it its own set.
          </p>
          {invalidRow && <p role="status" className="text-sm text-amber-300">
            Video {invalidRow.index + 1} has {invalidRow.labels.length} tags. Choose 3–10 to publish.
          </p>}
          <label className="flex items-start gap-3 text-sm leading-5">
            <input className="mt-1 size-4 shrink-0 accent-blue-500" type="checkbox" checked={confirmed}
              onChange={e => setConfirmed(e.target.checked)}/>
            I have permission to publish every selected video. Everyone in explicit media is an adult and consented to its creation and public distribution.
          </label>
          <button disabled={!canPublish} className={action + " w-full"} onClick={publish}>
            {phase === "publishing" ? "Publishing…" : `Publish ${selected.length} video${selected.length === 1 ? "" : "s"}`}
          </button>
          <p className="text-center text-xs text-white/60">Keep this page open while the videos transfer.</p>
        </section>
      </fieldset>}
    </main>
  );
}
