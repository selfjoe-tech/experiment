"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Plus, Search, UsersRound, ArrowUpRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { roomUrl, type Community } from "@/lib/communities";
import { Mark, Settings, topicStyle } from "./shared";

export default function Directory({ viewerId }: { viewerId: string | null }) {
  const [creating, create] = useState(false);
  const [search, query] = useState("");
  const [mode, sort] = useState("Popular");
  const [limit, show] = useState(18);
  const [rooms, set] = useState<Community[] | null>(null);
  const [error, fail] = useState(false);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      async () => {
        const db = createClient();
        const joined = mode === "Joined";
        const term = search
          .trim()
          .replace(/[^\p{L}\p{N} _-]/gu, "")
          .replaceAll("_", "\\_");
        const request = db
          .from("communities")
          .select(joined ? "*,community_members!inner(user_id,role)" : "*");
        if (joined) request.eq("community_members.user_id", viewerId).neq("community_members.role", "banned");
        if (term) request.or(`name.ilike.*${term}*,slug.ilike.*${term}*`);
        if (mode === "Popular") request.order("member_count", { ascending: false });
        const result = await request
          .order("created_at", { ascending: false })
          .order("slug")
          .limit(limit + 1);
        if (current) {
          fail(!!result.error);
          set(result.data as unknown as Community[]);
        }
      },
      search ? 220 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search, mode, limit, viewerId]);
  return (
    <>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Communities</h1>
        {viewerId ? (
          <button className="btn primary" onClick={() => create(!creating)}>
            <Plus size={18} />
            Create community
          </button>
        ) : (
          <Link className="btn primary" href="/auth/login">
            Log in to create
          </Link>
        )}
      </header>
      {creating && <Settings cancel={() => create(false)} />}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <label className="relative mr-auto w-full sm:w-1/2">
          <Search className="absolute left-3 top-3.5 text-white/50" size={18} />
          <input
            aria-label="Search communities"
            value={search}
            type="search"
            placeholder="Search communities"
            maxLength={60}
            className="field"
            style={{ paddingLeft: 40 }}
            onChange={(e) => {
              query(e.target.value);
              show(18);
            }}
          />
        </label>
        {(viewerId ? ["Popular", "New", "Joined"] : ["Popular", "New"]).map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            className={"btn " + (m === mode ? "selected" : "")}
            onClick={() => {
              sort(m);
              show(18);
            }}
          >
            {m}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert">Couldn’t load communities. Please refresh.</p>
      ) : !rooms ? (
        <p role="status">Loading communities…</p>
      ) : !rooms.length ? (
        <div className="panel py-12 text-center">
          <UsersRound size={32} className="mx-auto mb-3 text-blue-300" />
          <h2 className="text-lg font-bold">
            {search
              ? "No matches"
              : mode === "Joined"
                ? "You haven’t joined a community yet"
                : "Start the first community"}
          </h2>
          <p className="quiet mt-2">
            {search
              ? "Try a different name."
              : mode === "Joined"
                ? "Browse Popular to find a group."
                : "Pick a name, set your rules and invite others to post and chat."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rooms.slice(0, limit).map((room) => (
              <a
                key={room.slug}
                href={roomUrl(room.slug)}
                className="overflow-hidden rounded-2xl border border-white/10 bg-[#121519] transition-colors hover:border-blue-300/60"
              >
                <div className="topic flex h-16 items-end justify-between px-4" style={topicStyle(room.slug)}>
                  <div className="translate-y-4">
                    <Mark room={room} />
                  </div>
                  <ArrowUpRight size={20} className="mb-5" />
                </div>
                <div className="px-4 pb-4 pt-6">
                  <h2 className="truncate text-lg font-bold">{room.name}</h2>
                  <p className="quiet truncate">
                    /{room.slug} · {room.member_count.toLocaleString()}{" "}
                    {room.member_count === 1 ? "member" : "members"}
                  </p>
                  <p className="mt-3 line-clamp-2 text-sm text-white/80">{room.description}</p>
                </div>
              </a>
            ))}
          </div>
          {rooms.length > limit && (
            <button className="btn mt-5" onClick={() => show(limit + 18)}>
              Load more
            </button>
          )}
        </>
      )}
    </>
  );
}
