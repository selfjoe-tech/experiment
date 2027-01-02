"use client";
import { useEffect, useState } from "react";
import { ArrowUp, ArrowDown, Flag, Pin, Trash2, ChevronDown, ListFilter } from "lucide-react";
import { active, staff, canPost } from "@/lib/communities";
import { createClient } from "@/lib/supabase/client";
import { homeViewerState } from "@/lib/homeViewerState";
import { parseCarouselItems } from "@/lib/carousels";
import type { HomePost } from "@/lib/actions/homeFeed";
import PostCard from "@/app/components/feed/PostCard";
import type { RoomProps } from "./Room";
import { act, useAction } from "./shared";

type Entry = { post: HomePost; score: number; vote: number; pinned: boolean; flair: string | null };

async function fetchPosts(slug: string, viewer: string | null, top: boolean, flair: string, start: number) {
  const db = createClient();
  const request = db
    .from("media")
    .select(
      `id,media_type,storage_path,thumbnail_path,carousel_items,title,description,created_at,
 width,height,duration_seconds,like_count,view_count,tags,community_score,community_pinned,community_flair,
 owner:profiles!media_owner_id_fkey(id,username,avatar_url,verified)`,
    )
    .eq("community_slug", slug)
    .order("community_pinned", { ascending: false });
  if (flair) request.eq("community_flair", flair);
  if (top) request.order("community_score", { ascending: false });
  const { data, error } = await request.order("id", { ascending: false }).range(start, start + 8);
  if (error) throw error;
  const ids = data.map((row) => row.id);
  const owners = data.map((row) => (Array.isArray(row.owner) ? row.owner[0] : row.owner));
  const [flags, votes] = await Promise.all([
    homeViewerState(
      db,
      viewer,
      ids,
      owners.map((o) => o?.id),
    ),
    viewer && ids.length
      ? db.from("community_votes").select("post_id,value").eq("voter", viewer).in("post_id", ids)
      : { data: [] },
  ]);
  const url = (path: string) =>
    /^https:\/\//i.test(path) ? path : db.storage.from("media").getPublicUrl(path).data.publicUrl;
  return {
    more: data.length > 8,
    entries: data.slice(0, 8).map((row, i): Entry => {
      const owner = owners[i];
      return {
        score: row.community_score,
        pinned: row.community_pinned,
        flair: row.community_flair,
        vote: votes.data?.find((v) => v.post_id === row.id)?.value ?? 0,
        post: {
          id: row.id,
          type: row.media_type,
          src: url(row.storage_path),
          poster: row.thumbnail_path ? url(row.thumbnail_path) : null,
          carouselItems: row.media_type === "carousel" ? parseCarouselItems(row.carousel_items) : undefined,
          title: row.title ?? "",
          description: row.description ?? "",
          username: owner?.username ?? "unknown",
          avatar: owner?.avatar_url || "/avatar-placeholder.png",
          verified: !!owner?.verified,
          ownerId: owner?.id ?? null,
          createdAt: row.created_at,
          likes: Number(row.like_count ?? 0),
          views: Number(row.view_count ?? 0),
          hashtags: row.tags ?? [],
          width: row.width,
          height: row.height,
          durationSeconds: row.duration_seconds,
          ...flags(row.id, owner?.id),
        },
      };
    }),
  };
}
export default function Posts(props: RoomProps & { flair: string; filter: (value: string) => void }) {
  const [top, sort] = useState(false);
  const { flair, filter } = props;
  const [version, refresh] = useState(0);
  return (
    <>
      <div className="feed-sort">
        <label>
          <select
            aria-label="Sort posts"
            value={top ? "top" : "new"}
            onChange={(e) => sort(e.target.value === "top")}
          >
            <option value="new">New</option>
            <option value="top">Top</option>
          </select>
          <ChevronDown size={16} />
        </label>
        {!!props.room.flairs.length && (
          <label>
            <ListFilter size={16} />
            <select aria-label="Filter by flair" value={flair} onChange={(e) => filter(e.target.value)}>
              <option value="">All flair</option>
              {props.room.flairs.map((label) => (
                <option key={label}>{label}</option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
        )}
      </div>
      <Timeline
        key={JSON.stringify([top, flair, version, props.role])}
        {...props}
        top={top}
        flair={flair}
        refresh={() => refresh((n) => n + 1)}
        filter={filter}
      />
    </>
  );
}
function Timeline({
  room,
  viewerId,
  role,
  top,
  flair,
  refresh,
  filter,
}: RoomProps & { top: boolean; flair: string; refresh: () => void; filter: (s: string) => void }) {
  const [page, next] = useState(0);
  const [entries, set] = useState<Entry[]>([]);
  const [more, show] = useState(false);
  const [status, state] = useState("loading");
  useEffect(() => {
    let live = true;
    fetchPosts(room.slug, viewerId, top, flair, page * 8)
      .then((result) => {
        if (!live) return;
        set((prev) => [
          ...prev,
          ...result.entries.filter((item) => !prev.some((p) => p.post.id === item.post.id)),
        ]);
        show(result.more);
        state("ready");
      })
      .catch(() => {
        if (live) state("error");
      });
    return () => {
      live = false;
    };
  }, [room.slug, viewerId, top, flair, page]);
  return (
    <>
      {entries.map((entry) => (
        <PostCard
          key={entry.post.id}
          post={entry.post}
          viewerId={viewerId}
          forum={{
            labels: (
              <div className="post-labels">
                {entry.pinned && (
                  <span className="pinned">
                    <Pin size={13} />
                    Pinned
                  </span>
                )}
                {entry.flair && (
                  <button className="flair" onClick={() => filter(entry.flair!)}>
                    {entry.flair}
                  </button>
                )}
                <Controls entry={entry} slug={room.slug} role={role} refresh={refresh} />
              </div>
            ),
            votes: <Votes entry={entry} slug={room.slug} role={role} />,
          }}
        />
      ))}
      {status === "error" ? (
        <button className="btn" onClick={refresh}>
          Couldn’t load posts. Retry
        </button>
      ) : status === "loading" ? (
        <p role="status">Loading posts…</p>
      ) : !entries.length ? (
        <div className="empty">
          <h2 className="font-semibold">{flair ? "No posts with this flair" : "No posts yet"}</h2>
          {canPost(role, room) && (
            <a className="btn primary mt-3" href={"/upload?community=" + room.slug}>
              Create post
            </a>
          )}
        </div>
      ) : (
        more && (
          <button
            className="btn"
            onClick={() => {
              state("loading");
              next(page + 1);
            }}
          >
            Load more
          </button>
        )
      )}
    </>
  );
}
function Controls({
  entry,
  slug,
  role,
  refresh,
}: {
  entry: Entry;
  slug: string;
  role: RoomProps["role"];
  refresh: () => void;
}) {
  const { run, busy, feedback, confirmAction } = useAction();

  const [reported, report] = useState(false);
  const id = entry.post.id;
  return (
    <div className="tools ml-auto">
      {staff(role) ? (
        <>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await act(slug, entry.pinned ? "unpin" : "pin", { id });
                refresh();
              })
            }
          >
            {entry.pinned ? "Unpin" : "Pin"}
          </button>
          <button
            disabled={busy}
            aria-label="Remove from community"
            onClick={async () => {
              if (
                await confirmAction(
                  "Remove this post from the community? The creator’s original will stay public.",
                  "Remove post",
                )
              )
                void run(async () => {
                  await act(slug, "remove", { id });
                  refresh();
                });
            }}
          >
            <Trash2 size={15} />
          </button>
        </>
      ) : (
        active(role) && (
          <button
            disabled={busy || reported}
            aria-label="Report to moderators"
            onClick={async () => {
              const body = await confirmAction("Which community rule does this break?", "Send report", true);
              if (body)
                void run(async () => {
                  await act(slug, "report_post", { id, body: body.slice(0, 300) });
                  report(true);
                });
            }}
          >
            {reported ? "Reported" : <Flag size={15} />}
          </button>
        )
      )}
      {feedback}
    </div>
  );
}

function Votes({ entry, slug, role }: { entry: Entry; slug: string; role: RoomProps["role"] }) {
  const { run, busy, feedback } = useAction();
  const id = entry.post.id;
  const [vote, set] = useState(entry.vote);
  return (
    <div className="votes" data-vote={vote}>
      {" "}
      {active(role) ? (
        <>
          {[1, -1].map((value) => (
            <button
              key={value}
              disabled={busy}
              aria-label={value === 1 ? "Upvote" : "Downvote"}
              aria-pressed={vote === value}
              onClick={() =>
                void run(async () => {
                  const next = vote === value ? 0 : value;
                  await act(slug, "vote", { id, value: next });
                  set(next);
                })
              }
            >
              {value === 1 ? (
                <>
                  <ArrowUp size={17} />
                  {entry.score - entry.vote + vote}
                </>
              ) : (
                <ArrowDown size={17} />
              )}
            </button>
          ))}
        </>
      ) : (
        <span className="px-2">{entry.score} points</span>
      )}
      {feedback}
    </div>
  );
}
