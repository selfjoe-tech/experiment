"use client";
import {useShare} from "@/app/components/Rewards";

import React, { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { REELS_SHORTCUTS } from "@/lib/reelsShortcuts";
import { Keyboard } from "lucide-react";
import {
  X as XIcon,
  ChevronLeft,
  ChevronRight,
  Flag,
  Share2,
  Code2,
  MessageSquareWarning,
  Check,
  Download,
  Link2,
} from "lucide-react";
import {
  REPORT_REASONS,
  ReportReason,
  submitReportClient,
} from "@/lib/actions/reports";

import { Portal } from "@/components/ui/Portal"; // adjust path

type Props = {
  open: boolean;
  onClose: () => void;
  mediaId: number | string;
  videoUrl?: string; // Used for image downloads; videos have their own download page.
  sharePath?: string;
  onShared?: () => void;
  allowEmbed?: boolean;
  /** Disable download actions on discovery/feed cards; watch pages remain enabled. */
  allowDownload?: boolean;
  initialMode?: "options" | "share" | "report-step1";
  extraActions?: React.ReactNode;
  presentation?: "default" | "reels" | "carousel";
};

type Mode = "options" | "shortcuts" | "share" | "report-step1" | "report-step2" | "report-done";

function getSupabasePublicFilename(url: string, fallback: string) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    const last = parts[parts.length - 1] || "";
    const clean = decodeURIComponent(last);
    return clean || fallback;
  } catch {
    const last = (url.split("?")[0] || "").split("/").pop() || "";
    return last || fallback;
  }
}

/**
 * Force download via fetch -> blob -> <a download>
 * Notes:
 * - This will use memory proportional to file size (big videos = big RAM).
 * - Requires CORS to allow GET from your origin (Supabase public URLs usually do).
 */
async function forceDownload(url: string, filename: string) {
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);

  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();

  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
}

