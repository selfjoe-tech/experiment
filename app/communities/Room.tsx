"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Plus,
  Link2,
  Settings2,
  MessageCircle,
  Shield,
  Camera,
  Globe2,
  CalendarDays,
} from "lucide-react";
import { active, artUrl, canPost, roomUrl, staff, type Community, type Role } from "@/lib/communities";
import CommunityAvatar from "@/app/components/feed/CommunityAvatar";
import { act, Settings, useAction } from "./shared";
import Posts from "./Posts";
import Chat from "./Chat";
import Moderation from "./Moderation";

export type RoomProps = { room: Community; role: Role; viewerId: string | null };
export default function Room(props: RoomProps) {
  const { room, role, viewerId } = props;
  const router = useRouter();
  const query = useSearchParams();
  const { run, busy, feedback, confirmAction } = useAction();
  const [copied, copy] = useState(false);
  const [settings, edit] = useState(false);
  const [flair, filter] = useState("");
  const tabs = [
    { id: "posts", name: "Posts" },
    { id: "chat", name: "Chat" },
    ...(staff(role) ? [{ id: "mods", name: "Mod tools" }] : []),
    { id: "about", name: "About" },
  ];
  const tab = tabs.find((t) => t.id === query.get("tab"))?.id ?? "posts";
  const base = roomUrl(room.slug);
  const banner = artUrl(room.slug, "banner", room.banner_id);
  const switchTo = (id: string) =>
    router.replace(base + (id === "posts" ? "" : "?tab=" + id), { scroll: false });
  const join = !viewerId ? (
    <Link className="btn primary" href="/auth/login">
      Join
    </Link>
  ) : role === "banned" ? (
    <span className="minor">Banned</span>
  ) : role === "owner" ? null : (
    <button
      className={role ? "btn joined" : "btn primary"}
      disabled={busy}
      title={role ? "Leave community" : "Join community"}
      onClick={async () => {
        if (
          role &&
          !(await confirmAction(
            "Leave " + room.name + "? You’ll lose chat access and any moderator role.",
            "Leave community",
          ))
        )
          return;
        void run(async () => {
          await act(room.slug, role ? "leave" : "join");
          router.refresh();
        });
      }}
    >
      {role ? (
        <>
          <Check size={15} />
          Joined
        </>
      ) : (
        "Join"
      )}
    </button>
  );
  const about = (
    <section className="community-about">
      <h2>{room.name}</h2>
      {room.description && <p className="my-3 whitespace-pre-wrap">{room.description}</p>}
      <div className="meta">
        <CalendarDays size={17} />
        Created{" "}
        {new Date(room.created_at).toLocaleDateString("en-US", {
          timeZone: "UTC",
          day: "numeric",
          month: "short",
          year: "numeric",
        })}
      </div>
      <div className="meta">
        <Globe2 size={17} />
        {room.restricted ? "Restricted posting" : "Public community"}
      </div>
      <div className="meta">
        <MessageCircle size={17} />
        Members-only chat
      </div>
      <div className="about-count">
        <b>{room.member_count.toLocaleString()}</b> {room.member_count === 1 ? "Member" : "Members"}
      </div>
      {!!room.flairs.length && (
        <section>
          <h3>Filter by flair</h3>
          <div className="flex flex-wrap gap-2">
            {room.flairs.map((f) => (
              <button
                key={f}
                className="flair"
                aria-pressed={flair === f && tab === "posts"}
                onClick={() => {
                  filter(flair === f ? "" : f);
                  switchTo("posts");
                }}
              >
                {f}
              </button>
            ))}
          </div>
        </section>
      )}
      {!!room.rules.trim() && (
        <section>
          <h3>Community rules</h3>
          <ol>
            {room.rules
              .split("\n")
              .map((rule) => rule.trim().replace(/^\d+[.)]\s+/, ""))
              .filter(Boolean)
              .map((rule, i) => (
                <li key={i}>{rule}</li>
              ))}
          </ol>
        </section>
      )}
      {staff(role) && (
        <section>
          <button className="btn joined w-full" onClick={() => edit(true)}>
            <Settings2 size={16} />
            Edit community
          </button>
        </section>
      )}
    </section>
  );
  return (
    <>
      <Link href="/communities" className="back-link">
        <ArrowLeft size={17} />
        Communities
      </Link>
      <header className="room-head">
        <div className="cover" style={banner ? { backgroundImage: `url("${banner}")` } : undefined}>
          {staff(role) && (
            <button className="circle" aria-label="Edit banner" onClick={() => edit(true)}>
              <Camera size={18} />
            </button>
          )}
        </div>
        <div className="room-title">
          <div className="room-avatar">
            <CommunityAvatar room={room} size={84} />
            {staff(role) && (
              <button className="circle" aria-label="Edit community picture" onClick={() => edit(true)}>
                <Camera size={15} />
              </button>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1>{room.name}</h1>
            <p className="minor">
              g/{room.slug} · {room.member_count.toLocaleString()}{" "}
              {room.member_count === 1 ? "member" : "members"}
            </p>
          </div>
          <div className="room-actions">
            {canPost(role, room) && (
              <a className="btn outline-btn" href={"/upload?community=" + room.slug}>
                <Plus size={19} />
                Create post
              </a>
            )}
            {join}
            {staff(role) && (
              <button className="btn primary" onClick={() => edit(true)}>
                <Settings2 size={16} />
                Edit
              </button>
            )}
            <button
              className="circle"
              aria-label={copied ? "Link copied" : "Copy invite link"}
              title="Copy invite link"
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(location.origin + base);
                  copy(true);
                  setTimeout(() => copy(false), 2200);
                })
              }
            >
              {copied ? <Check size={17} /> : <Link2 size={17} />}
            </button>
          </div>
        </div>
        {feedback}
      </header>
      {settings && staff(role) && <Settings room={room} cancel={() => edit(false)} />}
      <div className="room-grid">
        <section className="min-w-0">
          <nav className="subnav" aria-label="Community sections">
            {tabs.map(({ id, name }) => (
              <button
                key={id}
                onClick={() => switchTo(id)}
                className={id === "about" && tab !== "about" ? "mobile-about" : ""}
                aria-current={tab === id ? "page" : undefined}
              >
                {id === "mods" && <Shield size={16} />}
                {name}
              </button>
            ))}
          </nav>
          {tab === "about" ? (
            about
          ) : tab === "posts" ? (
            <Posts {...props} flair={flair} filter={filter} />
          ) : tab === "mods" ? (
            <Moderation {...props} />
          ) : active(role) && viewerId ? (
            <Chat {...props} viewerId={viewerId} />
          ) : (
            <div className="empty">
              <MessageCircle size={34} />
              <h2>Members-only chat</h2>
              {role !== "banned" && <p className="quiet">Join to read and send messages.</p>}
              {join}
            </div>
          )}
        </section>
        {tab !== "about" && <aside>{about}</aside>}
      </div>
    </>
  );
}
