"use client";
import { useState, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { slugPattern, roomUrl, type Community } from "@/lib/communities";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

export function topicStyle(slug: string) {
  const hue = [...slug].reduce((seed, c) => (seed * 31 + c.charCodeAt(0)) % 360, 0);
  return { "--topic": `hsl(${hue} 50% 34%)` } as CSSProperties;
}
export function Mark({ room }: { room: Community }) {
  return (
    <span aria-hidden className="monogram" style={topicStyle(room.slug)}>
      {room.name.slice(0, 2).toUpperCase()}
    </span>
  );
}
export async function act(room: string, action: string, payload: object = {}) {
  const { error } = await createClient().rpc("community_action", { room, action, payload });
  if (error)
    throw new Error(
      error.code === "23505"
        ? action === "create"
          ? "This address is taken. Try another."
          : "You already reported this item."
        : error.code === "P0001"
          ? error.message
          : "Couldn’t complete this action. Check your access and try again.",
    );
}
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    run,
    feedback: error ? (
      <p className="text-sm text-rose-300" role="alert">
        {error}
      </p>
    ) : busy ? (
      <LoaderCircle className="animate-spin" size={16} aria-label="Updating" />
    ) : null,
  };
}

export function Settings({ room, cancel }: { room?: Community; cancel: () => void }) {
  const { busy, run, feedback } = useAction();
  const router = useRouter();
  return (
    <form
      className="panel mx-auto mb-5 max-w-2xl space-y-4 text-sm font-semibold"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const slug = room?.slug ?? String(f.get("slug"));
        void run(async () => {
          await act(slug, room ? "settings" : "create", {
            name: f.get("name"),
            description: f.get("description"),
            rules: f.get("rules"),
            flairs: String(f.get("flairs")).split(","),
            restricted: f.has("restricted"),
          });
          if (room) {
            router.refresh();
            cancel();
          } else router.push(roomUrl(slug));
        });
      }}
    >
      <h2 className="text-xl">{room ? "Community settings" : "Start a community"}</h2>
      <p className="quiet">Anyone can see posts. Only members can enter chat. All Goongram rules apply.</p>
      <label className="block">
        Community name
        <input
          name="name"
          className="field mt-1"
          required
          pattern=".*\S.*"
          maxLength={50}
          defaultValue={room?.name}
          placeholder="Night Owls"
        />
      </label>
      {!room && (
        <label className="block">
          Permanent address
          <div className="mt-1 flex items-center gap-1">
            <span className="quiet">/communities/</span>
            <input
              className="field min-w-0"
              name="slug"
              autoCapitalize="none"
              required
              pattern={slugPattern}
              maxLength={30}
              placeholder="night_owls"
              title="Use 3–30 lowercase letters, digits or underscores. Start with a letter or digit."
            />
          </div>
        </label>
      )}
      <label className="block">
        About
        <textarea
          name="description"
          className="field mt-1"
          rows={2}
          maxLength={500}
          defaultValue={room?.description}
          placeholder="What brings people together here?"
        />
      </label>
      <label className="block">
        Community rules
        <textarea
          name="rules"
          className="field mt-1"
          maxLength={2000}
          rows={4}
          defaultValue={
            room?.rules ??
            "Respect other members.\nOnly share media you have permission to post.\nEveryone depicted must be 18+ and have consented."
          }
        />
      </label>
      <label className="block">
        Post flair <span className="quiet">· Up to 12, separated by commas</span>
        <input
          className="field mt-1"
          name="flairs"
          defaultValue={room?.flairs.join(", ") ?? "Original, Discussion, Announcement"}
        />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="restricted" defaultChecked={room?.restricted} />
        Only moderators and the owner may publish posts
      </label>
      {feedback}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={cancel}>
          Cancel
        </button>
        <button className="btn primary" disabled={busy}>
          {room ? "Save changes" : "Create community"}
        </button>
      </div>
    </form>
  );
}
