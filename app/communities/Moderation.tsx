"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { videoPath } from "@/lib/videoPath";
import type { Role } from "@/lib/communities";
import type { RoomProps } from "./Room";
import { act, useAction } from "./shared";
import { useRouter } from "next/navigation";

type Member = { user_id: string; role: Role; profile: { username: string } };
type Report = {
  id: number;
  reason: string;
  post_id: number | null;
  message_id: number | null;
  post: { media_type: string; public_video_id: string; description: string } | null;
  message: { body: string; channel: string } | null;
};
export default function Moderation({ room, role }: RoomProps) {
  const [members, set] = useState<Member[]>([]);
  const [queue, list] = useState<Report[]>([]);
  const [version, refresh] = useState(0);
  const [page, next] = useState(0);
  const [status, update] = useState("loading");
  const { run, feedback, busy, confirmAction } = useAction();
  const router = useRouter();
  const slug = room.slug;
  useEffect(() => {
    let current = true;
    const db = createClient();
    void Promise.all([
      db
        .from("community_members")
        .select("user_id,role,profile:profiles(username)")
        .eq("slug", slug)
        .order("joined_at", { ascending: false })
        .order("user_id")
        .range(page * 25, page * 25 + 25),
      db
        .from("community_reports")
        .select(
          "id,reason,post_id,message_id,post:media(media_type,public_video_id,description),message:community_messages(body,channel)",
        )
        .eq("slug", slug)
        .order("id")
        .limit(30),
    ]).then(([people, reports]) => {
      if (!current) return;
      if (people.error || reports.error) {
        update("error");
        return;
      }
      set(people.data as unknown as Member[]);
      list(reports.data as unknown as Report[]);
      update("ready");
    });
    return () => {
      current = false;
    };
  }, [slug, page, version]);
  async function handle(action: string, payload: object, warning?: string) {
    if (
      warning &&
      !(await confirmAction(
        warning,
        action === "delete_message"
          ? "Delete message"
          : action === "remove"
            ? "Remove post"
            : action === "promote"
              ? "Make moderator"
              : action === "demote"
                ? "Remove moderator"
                : action === "ban"
                  ? "Ban member"
                  : "Unban member",
      ))
    )
      return;
    void run(async () => {
      await act(slug, action, payload);
      refresh((n) => n + 1);
      router.refresh();
    });
  }
  if (status === "loading") return <p>Loading moderation tools…</p>;
  if (status === "error")
    return (
      <button className="btn" onClick={() => refresh((n) => n + 1)}>
        Couldn’t load tools. Retry
      </button>
    );
  return (
    <div className="mod-view">
      {feedback}
      <section className="mod-group">
        <h2 className="mb-2 font-bold">Mod queue</h2>
        {!queue.length && <p className="quiet">No outstanding reports.</p>}
        {queue.map((r) => (
          <div key={r.id} className="line text-sm">
            <p>{r.reason}</p>
            {r.post && r.post_id && (
              <a
                target="_blank"
                rel="noreferrer"
                className="text-blue-300 underline"
                href={
                  r.post.media_type === "video"
                    ? videoPath(r.post_id, r.post)
                    : "/" + r.post.media_type + "/" + r.post_id
                }
              >
                View {r.post.media_type} {r.post.description?.slice(0, 80)}
              </a>
            )}
            {r.message && (
              <blockquote className="quiet my-2 border-l-2 pl-3">
                #{r.message.channel} · {r.message.body}
              </blockquote>
            )}
            <div className="tools mt-2">
              <button disabled={busy} onClick={() => handle("dismiss", { id: r.id })}>
                Dismiss
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  handle(
                    r.post_id ? "remove" : "delete_message",
                    { id: r.post_id ?? r.message_id },
                    r.post_id
                      ? "Remove from this community? The original stays public."
                      : "Delete this message for everyone?",
                  )
                }
              >
                Remove {r.post_id ? "post" : "message"}
              </button>
            </div>
          </div>
        ))}
      </section>
      <section className="mod-group">
        <h2 className="font-bold">Members & bans</h2>
        {members.slice(0, 25).map((m) => (
          <div className="line flex flex-wrap items-center justify-between gap-1" key={m.user_id}>
            <div>
              <a href={"/" + m.profile.username} className="text-sm font-semibold">
                @{m.profile.username}
              </a>
              <p className="quiet">{m.role}</p>
            </div>
            <div className="tools">
              {role === "owner" && (m.role === "member" || m.role === "moderator") && (
                <button
                  disabled={busy}
                  onClick={() =>
                    handle(
                      m.role === "member" ? "promote" : "demote",
                      { user: m.user_id },
                      "Change this member’s moderator access?",
                    )
                  }
                >
                  {m.role === "member" ? "Make moderator" : "Remove moderator"}
                </button>
              )}
              {(m.role === "member" || m.role === "banned") && (
                <button
                  disabled={busy}
                  onClick={() =>
                    handle(
                      m.role === "member" ? "ban" : "unban",
                      { user: m.user_id },
                      m.role === "member"
                        ? "Ban this member from community posting and chat?"
                        : "Restore membership?",
                    )
                  }
                >
                  {m.role === "member" ? "Ban" : "Unban"}
                </button>
              )}
            </div>
          </div>
        ))}
        <div className="tools">
          {page > 0 && <button onClick={() => next(page - 1)}>Previous</button>}
          {members.length > 25 && <button onClick={() => next(page + 1)}>Next</button>}
        </div>
      </section>
    </div>
  );
}
