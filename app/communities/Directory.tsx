"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Plus, Search, UsersRound, Check, LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { active, roomUrl, type Community, type Role } from "@/lib/communities";
import CommunityAvatar from "@/app/components/feed/CommunityAvatar";
import { act, Settings, useAction } from "./shared";

type Row = Community & { community_members?: { role: Role }[] };
export default function Directory({ viewerId }: { viewerId: string | null }) {
  const [creating, create] = useState(false);
  const [search, query] = useState("");
  const [mode, sort] = useState("Popular");
  const [limit, show] = useState(24);
  const [rooms, set] = useState<Row[] | null>(null);
  const [error, fail] = useState(false);
  const [version, refresh] = useState(0);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      async () => {
        const db = createClient();
        const term = search
          .trim()
          .replace(/[^\p{L}\p{N} _-]/gu, "")
          .replaceAll("_", "\\_");
        const fields = !viewerId
          ? "*"
          : mode === "Joined"
            ? "*,community_members!inner(role)"
            : "*,community_members(role)";
        const request = db.from("communities").select(fields);
        if (viewerId) request.eq("community_members.user_id", viewerId);
        if (mode === "Joined") request.neq("community_members.role", "banned");
        if (term) request.or(`name.ilike.*${term}*,slug.ilike.*${term}*`);
        if (mode === "Popular") request.order("member_count", { ascending: false });
        const result = await request
          .order("created_at", { ascending: false })
          .order("slug")
          .limit(limit + 1);
        if (current) {
          fail(!!result.error);
          set(result.data as unknown as Row[]);
        }
      },
      search ? 180 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search, mode, limit, viewerId, version]);
  const createButton = viewerId ? (
    <button className="btn primary" onClick={() => create(true)}>
      <Plus size={19} />
      Create community
    </button>
  ) : (
    <Link className="btn primary" href="/auth/login">
      Log in to create
    </Link>
  );
  return (
    <div className="directory">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1>Communities</h1>
        {createButton}
      </header>
      {creating && <Settings cancel={() => create(false)} />}
      <label className="search-room">
        <Search size={19} />
        <input
          aria-label="Search communities"
          value={search}
          type="search"
          placeholder="Search communities"
          maxLength={60}
          onChange={(e) => {
            query(e.target.value);
            show(24);
          }}
        />
      </label>
      <nav className="subnav" aria-label="Browse communities">
        {(viewerId ? ["Popular", "New", "Joined"] : ["Popular", "New"]).map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            onClick={() => {
              sort(m);
              show(24);
            }}
          >
            {m}
          </button>
        ))}
      </nav>
      {error ? (
        <button className="btn mt-5" onClick={() => refresh((n) => n + 1)}>
          Couldn’t load communities. Retry
        </button>
      ) : !rooms ? (
        <LoaderCircle aria-label="Loading" className="mx-auto my-16 animate-spin" />
      ) : !rooms.length ? (
        <div className="empty">
          <UsersRound size={42} strokeWidth={1.5} />
          <h2>
            {search
              ? "No communities found"
              : mode === "Joined"
                ? "You haven’t joined any communities"
                : "Be the first to start a community"}
          </h2>
          {search ? (
            <button className="btn" onClick={() => query("")}>
              Clear search
            </button>
          ) : mode === "Joined" ? (
            <button className="btn" onClick={() => sort("Popular")}>
              Browse popular communities
            </button>
          ) : (
            <p className="quiet">Create a space for your posts and group chat.</p>
          )}
        </div>
      ) : (
        <>
          <ul>
            {rooms.slice(0, limit).map((room, i) => (
              <DirectoryRow
                key={room.slug}
                viewerId={viewerId}
                room={room}
                rank={mode === "Popular" && !search ? i + 1 : null}
                update={() => refresh((n) => n + 1)}
              />
            ))}
          </ul>
          {rooms.length > limit && (
            <button className="btn mt-5" onClick={() => show(limit + 24)}>
              Show more
            </button>
          )}
        </>
      )}
    </div>
  );
}
function DirectoryRow({
  room,
  viewerId,
  rank,
  update,
}: {
  room: Row;
  viewerId: string | null;
  rank: number | null;
  update: () => void;
}) {
  const role = room.community_members?.[0]?.role ?? null;
  const { run, feedback, busy } = useAction();
  return (
    <li className="room-row">
      <Link href={roomUrl(room.slug)} className="room-info">
        {rank && <span className="rank">{rank}</span>}
        <CommunityAvatar room={room} size={52} />
        <div className="min-w-0">
          <h2 className="truncate">{room.name}</h2>
          <div className="minor truncate">
            g/{room.slug} · {room.member_count.toLocaleString()}{" "}
            {room.member_count === 1 ? "member" : "members"}
          </div>
          {room.description && <p className="line-clamp-2">{room.description}</p>}
        </div>
      </Link>
      <div className="shrink-0">
        {active(role) ? (
          <Link href={roomUrl(room.slug)} className="btn joined">
            <Check size={15} />
            Joined
          </Link>
        ) : role === "banned" ? null : viewerId ? (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await act(room.slug, "join");
                update();
              })
            }
          >
            Join
          </button>
        ) : (
          <Link href="/auth/login" className="btn primary">
            Join
          </Link>
        )}
        {feedback}
      </div>
    </li>
  );
}
