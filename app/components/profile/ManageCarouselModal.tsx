"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, GripVertical, ImageIcon, Trash2, Video, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { type CarouselItem } from "@/lib/carousels";
import { moveCarouselItem } from "@/lib/manageCarousel";
import { deleteManagedMedia, type ManagedMedia } from "@/lib/actions/manageUploads";

function Thumbnail({ item }: { item: CarouselItem }) {
  const [frame, setFrame] = useState("");
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (item.type !== "video") return;
    const video = document.createElement("video");
    let stopped = false;
    const dispose = () => {
      video.onloadeddata = video.onloadedmetadata = video.onseeked = video.onerror = null;
      video.removeAttribute("src");
      video.load();
    };
    const finish = (src?: string) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timeout);
      if (src) setFrame(src); else setFailed(true);
      dispose();
    };
    const capture = () => {
      if (!video.videoWidth || !video.videoHeight) return;
      try {
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 240 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
        canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
        const context = canvas.getContext("2d");
        if (!context) return finish();
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL("image/jpeg", 0.8));
      } catch { finish(); }
    };
    const timeout = setTimeout(() => finish(), 10000);
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) setDuration(video.duration);
    };
    video.onloadeddata = () => {
      if (video.seeking) return;
      try {
        if (Number.isFinite(video.duration) && video.duration > 0.2 && video.currentTime === 0) {
          video.currentTime = Math.min(0.3, video.duration / 3);
        } else capture();
      } catch { capture(); }
    };
    video.onseeked = capture;
    video.onerror = () => finish();
    video.src = item.src;
    video.load();
    return () => { stopped = true; clearTimeout(timeout); dispose(); };
  }, [item.src, item.type]);
  const src = item.type === "image" ? item.src : frame;
  const seconds = Math.floor(duration);
  return <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-t-lg bg-neutral-800">
    {src && !failed ? <img src={src} alt="" draggable={false} loading="lazy" onError={() => setFailed(true)} className="h-full w-full select-none object-cover pointer-events-none" /> :
      item.type === "video" ? <Video aria-label={failed ? "Video thumbnail unavailable" : "Loading thumbnail"} className="text-white/45" /> : <ImageIcon className="text-white/45" />}
    {item.type === "video" && <span className="absolute bottom-1 right-1 flex items-center gap-1 rounded bg-black/80 px-1.5 py-1 text-[10px]"><Video size={12} />{duration > 0 && <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>}</span>}
  </div>;
}

