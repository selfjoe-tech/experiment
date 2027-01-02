"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import Image from "next/image";
import { Hash, Send, Trash2, Flag } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { staff } from "@/lib/communities";
import type { RoomProps } from "./Room";
import { act, useAction } from "./shared";

type Props = RoomProps & { viewerId: string };
type Message = {
  id: number;
  author_id: string;
  body: string | null;
  created_at: string;
  author: { username: string; avatar_url: string | null } | null;
};
export default function Chat(props: Props) {
  const [channel, switchTo] = useState("general");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      panel.current?.scrollIntoView({ block: "nearest" });
    }
  }, []);
  return (
    <div className="panel group-chat" ref={panel}>
      <nav aria-label="Chat channels" className="mb-3 flex flex-wrap gap-1">
        {["general", "media", "off-topic"].map((name) => (
          <button
            key={name}
            className={"btn " + (channel === name ? "selected" : "")}
            aria-pressed={channel === name}
            onClick={() => switchTo(name)}
          >
            <Hash size={14} />
            {name}
          </button>
        ))}
      </nav>
      <Channel {...props} channel={channel} key={channel} />
    </div>
  );
}

function Channel({ room, viewerId, role, channel }: Props & { channel: string }) {
  const slug = room.slug;
  const [rows, set] = useState<Message[] | null>(null);
  const [reported, report] = useState<number[]>([]);
  const [draft, write] = useState("");
  const [error, fail] = useState(false);
  const [limit, more] = useState(50);
  const [older, hasOlder] = useState(false);
  const { run, busy, feedback, confirmAction } = useAction();
  const log = useRef<HTMLDivElement>(null);
  const scroll = useRef(true);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const version = ++sequence.current;
    const { data, error } = await createClient()
      .from("community_messages")
      .select("id,body,author_id,created_at,author:profiles(username,avatar_url)")
      .eq("slug", slug)
      .eq("channel", channel)
      .order("id", { ascending: false })
      .limit(limit + 1);
    if (version !== sequence.current) return;
    fail(!!error);
    if (data) {
      hasOlder(data.length > limit);
      set(data.slice(0, limit).reverse() as unknown as Message[]);
    }
  }, [slug, channel, limit]);
  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout>;
    let realtime = false;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 100);
    };
    const subscription = db
      .channel("community:" + slug + ":" + channel)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "community_messages", filter: "slug=eq." + slug },
        (change) => {
          if ("channel" in change.new && change.new.channel === channel) update();
        },
      )
      .subscribe((status) => {
        realtime = status === "SUBSCRIBED";
        if (realtime) update();
      });
    const sync = () => {
      if (!document.hidden) void load();
    };
    sync();
    let elapsed = 0;
    const interval = setInterval(() => {
      if (!realtime || ++elapsed >= 6) {
        elapsed = 0;
        sync();
      }
    }, 5000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", sync);
      void db.removeChannel(subscription);
    };
  }, [channel, slug, load]);
  useEffect(() => {
    if (log.current && scroll.current) log.current.scrollTop = log.current.scrollHeight;
  }, [rows]);
  return (
    <>
      <div
        ref={log}
        role="log"
        aria-label={channel + " messages"}
        className="h-[clamp(245px,50dvh,600px)] overflow-y-auto overscroll-contain pr-1"
        onScroll={(e) => {
          const l = e.currentTarget;
          scroll.current = l.scrollHeight - l.scrollTop - l.clientHeight < 80;
        }}
      >
        {older && limit < 950 && (
          <button
            className="btn"
            onClick={() => {
              scroll.current = false;
              more((n) => n + 50);
            }}
          >
            Older messages
          </button>
        )}
        {rows?.map((row) => (
          <div key={row.id} className="message flex items-start gap-3">
            <Image
              src={row.author?.avatar_url || "/avatar-placeholder.png"}
              unoptimized
              alt=""
              className="size-8 shrink-0 rounded-full object-cover"
              width={32}
              height={32}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  className={
                    "font-semibold text-sm " + (row.author_id === viewerId ? "text-blue-300" : "text-white")
                  }
                  href={"/" + encodeURIComponent(row.author?.username ?? "")}
                >
                  @{row.author?.username ?? "unknown"}
                </a>
                <time className="text-xs text-white/45" dateTime={row.created_at}>
                  {new Date(row.created_at).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </div>
              {row.body ? (
                <p className="mt-1 whitespace-pre-wrap text-[15px] text-white/90">{row.body}</p>
              ) : (
                <em className="quiet">Message removed</em>
              )}
            </div>
            {row.body && (
              <div className="tools">
                {row.author_id === viewerId || staff(role) ? (
                  <button
                    aria-label="Delete message"
                    disabled={busy}
                    onClick={async () => {
                      if (await confirmAction("Remove this message for everyone?", "Delete message"))
                        void run(async () => {
                          await act(slug, "delete_message", { id: row.id });
                          await load();
                        });
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                ) : (
                  <button
                    disabled={busy || reported.includes(row.id)}
                    aria-label="Report message"
                    onClick={async () => {
                      const body = await confirmAction(
                        "Why are you reporting this message?",
                        "Send report",
                        true,
                      );
                      if (body)
                        void run(async () => {
                          await act(slug, "report_message", { id: row.id, body: body.slice(0, 300) });
                          report((old) => [...old, row.id]);
                        });
                    }}
                  >
                    {reported.includes(row.id) ? "Reported" : <Flag size={15} />}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        {!error && !rows && <p className="quiet">Loading chat…</p>}
        {rows?.length === 0 && (
          <div className="py-10 text-center">
            <Hash size={30} className="mx-auto mb-2 text-blue-300" />
            <h3 className="font-bold">Welcome to #{channel}</h3>
            <p className="quiet">Send the first message.</p>
          </div>
        )}
      </div>
      {error && (
        <button className="btn" onClick={() => void load()}>
          Chat disconnected. Retry
        </button>
      )}
      {feedback}
      <form
        className="chat-composer mt-3 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          void run(async () => {
            await act(slug, "send", { channel, body: draft.trim() });
            write("");
            scroll.current = true;
            await load();
          });
        }}
      >
        <input
          className="field min-w-0"
          aria-label="Message"
          maxLength={1500}
          autoComplete="off"
          placeholder={"Message #" + channel}
          value={draft}
          onChange={(e) => write(e.target.value)}
          readOnly={busy}
        />
        <button className="btn primary" disabled={busy || !draft.trim()} aria-label="Send message">
          <Send size={18} />
        </button>
      </form>
    </>
  );
}
