"use client";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Heart,
  Send,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Pencil,
} from "lucide-react";
import { relativePostTime } from "@/lib/postTime";
import type { Highlight } from "@/lib/highlights";
import { likeHighlight } from "@/lib/actions/highlights";
import HighlightCover from "./HighlightCover";

type Props = {
  groups: Highlight[];
  owner: { username: string; avatar_url: string | null };
  initial: string;
  admin: boolean;
  close: () => void;
  edit?: (id: string) => void;
  liked: (id: string, value: boolean) => void;
};
export default function HighlightViewer({
  groups,
  owner,
  initial,
  admin,
  close,
  edit,
  liked,
}: Props) {
  const [group, setGroup] = useState(() =>
    Math.max(
      0,
      groups.findIndex((g) => g.id === initial),
    ),
  );
  const [index, setIndex] = useState(0);
  const [paused, pause] = useState(false);
  const [muted, mute] = useState(true);
  const [holding, hold] = useState(false);
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const pressed = useRef(0);
  const active = groups[group],
    current = active.items[index];
  const stopped = paused || holding;
  function jump(g: number, i = 0) {
    if (!groups[g]) return;
    setGroup(g);
    setIndex(i);
    setProgress(0);
    pause(false);
    hold(false);
    setNotice("");
  }
  function previous() {
    if (index > 0) jump(group, index - 1);
    else if (group > 0) jump(group - 1, groups[group - 1].items.length - 1);
    else if (video.current) video.current.currentTime = 0;
    else setProgress(0);
  }
  function next() {
    if (index + 1 < active.items.length) jump(group, index + 1);
    else if (group + 1 < groups.length) jump(group + 1);
    else close();
  }
  useEffect(() => {
    if (stopped) {
      video.current?.pause();
      return;
    }
    if (current.kind === "video") {
      void video.current?.play().catch((e) => {
        if (e.name !== "AbortError") pause(true);
      });
      return;
    }
    const id = setInterval(
      () => setProgress((n) => Math.min(100, n + 1.25)),
      100,
    );
    return () => clearInterval(id);
  }, [current.id, stopped]);
  useEffect(() => {
    if (current.kind !== "video" && progress >= 100 && !stopped) next();
  }, [progress, stopped]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") previous();
      if (e.key === "ArrowRight") next();
      if (e.key === " ") {
        e.preventDefault();
        pause((p) => !p);
      }
    }
    function hidden() {
      if (document.hidden) pause(true);
    }
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [group, index]);
  async function like() {
    if (busy) return;
    setBusy(true);
    try {
      await likeHighlight(
        owner.username,
        active.id,
        current.id,
        !current.liked,
      );
      liked(current.id, !current.liked);
    } catch {
      setNotice("Couldn’t update like.");
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    const url =
      "https://www.goongram.com/" +
      encodeURIComponent(owner.username) +
      "?highlight=" +
      active.id;
    pause(true);
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice("Highlight link copied.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setNotice("Couldn’t share this highlight.");
    }
  }
  function preview(offset: number) {
    const g = groups[group + offset];
    if (!g) return null;
    return (
      <button
        key={g.id}
        aria-label={"View " + g.title}
        onClick={() => jump(group + offset)}
        className={
          "relative aspect-[9/16] w-[min(22dvh,138px)] shrink-0 overflow-hidden rounded-lg bg-black " +
          (Math.abs(offset) === 2 ? "hidden min-[1200px]:block" : "")
        }
      >
        <HighlightCover slide={g.items[0]} />
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 px-2 text-sm font-semibold">
          <span className="block size-14 overflow-hidden rounded-full ring-2 ring-white/70">
            <HighlightCover slide={g.items[0]} />
          </span>
          <span className="w-full truncate">{g.title}</span>
          <span className="text-xs">
            {relativePostTime(g.items[0].created_at)}
          </span>
        </span>
      </button>
    );
  }
  return (
    <div
      className="flex h-full w-full items-center justify-center overflow-hidden bg-[#191919]"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <img
        src="/icons/goon.png"
        alt="Goongram"
        className="absolute left-5 top-3 hidden w-32 lg:block"
      />
      <button
        aria-label="Close highlights"
        onClick={close}
        className="absolute right-5 top-4 z-10 hidden sm:block"
      >
        <X size={30} />
      </button>
      <div className="relative h-full w-full sm:h-[96dvh] sm:w-[min(54dvh,420px)]">
        <div className="absolute right-full top-1/2 mr-3 hidden -translate-y-1/2 items-center gap-8 lg:flex">
          {preview(-2)}
          {preview(-1)}
          <button
            aria-label="Previous slide"
            onClick={previous}
            className="rounded-full bg-white/15"
          >
            <ChevronLeft />
          </button>
        </div>
        <div className="absolute left-full top-1/2 ml-3 hidden -translate-y-1/2 items-center gap-8 lg:flex">
          <button
            aria-label="Next slide"
            onClick={next}
            className="rounded-full bg-white/15"
          >
            <ChevronRight />
          </button>
          {preview(1)}
          {preview(2)}
        </div>
        <section
          className="relative h-full overflow-hidden sm:rounded-lg"
          style={{ background: current.background }}
        >
          {current.kind === "video" && current.src ? (
            <video
              key={current.id}
              src={current.src}
              playsInline
              muted={muted}
              ref={video}
              className="h-full w-full object-contain"
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration) setProgress((v.currentTime / v.duration) * 100);
              }}
              onEnded={next}
              onError={() => setNotice("Video unavailable.")}
            />
          ) : current.src ? (
            <img
              key={current.id}
              className="h-full w-full object-contain"
              src={current.src}
              alt={active.title}
              onError={() => setNotice("Image unavailable.")}
            />
          ) : (
            <div className="grid h-full place-items-center overflow-hidden whitespace-pre-wrap break-words p-6 text-center text-xl font-bold">
              {current.body}
            </div>
          )}
          <button
            aria-label="Tap left or right to navigate, hold to pause"
            className="absolute inset-x-0 inset-y-20 touch-none select-none"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              pressed.current = performance.now();
              hold(true);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerCancel={() => hold(false)}
            onPointerUp={(e) => {
              hold(false);
              if (e.button !== 0 || performance.now() - pressed.current > 250)
                return;
              const r = e.currentTarget.getBoundingClientRect();
              if (e.clientX - r.left < r.width / 2) previous();
              else next();
            }}
            onClick={(e) => {
              if (e.detail === 0) next();
            }}
          />
          <header className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent px-3 pb-8 pt-[calc(12px+env(safe-area-inset-top))]">
            <div className="mb-3 flex gap-1">
              {active.items.map((s, i) => (
                <div key={s.id} className="h-0.5 flex-1 bg-white/35">
                  <div
                    className="h-full bg-white"
                    style={{
                      width:
                        (i < index ? 100 : i === index ? progress : 0) + "%",
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <img
                src={owner.avatar_url || "/avatar-placeholder.png"}
                alt={owner.username}
                className="size-8 rounded-full object-cover"
              />
              <b className="truncate text-sm">{active.title}</b>
              <span className="text-xs text-white/75">
                {relativePostTime(current.created_at)}
              </span>
              <span className="flex-1" />
              {current.kind === "video" && (
                <button
                  onClick={() => mute(!muted)}
                  aria-label={muted ? "Unmute" : "Mute"}
                >
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
              )}
              <button
                aria-label={paused ? "Play" : "Pause"}
                onClick={() => pause(!paused)}
              >
                {paused ? <Play size={19} /> : <Pause size={19} />}
              </button>
              {edit && (
                <button
                  aria-label="Edit highlight"
                  onClick={() => edit(active.id)}
                >
                  <Pencil size={18} />
                </button>
              )}
              <button
                aria-label="Close highlights"
                className="sm:hidden"
                onClick={close}
              >
                <X size={24} />
              </button>
            </div>
          </header>
          <footer className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-8">
            {current.kind !== "text" && current.body && (
              <p className="mb-4 text-center text-sm">{current.body}</p>
            )}
            <div className="flex items-center justify-end gap-4">
              {notice && (
                <span role="status" className="mr-auto text-sm">
                  {notice}
                </span>
              )}
              {!admin && (
                <button
                  aria-label={
                    current.liked ? "Unlike highlight" : "Like highlight"
                  }
                  disabled={busy}
                  onClick={like}
                >
                  <Heart
                    className={current.liked ? "fill-red-500 text-red-500" : ""}
                  />
                </button>
              )}
              <button aria-label="Share highlight" onClick={share}>
                <Send />
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}
