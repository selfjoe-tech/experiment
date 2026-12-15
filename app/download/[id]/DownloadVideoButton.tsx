"use client";

import { useEffect, useRef, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";

type Props = { sourceUrl: string; username: string; filename: string };
const LIMIT = 200 * 1024 * 1024;

export default function DownloadVideoButton({ sourceUrl, username, filename }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [label, setLabel] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const blobUrl = useRef<string | null>(null);
  const outputName = filename.replace(/\.[^.]+$/, "") + ".mp4";

  useEffect(() => () => {
    abort.current?.abort();
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
  }, []);

  useEffect(() => {
    if (!loading) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [loading]);

  async function download() {
    if (abort.current) return;
    setLoading(true);
    setError("");
    setReady(null);
    if (blobUrl.current) {
      URL.revokeObjectURL(blobUrl.current);
      blobUrl.current = null;
    }
    setLabel("Retrieving video…");
    setProgress(null);
    const controller = new AbortController();
    abort.current = controller;
    const signal = controller.signal;
    try {
      const response = await fetch(sourceUrl, { signal, mode: "cors", credentials: "omit" });
      if (!response.ok) throw new Error("Unable to retrieve video (HTTP " + response.status + ").");
      const mime = response.headers.get("content-type")?.split(";")[0] || "application/octet-stream";
      const length = Number(response.headers.get("content-length") || 0);
      if (length > LIMIT) {
        await response.body?.cancel();
        throw new Error("This video exceeds the 200 MB browser processing limit.");
      }
      if (!response.body) throw new Error("Your browser does not support streaming downloads.");
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let received = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          received += part.value.byteLength;
          if (received > LIMIT) {
            await reader.cancel();
            throw new Error("This video exceeds the 200 MB browser processing limit.");
          }
          chunks.push(part.value as BlobPart);
          setProgress(length > 0 ? Math.min(25, Math.floor(received / length * 25)) : null);
        }
      } finally {
        reader.releaseLock();
      }
      if (!received) throw new Error("The video file is empty.");
      signal.throwIfAborted();
      const file = new File(chunks, filename, { type: mime });
      chunks.length = 0;
      setProgress(25);
      setLabel("Preparing your download…");
      const { watermarkDownloadVideo } = await import("@/lib/client/uploadWatermark");
      const processed = await watermarkDownloadVideo(file, username, {
        signal,
        onStage: setLabel,
        onProgress: ratio => setProgress(Math.min(99, 25 + Math.round(ratio * 74))),
      });
      signal.throwIfAborted();
      blobUrl.current = URL.createObjectURL(processed.file);
      setReady(blobUrl.current);
      setProgress(100);
      setLabel("Your video is ready.");
      const anchor = document.createElement("a");
      anchor.href = blobUrl.current;
      anchor.download = outputName;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (cause) {
      if (!signal.aborted) {
        console.error("Video download preparation failed", cause);
        setError("Unable to prepare your download.");
      }
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setLoading(false);
      }
    }
  }

  return <div className="space-y-3">
    <button type="button" onClick={() => { void download(); }} disabled={loading}
      className="inline-flex h-12 min-w-[210px] items-center justify-center gap-2 rounded-lg bg-pink-500 px-6 text-[13px] font-semibold text-white transition hover:bg-pink-400 disabled:cursor-wait disabled:opacity-60">
      {loading ? <LoaderCircle size={18} className="animate-spin"/> : <Download size={18}/>}
      {loading ? "Preparing download…" : "Download video"}
    </button>
    {loading && <div role="status" className="max-w-md space-y-2 text-xs text-white/65">
      <div className="flex items-center justify-between gap-2"><span>{label}</span>{progress !== null && <span>{progress}%</span>}</div>
      <progress max={100} value={progress ?? undefined} className="h-2 w-full accent-pink-500"/>
      <p>Keep this page open while your download is being prepared.</p>
      <button type="button" className="underline underline-offset-2" onClick={() => abort.current?.abort()}>Cancel</button>
    </div>}
    {ready && <p role="status" className="text-xs text-white/65">Your video is ready. <a href={ready} download={outputName} className="underline underline-offset-2">Save again</a></p>}
    <p className="text-[11px] leading-5 text-white/40">MP4 video · watermark at the midpoint</p>
    {error && <div role="alert" className="max-w-md rounded-lg border border-rose-400/20 bg-rose-500/[.08] p-3 text-xs leading-5 text-rose-200">
      {error} Try again or use a device with more available memory.
    </div>}
  </div>;
}