export default function VideoOptionsModal({
  open,
  onClose,
  mediaId,
  videoUrl,
  sharePath,
  onShared,
  allowEmbed = true,
  allowDownload = true,
  initialMode = "options",
  extraActions,
  presentation = "default",
}: Props) {
  const reels = presentation !== "default";
  const openerRef = useRef<HTMLElement | null>(null);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<"embed" | "share" | null>(null);

  const [mode, setMode] = useState<Mode>(initialMode);
  const [selectedReason, setSelectedReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // download UX
  const [dlLoading, setDlLoading] = useState(false);
  const [dlError, setDlError] = useState<string | null>(null);

  const share=useShare();
  const [tracked,setTracked]=useState<boolean>();
  // share UX
  const [showEmbedCode, setShowEmbedCode] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  // Reset internal state whenever the modal opens/closes
  useEffect(() => {
    if (!open) {
      setMode(initialMode);
      setSelectedReason(null);
      setNote("");
      setCopied(null);
      setSubmitting(false);
      setSubmitError(null);

      setDlLoading(false);
      setDlError(null);

      setShowEmbedCode(false);
    }
  }, [open, initialMode]);


  if (!open) return null;

  const idStr = String(mediaId);
  const shareUrl = share(origin !== "" ? `${origin}${sharePath || `/watch/${idStr}`}` : (sharePath || `/watch/${idStr}`),tracked);
  const embedUrl = origin !== "" ? `${origin}/embed/${idStr}` : `/embed/${idStr}`;

  const iframeSnippet = `<iframe src="${embedUrl}" width="360" height="640" style="border:0;overflow:hidden" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"></iframe>`;

  const fallbackName = `goongram_${idStr}.mp4`;
  const downloadName = getSupabasePublicFilename(videoUrl || "", fallbackName);
  const videoDownloadHref = allowEmbed && /^[1-9][0-9]*$/.test(idStr) ? `/download/${idStr}` : null;

  const copyText = async (text: string, kind: "embed" | "share") => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === "share") onShared?.();
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    } catch (err) {
      console.error("clipboard error", err);
    }
  };

  const openExternal = (url: string) => {
    try {
      window.open(url, "_blank", "noopener,noreferrer");
      onShared?.();
    } catch (e) {
      console.error("openExternal error", e);
    }
  };

  const redditShareUrl = `https://www.reddit.com/submit?type=LINK&url=${encodeURIComponent(
    shareUrl
  )}`;

  const xShareUrl = `https://x.com/intent/tweet?url=${encodeURIComponent(shareUrl)}`;

  const handleDownload = async () => {
    if (!videoUrl) return;

    setDlError(null);
    setDlLoading(true);
    try {
      await forceDownload(videoUrl, downloadName);
    } catch (e: any) {
      console.error("download error", e);
      setDlError(
        "Download failed. If this keeps happening, try opening the media URL in a new tab and downloading from there."
      );
    } finally {
      setDlLoading(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!selectedReason) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      await submitReportClient({
        mediaId,
        reason: selectedReason,
        note: note.trim() || undefined,
      });
      setMode("report-done");
    } catch (err: any) {
      console.error("submitReport error", err);
      setSubmitError(err.message ?? "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  const baseCardClass =
    "w-full max-w-[440px] rounded-2xl bg-[#15161a] border border-white/10 text-sm text-white shadow-[0_30px_110px_rgba(0,0,0,.8)] overflow-hidden";

  const rowClass = reels
    ? "flex min-h-12 w-full items-center justify-between px-2 py-3 text-left transition hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-white"
    : "w-full flex items-center justify-between rounded-lg border-b border-white/[.07] px-3 py-4 text-left hover:bg-white/[.05] transition";

  const iconBubble = "inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/[.07]";

  const title = mode === "shortcuts" ? "Keyboard shortcuts" : mode === "share" ? "Share" : mode.startsWith("report") ? "Report" : "Options";
  const back = () => {
    if (mode === "report-step2") setMode("report-step1");
    else if (initialMode === "options") setMode("options");
    else onClose();
  };
  const content = <>
          {reels && <div aria-hidden="true" className="mx-auto mt-3 h-1 w-10 shrink-0 rounded-full bg-white/25 sm:hidden"/>}
          <div className={reels ? "relative flex min-h-14 shrink-0 items-center justify-center px-12" : "flex items-center justify-between px-5 pt-4 pb-2"}>
            {reels && mode !== "options" && mode !== "report-done" && <button type="button" onClick={back}
              aria-label="Back" className="absolute left-3 grid h-10 w-10 place-items-center rounded-full hover:bg-white/5">
              <ChevronLeft size={24}/>
            </button>}
            {reels ? <DialogPrimitive.Title className="text-[15px] font-semibold tracking-tight">{title}</DialogPrimitive.Title>
              : <h2 className="text-base font-semibold">{title}</h2>}
            <button type="button" onClick={onClose} aria-label="Close"
              className={reels ? "absolute right-3 grid h-10 w-10 place-items-center rounded-full hover:bg-white/5" : "rounded-full p-2 transition hover:bg-white/10"}>
              <XIcon className={reels ? "h-5 w-5" : "h-4 w-4"}/>
            </button>
          </div>
          <div className={reels ? "min-h-0 overflow-y-auto overscroll-contain" : ""}>
          {/* ===================== OPTIONS ===================== */}
          {mode === "options" && reels && (
            <div className="px-4 pb-5">
              <div className="grid grid-cols-2 gap-3 pb-4">
                <button type="button" onClick={() => { setShowEmbedCode(false); setMode("share"); }} className="flex min-h-[86px] flex-col items-center justify-center gap-2 rounded-2xl bg-white/[.07] px-2 py-3 text-[13px] font-medium transition hover:bg-white/[.12] focus-visible:outline-2 focus-visible:outline-white"><Share2 size={24} strokeWidth={1.7}/>Share</button>
                <button type="button" onClick={() => void copyText(shareUrl,"share")} className="flex min-h-[86px] flex-col items-center justify-center gap-2 rounded-2xl bg-white/[.07] px-2 py-3 text-[13px] font-medium transition hover:bg-white/[.12] focus-visible:outline-2 focus-visible:outline-white">{copied==="share"?<Check size={24} strokeWidth={1.7}/>:<Link2 size={24} strokeWidth={1.7}/>}<span aria-live="polite">{copied==="share"?"Copied":"Copy link"}</span></button>
              </div>
              <div className="border-t border-white/10 pt-1">
                {extraActions}
                {presentation==="reels"&&<button type="button" onClick={()=>setMode("shortcuts")} className={rowClass}><span className="flex items-center gap-3"><Keyboard size={23} strokeWidth={1.7}/>Keyboard shortcuts</span><ChevronRight size={17} className="text-white/40"/></button>}
                {allowEmbed && <button type="button" onClick={()=>{setShowEmbedCode(true);setMode("share");}} className={rowClass}><span className="flex items-center gap-3"><Code2 size={23} strokeWidth={1.7}/>Embed</span><ChevronRight size={17} className="text-white/40"/></button>}
                {allowDownload && (videoDownloadHref ? <a href={videoDownloadHref} onClick={onClose} className={rowClass}><span className="flex items-center gap-3"><Download size={23} strokeWidth={1.7}/>Download video</span></a> : videoUrl ? <button type="button" onClick={handleDownload} disabled={dlLoading} className={rowClass}><span className="flex items-center gap-3"><Download size={23} strokeWidth={1.7}/>{dlLoading?"Downloading…":"Download image"}</span></button> : null)}
                {dlError && <p role="alert" className="px-2 text-xs text-red-400">{dlError}</p>}
                <button type="button" onClick={()=>setMode("report-step1")} className={rowClass+" text-[#ff5065]"}><span className="flex items-center gap-3"><Flag size={23} strokeWidth={1.7}/>Report</span><ChevronRight size={17} className="text-white/40"/></button>
              </div>
            </div>
          )}
          {mode === "options" && !reels && (
            <div className="px-5 pb-5 space-y-2 max-h-[65dvh] overflow-y-auto">
              {extraActions}
              {/* Share -> opens the Share screen (instead of copying) */}
              <button
                type="button"
                onClick={() => { setShowEmbedCode(false); setMode("share"); }}
                className="w-full flex items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 hover:bg-white/5 transition"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10">
                    <Share2 className="h-4 w-4" />
                  </span>
                  <span>Share</span>
                </div>
                <span className="text-[11px] text-white/60">Open</span>
              </button>

              {/* Report CTA */}
              <button
                type="button"
                onClick={() => setMode("report-step1")}
                className="w-full flex items-center gap-2 rounded-xl border border-red-500/50 text-red-400 px-3 py-2.5 hover:bg-red-500/10 text-left transition"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-red-500/20">
                  <MessageSquareWarning className="h-4 w-4" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-medium">Report content</span>
                  <span className="text-[11px] text-red-300/80">
                    Flag this upload for review
                  </span>
                </div>
              </button>

              {/* Video downloads are only exposed on /watch; image saving remains available. */}
              {allowDownload && <div className="space-y-2">
                {videoDownloadHref ? (
                  <a href={videoDownloadHref} onClick={onClose}
                    className="flex w-full items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 transition hover:bg-white/5">
                    <span className="flex items-center gap-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10">
                        <Download className="h-4 w-4"/>
                      </span>
                      Download video
                    </span>
                    <span className="text-[11px] text-white/45">Open page</span>
                  </a>
                ) : videoUrl ? (
                  <>
                    <button type="button" onClick={handleDownload} disabled={dlLoading}
                      className="flex w-full items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 transition hover:bg-white/5 disabled:opacity-60">
                      <span className="flex items-center gap-2">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10">
                          <Download className="h-4 w-4"/>
                        </span>
                        {dlLoading ? "Downloading…" : "Download image"}
                      </span>
                    </button>
                    {dlError && <p role="alert" className="text-[11px] text-red-400">{dlError}</p>}
                    <a href={videoUrl} target="_blank" rel="noopener noreferrer"
                      className="block text-[11px] text-pink-400 underline underline-offset-2 hover:text-white">
                      Open file if download fails
                    </a>
                  </>
                ) : null}
              </div>}
            </div>
          )}

          {mode === "shortcuts" && <div className="space-y-1 px-5 pb-6">{REELS_SHORTCUTS.map(item=><div key={item.key} className="flex min-h-12 items-center justify-between gap-4 border-b border-white/10 py-2"><span>{item.label}</span><kbd className="rounded-md border border-white/20 bg-white/10 px-2 py-1 text-xs">{item.key==="ArrowUp"?"↑":item.key==="ArrowDown"?"↓":item.key==="Escape"?"Esc":item.key}</kbd></div>)}</div>}
          {/* ===================== SHARE ===================== */}
          {mode === "share" && (
            <div className="px-5 pb-5 space-y-4">
              {share(shareUrl,true).includes("ref=")&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shareUrl.includes("ref=")} onChange={e=>setTracked(e.target.checked)}/> Include my referral code</label>}
              {/* Copy Link */}
              <button
                type="button"
                onClick={() => copyText(shareUrl, "share")}
                className={rowClass}
              >
                <div className="flex items-center gap-3">
                  <span className={iconBubble}>
                    <Link2 className="h-4 w-4" />
                  </span>
                  <span>Copy Link</span>
                </div>

                <span className="text-[11px] text-white/70 flex items-center gap-1">
                  {copied === "share" && <Check className="h-3 w-3" />}
                  {copied === "share" ? "Copied" : "Copy"}
                </span>
              </button>

              {/* Embed (toggle showing code) */}
              {allowEmbed && <button
                type="button"
                onClick={() => setShowEmbedCode((v) => !v)}
                className={rowClass}
              >
                <div className="flex items-center gap-3">
                  <span className={iconBubble}>
                    <Code2 className="h-4 w-4" />
                  </span>
                  <span>Embed</span>
                </div>

                <span className="text-[11px] text-white/60">
                  {showEmbedCode ? "Hide" : "Show"}
                </span>
              </button>}

              {allowEmbed && showEmbedCode && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => copyText(iframeSnippet, "embed")}
                    className="w-full flex items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 hover:bg-white/5 transition"
                  >
                    <span className="text-[12px] text-white/80">Copy embed code</span>
                    <span className="text-[11px] text-white/70 flex items-center gap-1">
                      {copied === "embed" && <Check className="h-3 w-3" />}
                      {copied === "embed" ? "Copied" : "Copy"}
                    </span>
                  </button>

                  <textarea
                    readOnly
                    rows={3}
                    className="w-full text-[11px] bg-black/70 border border-white/10 rounded-lg px-2 py-1.5 font-mono resize-none"
                    value={iframeSnippet}
                  />
                </div>
              )}

              {/* Social Share */}
              <div className="pt-1">
                <div className="text-[12px] text-white/70 mb-2">Social Share</div>

                <div className="space-y-2">
                  {/* Reddit */}
                  <button
                    type="button"
                    onClick={() => openExternal(redditShareUrl)}
                    className={rowClass}
                  >
                    <div className="flex items-center gap-3">
                      <span className={iconBubble}>
                        <span className="text-sm font-semibold"><svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" fill="currentColor" className="bi bi-reddit" viewBox="0 0 16 16">
                          <path d="M6.167 8a.83.83 0 0 0-.83.83c0 .459.372.84.83.831a.831.831 0 0 0 0-1.661m1.843 3.647c.315 0 1.403-.038 1.976-.611a.23.23 0 0 0 0-.306.213.213 0 0 0-.306 0c-.353.363-1.126.487-1.67.487-.545 0-1.308-.124-1.671-.487a.213.213 0 0 0-.306 0 .213.213 0 0 0 0 .306c.564.563 1.652.61 1.977.61zm.992-2.807c0 .458.373.83.831.83s.83-.381.83-.83a.831.831 0 0 0-1.66 0z"></path>
                          <path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0m-3.828-1.165c-.315 0-.602.124-.812.325-.801-.573-1.9-.945-3.121-.993l.534-2.501 1.738.372a.83.83 0 1 0 .83-.869.83.83 0 0 0-.744.468l-1.938-.41a.2.2 0 0 0-.153.028.2.2 0 0 0-.086.134l-.592 2.788c-1.24.038-2.358.41-3.17.992-.21-.2-.496-.324-.81-.324a1.163 1.163 0 0 0-.478 2.224q-.03.17-.029.353c0 1.795 2.091 3.256 4.669 3.256s4.668-1.451 4.668-3.256c0-.114-.01-.238-.029-.353.401-.181.688-.592.688-1.069 0-.65-.525-1.165-1.165-1.165"></path>
                        </svg></span>
                      </span>
                      <span>Reddit</span>
                    </div>
                  </button>

                  {/* X */}
                  <button
                    type="button"
                    onClick={() => openExternal(xShareUrl)}
                    className={rowClass}
                  >
                    <div className="flex items-center gap-3">
                      <span className={iconBubble}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" className="bi bi-twitter-x" viewBox="0 0 16 16">
  <path d="M12.6.75h2.454l-5.36 6.142L16 15.25h-4.937l-3.867-5.07-4.425 5.07H.316l5.733-6.57L0 .75h5.063l3.495 4.633L12.601.75Zm-.86 13.028h1.36L4.323 2.145H2.865z"></path>
</svg>
                      </span>
                      <span>X</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Back */}
              {!reels && <button
                type="button"
                onClick={() => initialMode === "options" ? setMode("options") : onClose()}
                className="w-full h-10 rounded-full border border-white/20 text-xs font-semibold text-white/80 hover:bg-white/5 transition"
              >
                Back
              </button>}

              {/* (optional) show URL for debugging */}
              
            </div>
          )}

          {/* ===================== REPORT STEP 1 ===================== */}
          {mode === "report-step1" && (
            <div className="px-5 pb-5 space-y-4">
              <p className="text-xs text-white/70">
                Why are you reporting this upload?
              </p>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {REPORT_REASONS.map((reason) => {
                  const active = selectedReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedReason(reason)}
                      className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
                        active
                          ? "bg-white/10 border border-yellow-400/80"
                          : "bg-white/[0.02] border border-white/10 hover:bg-white/5"
                      }`}
                    >
                      <span className="text-sm">{reason}</span>
                      <span
                        className={`h-3 w-3 rounded-full border ${
                          active
                            ? "bg-yellow-300 border-yellow-300"
                            : "border-white/40"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => initialMode === "options" ? setMode("options") : onClose()}
                  className="flex-1 h-10 rounded-full border border-white/20 text-xs font-semibold text-white/80 hover:bg-white/5 transition"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={!selectedReason}
                  onClick={() => selectedReason && setMode("report-step2")}
                  className="flex-1 h-10 rounded-full bg-pink-500 text-black text-xs font-semibold hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  Next
                </button>
              </div>
            </div>
          )}

          {/* ===================== REPORT STEP 2 ===================== */}
          {mode === "report-step2" && (
            <div className="px-5 pb-5 space-y-4">
              <p className="text-xs text-white/70">
                Is there anything else you&apos;d like to add?
              </p>

              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={5}
                placeholder="Please add your comment here (optional)"
                className="w-full text-sm bg-black/70 border border-white/15 rounded-xl px-3 py-2 resize-none placeholder:text-white/30 focus:outline-none focus:ring-1 focus:ring-yellow-300"
              />

              {submitError && <p className="text-[11px] text-red-400">{submitError}</p>}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMode("report-step1")}
                  className="flex-1 h-10 rounded-full border border-white/20 text-xs font-semibold text-white/80 hover:bg-white/5 transition"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSubmitReport}
                  disabled={submitting || !selectedReason}
                  className="flex-1 h-10 rounded-full bg-pink-500 text-black text-xs font-semibold hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {submitting ? "Submitting..." : "Submit"}
                </button>
              </div>
            </div>
          )}

          {/* ===================== REPORT DONE ===================== */}
          {mode === "report-done" && (
            <div className="px-5 pb-5 space-y-4">
              <p className="text-sm text-white">
                Thank you for letting us know. Our team will review this content as soon as
                possible.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-full bg-pink-500 text-black text-xs font-semibold hover:brightness-95 transition"
              >
                Close
              </button>
            </div>
          )}
          </div>
  </>;

  if (reels) return (
    <DialogPrimitive.Root open={open} onOpenChange={value => { if (!value) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[240] bg-black/65 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none"/>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={() => { openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
          onCloseAutoFocus={event => { if(openerRef.current?.isConnected){event.preventDefault();openerRef.current.focus();} }}
          className="fixed inset-x-0 bottom-0 z-[241] flex max-h-[min(82dvh,640px)] w-full flex-col overflow-hidden rounded-t-[22px] bg-[#262626] pb-[env(safe-area-inset-bottom,0px)] text-sm text-white outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-4 motion-reduce:animate-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[400px] sm:max-w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:pb-0 sm:data-[state=open]:slide-in-from-bottom-0">
          {content}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
  return (
    <Portal>
      <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/80 px-3 backdrop-blur-sm" onClick={event=>{if(event.target===event.currentTarget) onClose();}}>
        <div className={baseCardClass}>{content}</div>
      </div>
    </Portal>
  );
}
