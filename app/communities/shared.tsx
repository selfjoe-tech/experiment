"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { slugPattern, roomUrl, type Community } from "@/lib/communities";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

import ArtworkEditor, { type Edits } from "./ArtworkEditor";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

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
  const [question, ask] = useState<{
    message: string;
    button: string;
    report: boolean;
    resolve: (value: string | null) => void;
  } | null>(null);
  function confirmAction(message: string, button: string, report = false) {
    return new Promise<string | null>((resolve) => ask({ message, button, report, resolve }));
  }
  function finish(value: string | null) {
    question?.resolve(value);
    ask(null);
  }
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
    confirmAction,
    feedback: question ? (
      <Dialog
        open
        onOpenChange={(v) => {
          if (!v) finish(null);
        }}
      >
        <DialogContent className="groups-page rounded-2xl border-0 bg-[#181c1f] text-white">
          <DialogTitle>{question.report ? "Report to moderators" : question.button}</DialogTitle>
          <DialogDescription className="quiet">{question.message}</DialogDescription>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const value = question.report
                ? String(new FormData(e.currentTarget).get("reason") ?? "").trim()
                : "confirmed";
              if (value) finish(value);
            }}
          >
            {question.report && (
              <textarea
                name="reason"
                aria-label="Reason"
                required
                maxLength={300}
                className="field"
                rows={3}
                placeholder="Add a reason"
              />
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => finish(null)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                {question.button}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    ) : error ? (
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
  const [artwork, set] = useState<Edits>({});
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) cancel();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="groups-page community-editor max-h-[92dvh] overflow-y-auto rounded-2xl border-0 bg-[#181c1f] text-white sm:max-w-[560px]"
      >
        <DialogTitle className="text-xl">{room ? "Edit community" : "Create a community"}</DialogTitle>
        <DialogDescription className="quiet">
          Posts are public. Only members can enter chat.
        </DialogDescription>
        <form
          className="space-y-4 text-sm font-semibold"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const slug = room?.slug ?? String(f.get("slug"));
            f.set("slug", slug);
            f.set("action", room ? "settings" : "create");
            for (const [kind, value] of Object.entries(artwork)) {
              if (value) f.set(kind, value, kind + ".webp");
              else f.set(kind, "remove");
            }
            void run(async () => {
              const response = await fetch("/api/communities/settings", { method: "POST", body: f });
              const result = await response.json().catch(() => null);
              if (!response.ok || result?.slug !== slug)
                throw Error(result?.error || "Couldn’t save. Try again.");
              if (room) {
                router.refresh();
                cancel();
              } else router.push(roomUrl(slug));
            });
          }}
        >
          <ArtworkEditor room={room} edits={artwork} set={set} />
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
                <span className="quiet shrink-0">/communities/</span>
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
            Community rules · One per line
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
          <div className="save-settings">
            {feedback}
            <div className="flex justify-end gap-2">
              <button disabled={busy} type="button" className="btn" onClick={cancel}>
                Cancel
              </button>
              <button className="btn primary" disabled={busy}>
                {room ? "Save changes" : "Create community"}
              </button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
