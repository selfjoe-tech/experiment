"use client";
import { useState, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useStories } from "@/app/components/stories/StoryProvider";
import GridVideoPreview from "@/app/components/media/GridVideoPreview";
import type { ProfileTopic } from "@/lib/profileTopics";

type Story = {
  id: string;
  owner_id: string;
  kind: "text" | "video" | "image";
  body: string | null;
  background: string;
  src: string | null;
  expires_at: string;
  seen: boolean;
};
type Props = {
  username: string;
  owner: string;
  topics: ProfileTopic[];
  active: string;
  select: (tag: string) => void;
};

export default function ProfileHighlights({
  username,
  owner,
  topics,
  active,
  select,
}: Props) {
  const { rings } = useStories();
  const latest = rings.find((r) => r.owner_id === owner)?.latest;
  const [stories, setStories] = useState<Story[]>([]);
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    if (!latest) {
      setStories([]);
      return;
    }
    const controller = new AbortController();
    fetch(
      "/api/stories?mode=profile&username=" + encodeURIComponent(username),
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!controller.signal.aborted)
          setStories(
            (d?.stories || []).filter(
              (s: Story) =>
                s.owner_id === owner && Date.parse(s.expires_at) > Date.now(),
            ),
          );
      })
      .catch(() => {});
    return () => controller.abort();
  }, [latest, owner, username]);
  useEffect(() => {
    if (!stories.length) return;
    const delay =
      Math.min(...stories.map((s) => Date.parse(s.expires_at))) - Date.now();
    const timer = setTimeout(
      () =>
        setStories((prev) =>
          prev.filter((s) => Date.parse(s.expires_at) > Date.now()),
        ),
      Math.max(0, delay) + 50,
    );
    return () => clearTimeout(timer);
  }, [stories]);
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    function measure() {
      if (!el) return;
      setEdges({
        left: el.scrollLeft > 1,
        right: el.scrollWidth - el.clientWidth - el.scrollLeft > 1,
      });
    }
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [stories.length, topics.length]);
  if (!stories.length && !topics.length) return null;
  const tile =
    "flex w-[68px] shrink-0 snap-start flex-col items-center gap-2 text-xs font-semibold sm:w-[84px]";
  const ring =
    "block aspect-square w-full overflow-hidden rounded-full border-[3px] p-[3px] transition-colors hover:border-white/60 ";
  const picture = "h-full w-full rounded-full object-cover";
  return (
    <div className="relative mt-7 sm:mt-12 sm:ml-4">
      <div
        ref={rail}
        className="flex snap-x gap-3.5 sm:gap-[12.5px] overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
        aria-label="Stories and topics"
      >
        {stories.map((s, i) => {
          const label = s.body?.trim() || "Story " + (i + 1);
          return (
            <a
              href={
                "/stories/" +
                encodeURIComponent(username) +
                "?story=" +
                encodeURIComponent(s.id)
              }
              key={s.id}
              className={tile}
              title={label}
            >
              <span
                className={
                  ring + (s.seen ? "border-[#292d32]" : "border-[#5968fa]")
                }
              >
                {s.kind === "video" && s.src ? (
                  <span className="block h-full overflow-hidden rounded-full">
                    <GridVideoPreview
                      src={s.src}
                      cacheKey={"profile-story-" + s.id}
                      hoverPlay={false}
                    />
                  </span>
                ) : s.src ? (
                  <img src={s.src} className={picture} alt="" />
                ) : (
                  <span
                    className="grid h-full place-items-center overflow-hidden rounded-full p-2 text-[10px]"
                    style={{ backgroundColor: s.background }}
                  >
                    <span className="line-clamp-2 break-all">{label}</span>
                  </span>
                )}
              </span>
              <span className="w-full truncate text-center">{label}</span>
            </a>
          );
        })}
        {topics.map(({ tag, cover }) => (
          <button
            type="button"
            className={tile}
            key={tag}
            title={tag}
            aria-pressed={active === tag}
            onClick={() => select(active === tag ? "" : tag)}
          >
            <span
              className={
                ring +
                (active === tag ? "border-[#5865fa]" : "border-[#292d32]")
              }
            >
              <img loading="lazy" alt="" src={cover} className={picture} />
            </span>
            <span className="w-full truncate text-center">
              {tag.replace(/^#/, "")}
            </span>
          </button>
        ))}
      </div>
      {(["left", "right"] as const).map(
        (side) =>
          edges[side] && (
            <button
              type="button"
              key={side}
              aria-label={
                side === "left" ? "Previous highlights" : "Next highlights"
              }
              onClick={() =>
                rail.current?.scrollBy({
                  left:
                    (side === "left" ? -1 : 1) *
                    rail.current.clientWidth *
                    0.75,
                  behavior: "smooth",
                })
              }
              className={
                "absolute top-[34px] grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-zinc-700 shadow sm:top-[42px] " +
                (side === "left" ? "left-1" : "right-1")
              }
            >
              {side === "left" ? (
                <ChevronLeft size={17} />
              ) : (
                <ChevronRight size={17} />
              )}
            </button>
          ),
      )}
    </div>
  );
}
