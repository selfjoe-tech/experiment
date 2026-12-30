"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Mail, Plus, Upload, UserRound } from "lucide-react";
import { WebsiteField } from "@/app/components/ProfileWebsite";
import { profileProviders } from "@/app/components/ProfileLinks";
import { createAccount, saveAccount, inbox, messages, reply } from "./actions";

type Profile = {
  id: string;
  username: string;
  bio: string | null;
  avatar_url: string | null;
  links: Record<string, string>;
};
type Room = Awaited<ReturnType<typeof inbox>>[number];
type Rows = Awaited<ReturnType<typeof messages>>;
const field =
  "w-full min-w-0 rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 text-sm focus:border-blue-400 outline-none";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium hover:bg-blue-500 disabled:opacity-50";
const panel = "min-w-0 rounded-2xl bg-[#12151b] border border-white/10 p-4 sm:p-5";
const secondary = "rounded-lg px-3 py-2 text-sm text-blue-300 hover:bg-white/5 disabled:opacity-50";
const unavailable = "Could not load messages. Check your admin session and retry.";

function ProfileEditor({ profile: p }: { profile: Profile }) {
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [remove, setRemove] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function save(form: FormData) {
    setBusy(true);
    setNotice("");
    try {
      const photo = file.current?.files?.[0];
      if (photo) {
        const img = await createImageBitmap(photo);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 512;
        const side = Math.min(img.width, img.height);
        canvas
          .getContext("2d")!
          .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 512, 512);
        img.close();
        const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
        if (!jpeg) throw Error();
        form.set("avatar", jpeg, "profile.jpg");
      }
      const result = await saveAccount(p.id, form);
      if (result.error) return setNotice(result.error);
      if (file.current) file.current.value = "";
      setPreview("");
      setRemove(false);
      setNotice("Profile saved.");
    } catch {
      setNotice("Could not save. Check your photo and admin session.");
    } finally {
      setBusy(false);
    }
  }
  const avatar = remove ? null : preview || p.avatar_url;
  return (
    <form
      className={panel + " space-y-5"}
      onSubmit={(e) => {
        e.preventDefault();
        void save(new FormData(e.currentTarget));
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid size-16 place-items-center overflow-hidden rounded-full bg-blue-400/15 text-blue-200">
          {avatar ? <img src={avatar} className="size-full object-cover" alt="Profile" /> : <UserRound />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">@{p.username}</h2>
          <button
            type="button"
            className="mt-1 inline-flex items-center gap-1 text-sm text-blue-300"
            onClick={() => file.current?.click()}
          >
            <Camera size={15} /> Change photo
          </button>
          <input
            type="file"
            hidden
            ref={file}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setRemove(false);
                setPreview(URL.createObjectURL(f));
              }
            }}
          />
          {avatar && (
            <button
              type="button"
              className="ml-3 text-sm text-white/60"
              onClick={() => {
                if (file.current) file.current.value = "";
                setRemove(true);
                setPreview("");
              }}
            >
              Remove
            </button>
          )}
          {remove && <input type="hidden" name="remove" value="1" />}
        </div>
        <a href={"/admin/publish?owner=" + p.id} className={primary}>
          <Upload size={16} /> Publish
        </a>
      </div>
      <label className="block text-sm">
        Bio
        <textarea name="bio" className={field + " mt-2"} rows={3} maxLength={500} defaultValue={p.bio ?? ""} />
      </label>
      <details className="rounded-xl border border-white/10 px-3 py-3">
        <summary className="cursor-pointer text-sm font-medium">
          Profile links ({Object.keys(p.links).length})
        </summary>
        <div className="mt-4">
          <WebsiteField value={p.links.website} />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {profileProviders.map((site) => (
            <label key={site.key} className="text-xs text-white/70">
              {site.label}
              <input
                name={site.key}
                defaultValue={p.links[site.key] ?? ""}
                maxLength={2048}
                className={field + " mt-1 text-white"}
                placeholder={site.placeholder}
              />
            </label>
          ))}
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <button className={primary} disabled={busy}>
          {busy ? "Saving…" : "Save profile"}
        </button>
        <span role="status" className="text-sm text-blue-200">
          {notice}
        </span>
      </div>
    </form>
  );
}

