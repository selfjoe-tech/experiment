"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Plus, Link2, Settings2, MessageCircle, LayoutList, Shield } from "lucide-react";
import { active, canPost, roomUrl, staff, type Community, type Role } from "@/lib/communities";
import { act, Mark, Settings, topicStyle, useAction } from "./shared";
import Posts from "./Posts";
import Chat from "./Chat";
import Moderation from "./Moderation";

export type RoomProps = { room: Community; role: Role; viewerId: string | null };
export default function Room(props: RoomProps) {
  const { room, role, viewerId } = props;
  const router = useRouter();
  const query = useSearchParams();
  const { run, busy, feedback } = useAction();
  const [copied, copy] = useState(false);
  const [settings, edit] = useState(false);
  const [welcome, greet] = useState(false);
  const tabs = [
    { id: "posts", name: "Posts", icon: LayoutList },
    { id: "chat", name: "Chat", icon: MessageCircle },
    ...(staff(role) ? [{ id: "mods", name: "Moderate", icon: Shield }] : []),
  ];
  const tab = tabs.find((t) => t.id === query.get("tab"))?.id ?? "posts";
  const base = roomUrl(room.slug);
  const join = !viewerId ? (
    <Link className="btn primary" href="/auth/login">
      Log in to join
    </Link>
  ) : role === "banned" ? (
    <span className="quiet">Banned</span>
  ) : role === "owner" ? (
    <span className="btn selected">Owner</span>
  ) : (
    <button
      className={role ? "btn" : "btn primary"}
      disabled={busy}
      onClick={() => {
        if (
          role &&
          !window.confirm("Leave " + room.name + "? You’ll lose chat access and any moderator role.")
        )
          return;
        void run(async () => {
          await act(room.slug, role ? "leave" : "join");
          greet(!role);
          router.refresh();
        });
      }}
    >
      {role ? "Leave" : "Join"}
    </button>
  );
  return (
    <>
      <Link
        href="/communities"
        className="mb-5 inline-flex items-center gap-2 text-sm text-white/70 hover:text-white"
      >
        <ArrowLeft size={16} />
        Communities
      </Link>
      <header className="topic mb-4 rounded-2xl p-4 sm:p-6" style={topicStyle(room.slug)}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
            <Mark room={room} />
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight">{room.name}</h1>
              <p className="text-sm text-white/80">
                /{room.slug} · {room.member_count.toLocaleString()}{" "}
                {room.member_count === 1 ? "member" : "members"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canPost(role, room) && (
              <a className="btn primary" href={"/upload?community=" + room.slug}>
                <Plus size={16} />
                Create post
              </a>
            )}
            {join}
            <button
              className="btn"
              aria-label="Copy invite link"
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(location.origin + base);
                  copy(true);
                  setTimeout(() => copy(false), 2200);
                })
              }
            >
              {copied ? (
                <>
                  <Check size={16} />
                  Copied
                </>
              ) : (
                <Link2 size={16} />
              )}
            </button>
            {staff(role) && (
              <button className="btn" onClick={() => edit(!settings)} aria-label="Community settings">
                <Settings2 size={16} />
              </button>
            )}
          </div>
        </div>
        {feedback}
      </header>
      {settings && staff(role) && <Settings room={room} cancel={() => edit(false)} />}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <aside className="order-first lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
          <details className="panel" open={welcome || undefined}>
            <summary className="cursor-pointer font-semibold">
              {welcome ? "Welcome to " + room.name : "About & rules"}
            </summary>
            <div className="mt-3 space-y-3 text-sm">
              <p className="whitespace-pre-wrap">{room.description}</p>
              <p className="quiet">
                Public posts · Members-only chat
                <br />
                {room.restricted
                  ? "Only moderators and the owner can post."
                  : "Members can publish to this feed."}
              </p>
              {room.rules && (
                <div className="border-t border-white/10 pt-3">
                  <h2 className="mb-1 font-semibold">Rules</h2>
                  <p className="quiet whitespace-pre-wrap">{room.rules}</p>
                </div>
              )}
            </div>
          </details>
          <div className="panel mt-4 hidden lg:block">
            <h2 className="font-semibold">Community guide</h2>
            <p className="quiet mt-2">{room.description || "A public community on Goongram."}</p>
            <p className="quiet mt-3">
              {room.restricted
                ? "Only the owner and moderators can publish."
                : "Join to post photos, videos and carousels."}{" "}
              Members can vote and chat.
            </p>
            <p className="quiet mt-3">
              Created{" "}
              {new Date(room.created_at).toLocaleDateString("en-GB", {
                timeZone: "UTC",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>
          </div>
        </aside>
        <section className="min-w-0 lg:col-start-1 lg:row-start-1">
          <nav className="mb-4 flex gap-5 border-b border-white/10" aria-label="Community sections">
            {tabs.map(({ id, name, icon: Icon }) => (
              <button
                key={id}
                onClick={() => router.replace(base + (id === "posts" ? "" : "?tab=" + id), { scroll: false })}
                className={
                  "flex items-center gap-1.5 border-b-2 pb-3 text-sm font-semibold " +
                  (tab === id ? "border-blue-400 text-blue-300" : "border-transparent text-white/65")
                }
                aria-current={tab === id ? "page" : undefined}
              >
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>
          {tab === "posts" ? (
            <Posts {...props} />
          ) : tab === "mods" ? (
            <Moderation {...props} />
          ) : active(role) && viewerId ? (
            <Chat {...props} viewerId={viewerId} />
          ) : (
            <div className="panel space-y-3 text-center">
              <MessageCircle className="mx-auto text-blue-300" />
              <h2 className="font-semibold">Members-only chat</h2>
              {role !== "banned" && (
                <p className="quiet">Join to read and send messages in this community.</p>
              )}
              {join}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
