"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Loader2, Play, Repeat2 } from "lucide-react";
import { FullscreenImageOverlay } from "@/app/components/feed/FullscreenImageOverlay";
import FullscreenVideoOverlay from "@/app/components/feed/FullscreenVideoOverlay";
import VirtualizedSquareGrid from "@/app/components/media/VirtualizedSquareGrid";
import GridVideoPreview from "@/app/components/media/GridVideoPreview";
import { useInView } from "@/app/components/media/useInView";
import type { SortKey } from "@/app/components/explore/SortDropdown";
import type { PublicProfile } from "@/lib/seo/public";
import type { ProfileTab } from "@/lib/profileTopics";
import { setRepost } from "@/lib/actions/reposts";
import { profileBatch, type ProfilePost } from "./profileMedia";

type Props = {
  profile: PublicProfile;
  tab: ProfileTab;
  sortBy: SortKey;
  own: boolean;
};
function VideoCover({
  src,
  poster,
  id,
}: {
  src: string;
  poster?: string;
  id: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!poster || failed)
    return <GridVideoPreview src={src} cacheKey={"profile-" + id} hoverPlay />;
  return (
    <div
      className="h-full w-full"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setPlaying(true);
      }}
      onPointerLeave={() => setPlaying(false)}
    >
      <img
        className="h-full w-full object-cover"
        alt=""
        src={poster}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
      {playing && (
        <video
          muted
          autoPlay
          playsInline
          loop
          poster={poster}
          className="absolute inset-0 h-full w-full object-cover"
          src={src}
        />
      )}
    </div>
  );
}

function Tile({ post, open }: { post: ProfilePost; open: () => void }) {
  const classes =
    "group relative block h-full w-full overflow-hidden bg-[#191c20] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-white";
  const corner =
    "pointer-events-none absolute right-2 top-2 text-white drop-shadow-md sm:right-3 sm:top-3";
  const photo = (
    <img
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
      src={post.src}
      alt={post.type === "image" ? post.alt : ""}
    />
  );
  if (post.type === "carousel")
    return (
      <a
        href={"/carousel/" + post.id}
        className={classes}
        aria-label={"Open carousel, " + post.count + " items"}
      >
        {post.cover === "image" ? (
          photo
        ) : (
          <VideoCover id={post.id} src={post.src} />
        )}
        <Copy aria-hidden size={19} className={corner} fill="white" />
      </a>
    );
  return (
    <button
      type="button"
      aria-label={post.type === "video" ? "Play video" : "View photo"}
      onClick={open}
      className={classes}
    >
      {post.type === "image" ? (
        photo
      ) : (
        <>
          <VideoCover id={post.id} src={post.src} poster={post.poster} />
          <span
            className={
              corner +
              " grid size-4 place-items-center rounded-[5px] bg-white sm:size-[19px]"
            }
          >
            <Play size={11} strokeWidth={0} fill="#24272b" />
          </span>
        </>
      )}
      <span className="pointer-events-none absolute inset-0 transition-colors group-hover:bg-black/10" />
    </button>
  );
}

// The parent keys this component by profile, tab and sort. Each instance owns its own cursor.
export default function UserGrid({ profile, tab, sortBy, own }: Props) {
  const [posts, setPosts] = useState<(ProfilePost & { original?: string })[]>(
    [],
  );
  const [removing, setRemoving] = useState("");
  const [notice, setNotice] = useState("");
  async function undo(id: string) {
    if (removing || !own || !confirm("Remove this repost from your profile?"))
      return;
    setRemoving(id);
    setNotice("");
    try {
      await setRepost(Number(id), profile.id, false);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      offset.current = Math.max(0, offset.current - 1);
    } catch {
      setNotice("Couldn’t remove repost. Try again.");
    } finally {
      setRemoving("");
    }
  }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(true);
  const [selected, setSelected] = useState<ProfilePost | null>(null);
  const [muted, setMuted] = useState(true);
  const offset = useRef(0),
    busy = useRef(false);
  const { ref, inView } = useInView<HTMLDivElement>();
  const videos = useMemo(
    () => posts.filter((p) => p.type === "video"),
    [posts],
  );
  const photos = useMemo(
    () => posts.filter((p) => p.type === "image"),
    [posts],
  );
  const load = useCallback(async () => {
    if (busy.current || !more) return;
    busy.current = true;
    setLoading(true);
    setError(false);
    try {
      const next = await profileBatch(profile, tab, sortBy, offset.current);
      offset.current = next.offset;
      setMore(next.more);
      setPosts((prev) =>
        Array.from(
          new Map([...prev, ...next.items].map((p) => [p.id, p])).values(),
        ),
      );
    } catch {
      setError(true);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [profile, tab, sortBy, more]);
  useEffect(() => {
    if (!selected && !error && !loading && (inView || posts.length === 0))
      void load();
  }, [inView, error, selected, loading, load, posts.length]);
  return (
    <>
      {notice && (
        <p role="alert" className="p-2 text-center text-sm">
          {notice}
        </p>
      )}
      {posts.length ? (
        <VirtualizedSquareGrid
          items={posts}
          cols={3}
          gapPx={1}
          aspectRatio={3 / 4}
          getKey={(p) => p.id}
          gridClassName="w-full"
          renderItem={(post) =>
            tab !== "repost" ? (
              <Tile post={post} open={() => setSelected(post)} />
            ) : (
              <div className="relative h-full min-w-0">
                <Tile post={post} open={() => setSelected(post)} />
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1 pt-5 text-[11px] sm:px-3 sm:pb-2 sm:text-sm">
                  {post.original && (
                    <a
                      className="truncate font-semibold hover:underline"
                      href={"/" + encodeURIComponent(post.original)}
                    >
                      @{post.original}
                    </a>
                  )}
                  {own && (
                    <button
                      type="button"
                      aria-label="Undo repost"
                      disabled={!!removing}
                      onClick={() => undo(post.id)}
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-black/50 text-emerald-300"
                    >
                      <Repeat2 size={18} />
                    </button>
                  )}
                </div>
              </div>
            )
          }
        />
      ) : error ? null : more ? (
        <div className="grid grid-cols-3 gap-px">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="aspect-[3/4] animate-pulse bg-white/5" />
          ))}
        </div>
      ) : (
        <p className="py-20 text-center text-sm text-white/60">
          No {tab === "all" ? "posts" : tab === "image" ? "photos" : tab + "s"}{" "}
          yet.
        </p>
      )}
      <div ref={ref} className="grid min-h-14 place-items-center">
        {error ? (
          <button
            type="button"
            onClick={() => void load()}
            className="p-3 text-sm text-blue-300"
          >
            Couldn’t load posts. Retry
          </button>
        ) : loading && posts.length > 0 ? (
          <Loader2
            aria-label="Loading posts"
            className="animate-spin text-white/60"
          />
        ) : null}
      </div>
      {selected?.type === "image" && (
        <FullscreenImageOverlay
          open
          items={photos}
          initialIndex={photos.findIndex((p) => p.id === selected.id)}
          onClose={() => setSelected(null)}
        />
      )}
      {selected?.type === "video" && (
        <FullscreenVideoOverlay
          open
          videos={videos}
          initialVideoId={selected.id}
          initialIndex={videos.findIndex((p) => p.id === selected.id)}
          isLoadingMore={loading}
          onEndReached={more && !error ? load : undefined}
          onClose={() => setSelected(null)}
          isMuted={muted}
          toggleMute={() => setMuted((v) => !v)}
        />
      )}
    </>
  );
}