function Conversation({ room, owner, refresh }: { room: Room; owner: string; refresh: () => void }) {
  const [rows, setRows] = useState<Rows>([]);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const [version, setVersion] = useState(0);
  const timeline = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const next = await messages(room.owner_id, room.id);
        if (!active) return;
        const el = timeline.current;
        const bottom = first.current || (!!el && el.scrollHeight - el.scrollTop - el.clientHeight < 60);
        if (first.current) setOlder(next.length === 40);
        first.current = false;
        setRows((prev) => (next.length === 40 ? [...prev.filter((r) => r.seq < next[0].seq), ...next] : next));
        if (bottom)
          requestAnimationFrame(() => {
            if (el) el.scrollTop = el.scrollHeight;
          });
        setNotice((s) => (s === unavailable ? "" : s));
      } catch {
        if (active) setNotice(unavailable);
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [room.id, room.owner_id, version]);
  async function previous() {
    setBusy(true);
    try {
      const more = await messages(room.owner_id, room.id, rows[0].seq);
      const el = timeline.current,
        height = el?.scrollHeight ?? 0;
      setRows((prev) => [...more, ...prev]);
      setOlder(more.length === 40);
      requestAnimationFrame(() => {
        if (el) el.scrollTop += el.scrollHeight - height;
      });
    } catch {
      setNotice(unavailable);
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (!draft.trim() || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await reply(room.owner_id, room.id, draft);
      if (result.error) return setNotice(result.error);
      setDraft("");
      first.current = true;
      setVersion((v) => v + 1);
      refresh();
    } catch {
      setNotice("Could not confirm delivery. Check the thread before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={panel + " space-y-4"}>
      <header>
        <h2 className="font-semibold break-all">@{room.username}</h2>
        <p className="text-sm text-blue-300">Replying as @{owner}</p>
      </header>
      <div ref={timeline} className="flex h-[44vh] flex-col gap-3 overflow-y-auto overscroll-contain py-2">
        {older && (
          <button disabled={busy} onClick={previous} className={secondary}>
            Earlier messages
          </button>
        )}
        {!rows.length && !notice && <p className="text-sm text-white/60">Loading conversation…</p>}
        {rows.map((r) => (
          <div
            key={r.seq}
            className={
              "max-w-[85%] shrink-0 rounded-2xl px-3 py-2 text-sm " +
              (r.mine ? "self-end bg-blue-600" : "self-start bg-white/10")
            }
          >
            {"story" in r && r.story && <p className="text-xs opacity-75">Story reply</p>}
            <p className="whitespace-pre-wrap break-words">{r.text}</p>
            {Array.from({ length: r.photos }, (_, index) => (
              <details key={index}>
                <summary className="cursor-pointer">Photo {index + 1}</summary>
                <img
                  loading="lazy"
                  className="max-h-64 rounded-lg"
                  alt="Message attachment"
                  src={
                    "/api/admin/photo?" +
                    new URLSearchParams({
                      owner: room.owner_id,
                      room: room.id,
                      seq: String(r.seq),
                      index: String(index),
                    })
                  }
                />
              </details>
            ))}
            <time className="block text-right text-[10px] opacity-70">{new Date(r.time).toLocaleString()}</time>
          </div>
        ))}
      </div>
      {notice && (
        <p className="text-sm text-red-300" role="alert">
          {notice}
        </p>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          className={field}
          disabled={busy}
          maxLength={3000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={"Reply as @" + owner}
        />
        <button className={primary + " shrink-0"} disabled={busy || !draft.trim() || !rows.length}>
          {room.status === "pending" ? "Accept & send" : "Send"}
        </button>
      </form>
    </section>
  );
}

function Inbox({ profiles }: { profiles: Profile[] }) {
  const [list, setList] = useState<Room[]>([]);
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState("Loading inbox…");
  const key = (room: Room) => room.owner_id + ":" + room.id;
  const owner = (room: Room) => profiles.find((p) => p.id === room.owner_id)?.username ?? "unknown";
  const current = list.find((r) => key(r) === selected);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const rooms = await inbox(page * 50);
        if (active) {
          setList(rooms);
          setNotice(rooms.length ? "" : "No messages here yet.");
        }
      } catch {
        if (active) setNotice(unavailable);
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 12000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [version, page]);
  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(230px,1fr)_2fr]">
      <aside className={panel}>
        <div className="flex items-center justify-between">
          <h2 className="font-medium">All accounts</h2>
          <button className={secondary} onClick={() => setVersion((v) => v + 1)}>
            Refresh
          </button>
        </div>
        {notice && <p className="py-3 text-sm text-white/60">{notice}</p>}
        <div className="max-h-56 overflow-y-auto md:max-h-[60vh]">
          {list.map((room) => (
            <button
              key={key(room)}
              onClick={() => setSelected(key(room))}
              className={
                "block w-full rounded-xl px-3 py-3 text-left text-sm hover:bg-white/5 " +
                (room === current ? "bg-blue-500/20" : "")
              }
            >
              <span className="block truncate">
                {room.unread && <span className="mr-2 text-blue-300">New</span>}@{room.username}
              </span>
              <span className="block truncate text-xs text-white/55">
                to @{owner(room)} {room.status === "pending" ? " · Request" : ""}
              </span>
            </button>
          ))}
        </div>
        {page > 0 && (
          <button className={secondary} onClick={() => setPage(page - 1)}>
            Previous
          </button>
        )}
        {list.length === 50 && (
          <button className={secondary} onClick={() => setPage(page + 1)}>
            Next
          </button>
        )}
      </aside>
      {current ? (
        <Conversation
          key={selected}
          room={current}
          owner={owner(current)}
          refresh={() => setVersion((v) => v + 1)}
        />
      ) : (
        <p className={panel + " text-sm text-white/60"}>Choose a message to read and reply.</p>
      )}
    </div>
  );
}

export default function Accounts({ profiles }: { profiles: Profile[] }) {
  const [tab, setTab] = useState("profiles");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const profile = profiles.find((p) => p.id === id) ?? profiles[0];
  async function create() {
    setError("");
    setBusy(true);
    try {
      const result = await createAccount(name);
      if (result.id) {
        setId(result.id);
        setName("");
      } else setError(result.error ?? "Could not create account.");
    } catch {
      setError("Check your session and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Managed accounts</h1>
        <p className="mt-1 text-sm text-white/60">
          These public profiles are managed here. They have no email or password.
        </p>
      </header>
      <nav className="flex gap-2">
        {["profiles", "inbox"].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            className={(tab === t ? primary : secondary) + " inline-flex items-center gap-2 capitalize"}
            onClick={() => setTab(t)}
          >
            {t === "profiles" ? <UserRound size={16} /> : <Mail size={16} />}
            {t}
          </button>
        ))}
      </nav>
      {tab === "inbox" ? (
        <Inbox profiles={profiles} />
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-[minmax(230px,1fr)_2fr]">
          <section className={panel + " space-y-4"}>
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <label className="text-sm">
                New username
                <input
                  required
                  className={field + " mt-2"}
                  placeholder="@username"
                  maxLength={31}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <button disabled={busy || !name.trim()} className={primary + " w-full"}>
                <Plus size={16} /> Create account
              </button>
              {error && (
                <p role="alert" className="text-sm text-red-300">
                  {error}
                </p>
              )}
            </form>
            <div className="max-h-60 overflow-y-auto md:max-h-[52vh]">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  className={
                    "block w-full truncate rounded-lg px-3 py-2.5 text-left text-sm " +
                    (profile === p ? "bg-blue-500/20 text-blue-200" : "hover:bg-white/5")
                  }
                  onClick={() => setId(p.id)}
                >
                  @{p.username}
                </button>
              ))}
            </div>
          </section>
          {profile ? (
            <ProfileEditor key={profile.id} profile={profile} />
          ) : (
            <p className={panel + " text-sm text-white/60"}>
              Create your first account to edit its profile and publish posts or stories.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