export default function ManageCarouselModal({ media, onClose, onUpdated, onDeleted }: {
  media: ManagedMedia;
  onClose: () => void;
  onUpdated: (media: ManagedMedia) => void;
  onDeleted: (id: number) => void;
}) {
  const [items, setItems] = useState<CarouselItem[]>([]);
  const [original, setOriginal] = useState<string[]>([]);
  const [description, setDescription] = useState(media.description ?? "");
  const [tags, setTags] = useState(media.tags.join(", "));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [dragTarget, setDragTarget] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<{ src: string; pointer: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch("/api/carousels/manage?id=" + media.id, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.items)) throw new Error(data.error || "Could not load carousel.");
        if (controller.signal.aborted) return;
        setItems(data.items);
        setOriginal(data.items.map((item: CarouselItem) => item.src));
        setDescription(data.description ?? "");
        setTags((data.tags ?? []).join(", "));
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not load carousel.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [media.id]);

  const move = (src: string, target: string) => {
    setItems(current => moveCarouselItem(current, current.findIndex(item => item.src === src), current.findIndex(item => item.src === target)));
  };
  const targetAt = (event: PointerEvent<HTMLButtonElement>) => {
    const tile = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-manage-carousel-item]");
    return tile && grid.current?.contains(tile) ? tile.dataset.manageCarouselItem ?? null : null;
  };
  const finishDrag = () => { drag.current = null; setDragTarget(null); };
  const removedCount = original.length - items.length;
  const save = async () => {
    if (saving || loading || items.length < 2 || drag.current) return;
    if (removedCount && !window.confirm("Remove " + removedCount + " selected item(s) from this carousel? This cannot be undone after saving.")) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/carousels/manage", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: media.id, original, order: items.map(item => item.src), description: description || null,
          tags: tags.split(",").map(tag => tag.trim()).filter(Boolean) }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not save changes.");
      onUpdated({ ...media, url: data.storagePath, storagePath: data.storagePath, description: data.description, tags: data.tags ?? [] });
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save changes."); }
    finally { setSaving(false); }
  };
  const deletePost = async () => {
    if (saving || !window.confirm("Delete the entire carousel post and its related information?")) return;
    setSaving(true);
    setError("");
    try {
      const result = await deleteManagedMedia({ id: media.id, storagePath: media.storagePath, isAd: false });
      if (!result.ok) throw new Error(result.error || "Could not delete carousel.");
      onDeleted(media.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not delete carousel."); }
    finally { setSaving(false); }
  };
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent showCloseButton={false} aria-describedby={undefined}
      className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] min-w-0 max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-2xl border-white/15 bg-neutral-950 p-0 text-white sm:max-w-xl">
      <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
        <DialogTitle className="text-base font-semibold">Edit carousel</DialogTitle>
        <button type="button" aria-label="Close" disabled={saving} onClick={onClose} className="rounded-full p-2 hover:bg-white/10 disabled:opacity-40"><X size={18}/></button>
      </header>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-4">
        <div className="flex items-center justify-between gap-2 text-sm"><h3 className="font-medium">Carousel items</h3><span className="text-white/60">{items.length} items</span></div>
        <p className="mb-3 mt-1 text-xs text-white/60">Drag the handles or use the arrows to reorder. The first item is the cover. Keep at least two items.</p>
        {loading && <p role="status" className="py-8 text-center text-sm text-white/60">Loading thumbnails…</p>}
        <div ref={grid} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {items.map((item, index) => <div key={item.src} data-manage-carousel-item={item.src}
            className={"relative min-w-0 overflow-hidden rounded-lg border bg-white/5 " + (dragTarget === item.src ? "border-pink-400 ring-1 ring-pink-400" : "border-white/15")}>
            <Thumbnail item={item} />
            <span className="pointer-events-none absolute left-1 top-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px]">{index + 1}{index === 0 ? " · Cover" : ""}</span>
            <button type="button" disabled={saving || items.length <= 2} aria-label={"Remove item " + (index + 1)}
              onClick={() => setItems(current => current.length > 2 ? current.filter(entry => entry.src !== item.src) : current)}
              className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-black/80 text-red-300 disabled:opacity-30"><Trash2 size={15}/></button>
            <div className="flex items-center justify-between gap-0.5 p-1">
              <button type="button" disabled={saving || index === 0} aria-label={"Move item " + (index + 1) + " earlier"}
                onClick={() => move(item.src, items[index - 1].src)} className="rounded p-2 hover:bg-white/10 disabled:opacity-25"><ArrowLeft size={15}/></button>
              <button type="button" disabled={saving} aria-label={"Drag item " + (index + 1)} title="Drag to reorder"
                onPointerDown={e => { if (!e.isPrimary || e.button !== 0 || drag.current) return; drag.current = { src: item.src, pointer: e.pointerId }; setDragTarget(item.src); e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerMove={e => { if (drag.current?.pointer === e.pointerId) setDragTarget(targetAt(e)); }}
                onPointerUp={e => { const active = drag.current; if (active?.pointer !== e.pointerId) return; const target = targetAt(e); if (target) move(active.src, target); finishDrag(); }}
                onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}
                className="touch-none cursor-grab rounded p-2 active:cursor-grabbing disabled:opacity-25"><GripVertical size={16}/></button>
              <button type="button" disabled={saving || index === items.length - 1} aria-label={"Move item " + (index + 1) + " later"}
                onClick={() => move(item.src, items[index + 1].src)} className="rounded p-2 hover:bg-white/10 disabled:opacity-25"><ArrowRight size={15}/></button>
            </div>
          </div>)}
        </div>
        {removedCount > 0 && <p className="mt-3 text-xs text-red-300">{removedCount} item(s) will be removed when you save. Cancel to discard changes.</p>}
        <label className="mt-4 block text-xs text-white/70">Description<textarea disabled={saving || loading} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} rows={3} className="mt-1 block w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-sm text-white" /></label>
        <label className="mt-3 block text-xs text-white/70">Tags (comma separated)<input disabled={saving || loading} value={tags} onChange={e => setTags(e.target.value)} className="mt-1 block w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-sm text-white"/></label>
        {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 p-3">
        <button type="button" disabled={saving || loading} onClick={deletePost} className="rounded-full border border-red-500/40 px-3 py-2 text-xs text-red-300 disabled:opacity-40">Delete entire post</button>
        <div className="flex gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="rounded-full px-3 py-2 text-xs text-white/70 disabled:opacity-40">Cancel</button>
          <button type="button" disabled={saving || loading || items.length < 2 || dragTarget !== null} onClick={save} className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-black disabled:opacity-40">{saving ? "Saving…" : "Save changes"}</button>
        </div>
      </footer>
    </DialogContent>
  </Dialog>;
}
