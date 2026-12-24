"use client";

import {watchKey} from "@/lib/videoPath";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { XIcon } from "@/app/components/ui/ContactUs";
import {
  ArrowDownToLine, Check, CircleAlert, ExternalLink, Link2, LoaderCircle, ShieldCheck,
} from "lucide-react";
import {
  EXTERNAL_VIDEO_PLATFORMS,
  parseExternalVideoUrl,
  type ExternalVideoInfo,
  type VideoQuality,
} from "@/lib/external-download";

const MAX_BROWSER_FILE_BYTES = 200 * 1024 * 1024;

function PlatformLogo({ platform }: { platform: "x" | "redgifs" }) {
  if (platform === "x") {
    return <span className="flex h-10 w-10 items-center justify-center text-white" aria-label="X">
      <XIcon />
    </span>;
  }
  return <span className="flex h-11 w-[118px] items-center justify-center" aria-label="Redgifs">
    {/* Official Redgifs brand SVG. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="https://www.redgifs.com/static/logo-full-red-C9X7m0yF.svg"
      width={112} height={28} alt="Redgifs logo" className="block max-h-9 w-full object-contain"/>
  </span>;
}


type Target =
  | { kind: "goongram"; id: number; url: string }
  | { kind: "direct"; url: string; filename: string }
  | { kind: "external"; url: string; info: ExternalVideoInfo; items: ExternalVideoInfo[] };

const imageFile = /\.(?:jpe?g|png|webp|gif|avif)$/i;

function classifyUrl(input: string): Target | { kind: "social"; url: string } | null {
  if (input.length > 2048) return null;
  let url: URL;
  try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const normalized = url.toString();

  if (host === "goongram.com" || host === "www.goongram.com") {
    const key=watchKey(url.pathname.match(/^\/watch\/([^/]+)\/?$/)?.[1]||"");
    if(key)return {kind:"goongram",id:key,url:normalized};
    const match = url.pathname.match(/^\/download\/([1-9][0-9]*)(?:\/)?$/);
    if (match && Number.isSafeInteger(Number(match[1]))) {
      return { kind: "goongram", id: Number(match[1]), url: normalized };
    }
  }

  const social = parseExternalVideoUrl(normalized);
  if (social) return { kind: "social", url: social.url };

  const format = url.searchParams.get("format") || "";
  if (host === "pbs.twimg.com" && /^\/media\/[\w-]+$/.test(url.pathname) && /^(?:jpe?g|png|gif|webp)$/i.test(format)) {
    return {kind:"direct",url:normalized,filename:url.pathname.slice(7)+"."+format};
  }
  // A social post's HTML page is not a video file. Never pretend otherwise.
  // Direct R2 videos, and HTTPS media files from CORS-enabled hosts, are supported.
  if (host !== "media.goongram.com" && !imageFile.test(url.pathname) && !/\.(mp4|webm|mov|m4v)$/i.test(url.pathname)) return null;
  let basename = "video.mp4";
  try {
    basename = decodeURIComponent(url.pathname.split("/").pop() || "video.mp4");
  } catch {}
  basename = basename.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/^\.+/, "").slice(0, 100) || "video.mp4";
  if (!imageFile.test(basename) && !/\.(mp4|webm|mov|m4v)$/i.test(basename)) basename += ".mp4";
  return { kind: "direct", url: normalized, filename: basename };
}

function readableSize(bytes: number) {
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

async function postJson(path: string, value: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error || (response.status === 404
      ? "The downloader service is unavailable. Refresh the page and try again."
      : "Unable to process that link. Try again shortly."));
  }
  return data;
}

async function downloadInBrowser(
  url: string,
  filename: string,
  signal: AbortSignal,
  onProgress: (percent: number | null) => void,
  downloads: Map<string, number>,
) {
  // Try the browser transfer before using a signed relay for supported hosts.
  const response = await fetch(url, {
    method: "GET",
    mode: "cors",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("The media host returned HTTP " + response.status + ".");
  const mime = (response.headers.get("content-type") || "").toLowerCase();
  if (mime.includes("text/html") || mime.includes("application/json") || mime.includes("text/xml")) {
    throw new Error("This link returned a web page instead of a media file.");
  }
  if (imageFile.test(filename) && !/^image\/(jpeg|png|webp|gif|avif)(;|$)/.test(mime)) {
    throw new Error("The source did not return a supported image.");
  }
  const total = Number(response.headers.get("content-length") || "0");
  if (total > MAX_BROWSER_FILE_BYTES) {
    await response.body?.cancel();
    throw new Error("This file exceeds the 200 MB browser download limit.");
  }

  let blob: Blob;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        received += part.value.byteLength;
        if (received > MAX_BROWSER_FILE_BYTES) {
          await reader.cancel();
          throw new Error("This file exceeds the 200 MB browser download limit.");
        }
        chunks.push(part.value as BlobPart);
        onProgress(total > 0 ? Math.min(100, Math.round(received / total * 100)) : null);
      }
    } finally {
      reader.releaseLock();
    }
    blob = new Blob(chunks, { type: mime || "application/octet-stream" });
  } else {
    blob = await response.blob();
  }
  if (!blob.size) throw new Error("The file was empty.");

  signal.throwIfAborted();
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  downloads.set(blobUrl, window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
    downloads.delete(blobUrl);
  }, 60_000));
}

export default function UrlDownloaderClient() {
  const [url, setUrl] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [quality, setQuality] = useState<VideoQuality>("best");
  const [status, setStatus] = useState<"idle" | "inspecting" | "downloading">("idle");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [downloadStarted, setDownloadStarted] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const downloads = useRef(new Map<string, number>());
  useEffect(() => {
    const pending = downloads.current;
    const release = () => {
      abortRef.current?.abort();
      for (const [url, timer] of pending) {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      pending.clear();
    };
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("pagehide", release);
      release();
    };
  }, []);

  function resetInput(next: string) {
    abortRef.current?.abort();
    setUrl(next);
    setTarget(null);
    setError("");
    setProgress(null);
    setDownloadStarted(false);
  }

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "idle") return;
    setError("");
    setTarget(null);
    setDownloadStarted(false);
    const parsed = classifyUrl(url);
    if (!parsed) {
      setError("Enter a Goongram video link, an X or Redgifs post URL, or a direct HTTPS image or video link.");
      return;
    }
    if (parsed.kind === "direct" && !imageFile.test(parsed.filename) && new URL(parsed.url).hostname === "media.goongram.com") {
      setStatus("inspecting");
      try {
        const { createClient } = await import("@/lib/supabase/client");
        const source = new URL(parsed.url);
        source.search = ""; source.hash = "";
        const { data, error } = await createClient().from("media").select("id")
          .eq("media_type", "video").eq("storage_path", source.toString()).maybeSingle();
        if (error || !data?.id) throw new Error("Please use the Goongram watch or download page link for this video.");
        setTarget({ kind: "goongram", id: Number(data.id), url: "https://goongram.com/download/" + data.id });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not locate this Goongram video.");
      } finally { setStatus("idle"); }
      return;
    }
    if (parsed.kind !== "social") {
      setTarget(parsed);
      return;
    }

    setStatus("inspecting");
    try {
      const info = await postJson("/api/external-download/inspect", { url: parsed.url }) as ExternalVideoInfo & {items?: ExternalVideoInfo[]};
      const items = info.items?.length ? info.items : [info];
      setTarget({ kind: "external", url: parsed.url, info:items[0], items });
      setQuality("best");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to inspect that link.");
    } finally {
      setStatus("idle");
    }
  }

  async function startDownload(selectedQuality: VideoQuality = quality) {
    if (!target || status !== "idle") return;
    setError("");
    setDownloadStarted(false);

    if (target.kind === "goongram") {
      window.location.assign("/download/" + target.id);
      return;
    }

    setStatus("downloading");
    setProgress(null);
    try {
      if (target.kind === "direct") {
        const controller = new AbortController();
        abortRef.current = controller;
        await downloadInBrowser(target.url, target.filename, controller.signal, setProgress, downloads.current);
      } else {
        // Resolve this public social post on Goongram's existing Vercel
        // function, then transfer video bytes using the visitor's browser.
        const data = await postJson("/api/external-download/link", {
          url: target.url, quality: selectedQuality,ticket:target.info.ticket, itemId:target.info.itemId,
        }) as { downloadUrl?: string; filename?: string; fallbackUrl?: string | null };
        if (!data.downloadUrl) throw new Error("The extractor did not return a media file.");

        const filename = data.filename || "goongram-video.mp4";
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          await downloadInBrowser(data.downloadUrl, filename, controller.signal, setProgress, downloads.current);
        } catch (directError) {
          if (controller.signal.aborted) throw directError;
          // Some platform CDNs block cross-origin browser fetches. Only
          // attempt the restricted signed same-origin relay in that case.
          const reason = directError instanceof Error ? directError.message : "";
          const blocked = /Failed to fetch|Load failed|NetworkError/i.test(reason);
          if (!blocked || !data.fallbackUrl) throw directError;
          setProgress(null);
          await downloadInBrowser(
            new URL(data.fallbackUrl, window.location.origin).toString(),
            filename, controller.signal, setProgress, downloads.current,
          );
        }
      }
      setDownloadStarted(true);
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) {
        const message = cause instanceof Error ? cause.message : "The download failed.";
        setError(target.kind === "direct" && message === "Failed to fetch"
          ? "The media host blocked cross-origin browser downloads (CORS), or the file is unavailable. Goongram R2 media supports this flow."
          : message);
      }
    } finally {
      abortRef.current = null;
      setStatus("idle");
    }
  }

  const isImage = target?.kind === "external" ? target.info.kind === "image" :
    target?.kind === "direct" && imageFile.test(target.filename);
  const title = target?.kind === "external"
    ? target.info.title
    : target?.kind === "goongram"
      ? "Goongram video #" + target.id
      : target?.filename || "";

  return (
    <div className="space-y-6">
      <form onSubmit={(event) => { void inspect(event); }}
        className="rounded-2xl border border-white/10 bg-[#14151a] p-5 shadow-[0_16px_60px_rgba(0,0,0,.28)] sm:p-7">
        <label htmlFor="external-video-url" className="block text-[14px] font-semibold text-white">Post or file link</label>
        <p className="mt-1 text-[13px] leading-6 text-white/50">
          Paste an X post, a Goongram or Redgifs video, or a direct image or video URL.
        </p>
        <div className="mt-5 flex min-w-0 items-center gap-3 rounded-xl border border-white/15 bg-[#0b0d10] px-3.5 focus-within:border-pink-400/70">
          <Link2 className="shrink-0 text-white/45" size={19} />
          <input
            id="external-video-url" type="url" inputMode="url" autoCapitalize="none"
            autoComplete="off" spellCheck={false} value={url} disabled={status !== "idle"}
            onChange={(event) => resetInput(event.target.value)}
            placeholder="https://x.com/username/status/123456789"
            required
            className="h-14 min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-white/35 sm:text-[14px]"
          />
          {!!url && <button type="button" disabled={status !== "idle"} onClick={() => resetInput("")}
            className="shrink-0 rounded-md px-2 py-1 text-xs text-white/45 transition hover:bg-white/10 hover:text-white">
            Clear
          </button>}
        </div>
        <button type="submit" disabled={status !== "idle"}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-5 text-[14px] font-semibold text-white transition hover:bg-pink-400 disabled:cursor-wait disabled:opacity-60">
          {status === "inspecting" ? <LoaderCircle size={18} className="animate-spin" /> : <ArrowDownToLine size={18} />}
          {status === "inspecting" ? "Checking link..." : "Check link"}
        </button>
        <p className="mt-4 text-[11px] leading-5 text-white/40">
          For posts with several attachments, select a file to download.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXTERNAL_VIDEO_PLATFORMS.map((site) => (
            <div key={site.key} aria-label={"Supported platform: " + site.name}
              className="flex h-[58px] min-w-[126px] items-center justify-center rounded-xl border border-white/10 bg-white/[.035] px-3 transition-colors hover:border-white/25 hover:bg-white/[.07]">
              <PlatformLogo platform={site.key}/>
            </div>
          ))}
        </div>
      </form>

      {!!error && <div role="alert"
        className="flex gap-3 rounded-xl border border-rose-500/25 bg-rose-500/[.08] p-4 text-[13px] leading-6 text-rose-100">
        <CircleAlert size={18} className="mt-0.5 shrink-0" /><div><p>{error}</p>{parseExternalVideoUrl(url) && <a href={parseExternalVideoUrl(url)!.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 underline underline-offset-2">Open original post <ExternalLink size={13}/></a>}</div>
      </div>}

      {!!target && <section aria-label="Download options"
        className="overflow-hidden rounded-2xl border border-white/10 bg-[#14151a]">
        <div className="flex gap-4 p-5 sm:p-6">
          {target.kind === "external" && target.info.thumbnail && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={target.info.thumbnail} alt="" referrerPolicy="no-referrer"
              className="h-24 w-24 shrink-0 rounded-lg object-cover"
              onError={(event) => { event.currentTarget.style.display = "none"; }}/>
          )}
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-pink-300">
              <Check size={14}/>
              {isImage ? "Image found" : target.kind === "direct" ? "Direct video file" : target.kind === "goongram" ? "Goongram video" : "Video found"}
            </span>
            <h2 className="mt-2 break-words text-[18px] font-semibold leading-7 tracking-tight text-white">{title}</h2>
            <p className="mt-2 text-xs leading-5 text-white/50">
              {target.kind === "goongram" ? "Open the video's download page to save the video."
                : target.kind === "direct" ? "Original quality. File bytes are fetched by your browser, not by Goongram's servers."
                : isImage ? "Original image quality." : "Choose an available video quality. Media availability depends on the source."}
            </p>
          </div>
        </div>
        <div className="border-t border-white/10 p-5 sm:p-6">
          {target.kind === "external" && <>
            {target.items.length > 1 && (
              <fieldset disabled={status !== "idle"} className="mb-5">
                <legend className="mb-3 text-sm font-medium">Choose a file ({target.items.length})</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {target.items.map((item,index) => (
                    <button type="button" key={item.itemId ?? index} aria-pressed={target.info === item}
                      className="overflow-hidden rounded-xl border border-white/15 bg-white/5 text-xs aria-pressed:border-pink-400 aria-pressed:bg-pink-500/15 disabled:opacity-60"
                      onClick={() => {
                        setTarget({...target,info:item});
                        setQuality("best");
                        setError("");
                        setProgress(null);
                        setDownloadStarted(false);
                      }}>
                      {item.thumbnail && <img src={item.thumbnail} alt="" referrerPolicy="no-referrer" className="aspect-video w-full object-cover" />}
                      <span className="block py-2.5">{index+1}. {item.kind === "image" ? "Image" : "Video"}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {!isImage && <>
            <label htmlFor="download-quality" className="mb-2 block text-[13px] font-medium text-white">Video resolution</label>
            <select id="download-quality" value={String(quality)} disabled={status !== "idle"}
              onChange={(event) => setQuality(event.target.value === "best" ? "best" : Number(event.target.value))}
              className="mb-4 h-12 w-full rounded-xl border border-white/15 bg-[#0b0d10] px-3 text-[13px] text-white outline-none focus:border-pink-400/70">
              {target.info.qualityOptions.map(option => <option key={option.quality} value={option.quality}>
                {option.label}{option.size ? " · " + readableSize(option.size) : ""}
              </option>)}
            </select>
            </>}
            <button type="button" disabled={status !== "idle"} onClick={() => { void startDownload(); }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-5 text-sm font-semibold text-white transition hover:bg-pink-400 disabled:cursor-wait disabled:opacity-60">
              {status === "downloading" ? <LoaderCircle size={18} className="animate-spin"/> : <ArrowDownToLine size={18}/>}
              {status === "downloading" ? "Downloading..." : isImage ? "Download image" : "Download MP4"}
            </button>
            <button type="button" disabled={status !== "idle"} onClick={() => resetInput("")}
              className="mt-3 w-full rounded-xl border border-white/15 px-4 py-3 text-sm text-white/65 hover:bg-white/5 disabled:opacity-50">Try another link</button>
          </>}
          {target.kind !== "external" && <button type="button" disabled={status !== "idle"} onClick={() => { void startDownload(); }}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-5 text-sm font-semibold text-white transition hover:bg-pink-400 disabled:cursor-wait disabled:opacity-60">
            {status === "downloading" ? <LoaderCircle size={18} className="animate-spin"/> : <ArrowDownToLine size={18}/>}
            {status === "downloading" ? "Downloading..." : target.kind === "goongram" ? "Open download page" : isImage ? "Download image" : "Download video"}
          </button>}
          {status === "downloading" && target.kind !== "goongram" && (
            <p role="status" className="mt-3 text-center text-xs text-white/65">
              {progress !== null ? "Downloaded " + progress + "%" : "Transferring file to your device..."}
            </p>
          )}
          {downloadStarted && <p role="status" className="mt-3 text-xs leading-5 text-white/65">
            Download request sent to your browser.
          </p>}
          {target.kind === "direct" && <a href={target.url} target="_blank" rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-white/60 underline underline-offset-2 hover:text-white">
            Open original file <ExternalLink size={13}/>
          </a>}
          {target.kind === "direct" && <p className="mt-2 text-[11px] leading-5 text-white/40">
            Maximum 200 MB per browser download. Other media hosts must allow cross-origin requests.
          </p>}
        </div>
      </section>}

      <div className="flex items-start gap-3 rounded-xl border border-white/[.08] bg-white/[.025] px-4 py-4 text-[12px] leading-6 text-white/45">
        <ShieldCheck size={19} className="mt-0.5 shrink-0 text-white/50"/>
        Download only content you own or have permission to save. This tool does not bypass DRM, login restrictions or private accounts.
      </div>
    </div>
  );
}
