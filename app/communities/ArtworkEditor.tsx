"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Trash2, UsersRound, ZoomIn } from "lucide-react";
import { artUrl, artSize, type Artwork, type Community } from "@/lib/communities";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export type Edits = Partial<Record<Artwork, Blob | null>>;
type Crop = { kind: Artwork; image: HTMLImageElement };
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));
const label = (kind: Artwork) => (kind === "icon" ? "community picture" : "banner");

function Cropper({ crop, close, apply }: { crop: Crop; close: () => void; apply: (blob: Blob) => void }) {
  const { image, kind } = crop;
  const [w, h] = artSize[kind];
  const [zoom, scale] = useState(1);
  const [pos, move] = useState({ x: 0, y: 0 });
  const [error, fail] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const factor = Math.max(w / image.naturalWidth, h / image.naturalHeight) * zoom;
  const width = image.naturalWidth * factor,
    height = image.naturalHeight * factor;
  const dx = Math.max(0, (width - w) / 2),
    dy = Math.max(0, (height - h) / 2);
  const shift = (x: number, y: number) =>
    move({ x: clamp(pos.x + x, -dx, dx), y: clamp(pos.y + y, -dy, dy) });
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, -dx + clamp(pos.x, -dx, dx), -dy + clamp(pos.y, -dy, dy), width, height);
  }, [image, dx, dy, pos, w, h, width, height]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent className="groups-page rounded-2xl border-0 bg-[#181c1f] text-white">
        <DialogTitle>Crop {label(kind)}</DialogTitle>
        <DialogDescription className="quiet">
          Drag the picture or use the arrow keys to position it.
        </DialogDescription>
        <canvas
          ref={canvas}
          width={w}
          height={h}
          tabIndex={0}
          aria-label="Move image"
          className={
            "mx-auto touch-none cursor-move bg-black " +
            (kind === "icon" ? "w-full max-w-[280px] rounded-full" : "w-full rounded-lg")
          }
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            const ratio = w / event.currentTarget.clientWidth;
            shift((event.clientX - drag.current.x) * ratio, (event.clientY - drag.current.y) * ratio);
            drag.current = { x: event.clientX, y: event.clientY };
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onKeyDown={(e) => {
            if (!e.key.startsWith("Arrow")) return;
            e.preventDefault();
            shift(
              e.key === "ArrowRight" ? 10 : e.key === "ArrowLeft" ? -10 : 0,
              e.key === "ArrowDown" ? 10 : e.key === "ArrowUp" ? -10 : 0,
            );
          }}
        />
        <label className="flex items-center gap-3">
          <ZoomIn size={19} />
          <input
            aria-label="Zoom"
            className="flex-1 accent-blue-500"
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            onChange={(e) => {
              const next = Number(e.target.value);
              scale(next);
              move({
                x: clamp(
                  (pos.x * next) / zoom,
                  -Math.max(0, ((width * next) / zoom - w) / 2),
                  Math.max(0, ((width * next) / zoom - w) / 2),
                ),
                y: clamp(
                  (pos.y * next) / zoom,
                  -Math.max(0, ((height * next) / zoom - h) / 2),
                  Math.max(0, ((height * next) / zoom - h) / 2),
                ),
              });
            }}
          />
        </label>
        {error && <p role="alert">Choose a smaller picture.</p>}
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() =>
              canvas.current?.toBlob(
                (b) => (b && b.size <= 1800000 ? apply(b) : fail(true)),
                "image/webp",
                0.92,
              )
            }
          >
            Apply
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ArtworkEditor({
  room,
  edits,
  set,
}: {
  room?: Community;
  edits: Edits;
  set: (edits: Edits) => void;
}) {
  const [crop, open] = useState<Crop | null>(null);
  const [error, fail] = useState("");
  const [loading, wait] = useState(false);
  const [preview, show] = useState<Partial<Record<Artwork, string>>>({});
  useEffect(() => {
    const urls: Partial<Record<Artwork, string>> = {};
    if (edits.icon) urls.icon = URL.createObjectURL(edits.icon);
    if (edits.banner) urls.banner = URL.createObjectURL(edits.banner);
    show(urls);
    return () => Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
  }, [edits]);
  async function choose(kind: Artwork, file: File) {
    fail("");
    wait(true);
    const url = URL.createObjectURL(file);
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 16 * 1024 * 1024)
        throw Error();
      const image = new Image();
      image.src = url;
      await image.decode();
      open({ image, kind });
    } catch {
      fail("Choose a JPG, PNG or WebP up to 16 MB.");
    } finally {
      wait(false);
      URL.revokeObjectURL(url);
    }
  }
  const iconInput = useRef<HTMLInputElement>(null),
    bannerInput = useRef<HTMLInputElement>(null);
  const source = (kind: Artwork) =>
    kind in edits
      ? preview[kind]
      : room && artUrl(room.slug, kind, kind === "icon" ? room.icon_id : room.banner_id);
  return (
    <div className="appearance">
      {(["banner", "icon"] as const).map((kind) => {
        const url = source(kind);
        const input = kind === "icon" ? iconInput : bannerInput;
        return (
          <div key={kind} className={"edit-" + kind}>
            <input
              hidden
              type="file"
              ref={input}
              accept="image/jpeg,image/png,image/webp"
              aria-label={"Upload " + label(kind)}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void choose(kind, f);
              }}
            />
            <button
              type="button"
              className="edit-picture"
              style={url ? { backgroundImage: `url("${url}")` } : undefined}
              disabled={loading}
              onClick={() => input.current?.click()}
              aria-label={"Change " + label(kind)}
            >
              {kind === "icon" && !url && <UsersRound size={34} />}
              <span>
                {kind === "icon" ? (
                  <Camera size={16} />
                ) : (
                  <>
                    <ImagePlus size={16} />
                    {url ? "Edit" : "Add"} banner
                  </>
                )}
              </span>
            </button>
            {url && (
              <button
                type="button"
                className="remove-art"
                title={"Remove " + label(kind)}
                aria-label={"Remove " + label(kind)}
                onClick={() => set({ ...edits, [kind]: null })}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        );
      })}
      <button
        type="button"
        className="edit-label"
        onClick={() => iconInput.current?.click()}
        disabled={loading}
      >
        {loading ? "Loading…" : source("icon") ? "Change picture" : "Add community picture"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
      {crop && (
        <Cropper
          crop={crop}
          close={() => open(null)}
          apply={(b) => {
            set({ ...edits, [crop.kind]: b });
            open(null);
          }}
        />
      )}
    </div>
  );
}
