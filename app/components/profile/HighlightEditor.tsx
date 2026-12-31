"use client";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  X,
  Check,
  Trash2,
} from "lucide-react";
import {
  highlightChoices,
  removeHighlight,
  saveHighlight,
  startHighlightUpload,
} from "@/lib/actions/highlights";
import type { Highlight, Selection, Slide } from "@/lib/highlights";
import { MEDIA_MIME, validateSelection } from "@/lib/carousels";
import HighlightCover from "./HighlightCover";
import { relativePostTime } from "@/lib/postTime";

type Choice = Slide & { file?: File };
type Props = {
  username: string;
  admin: boolean;
  group?: Highlight;
  close: () => void;
  saved: () => void;
};
export default function HighlightEditor({
  username,
  admin,
  group,
  close,
  saved,
}: Props) {
  const [title, setTitle] = useState(group?.title || "");
  const [choices, setChoices] = useState<Choice[]>(group?.items || []);
  const [chosen, setChosen] = useState<Choice[]>(group?.items || []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const blobs = useRef<string[]>([]);
  useEffect(() => {
    let live = true;
    const urls = blobs.current;
    highlightChoices(username, admin)
      .then((list) => {
        if (live) setChoices((old) => [...old, ...list]);
      })
      .catch(() => {
        if (live) setError("Couldn’t load your current Stories.");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [username, admin]);
  function toggle(s: Choice) {
    setError("");
    if (chosen.includes(s)) setChosen(chosen.filter((x) => x !== s));
    else if (chosen.length >= 20)
      setError("Choose up to 20 items per highlight.");
    else setChosen([...chosen, s]);
  }
  function move(index: number, step: number) {
    const copy = [...chosen];
    copy.splice(index + step, 0, ...copy.splice(index, 1));
    setChosen(copy);
  }
  function add(files: File[]) {
    if (!files.length) return;
    if (chosen.length + files.length > 20)
      return setError("Choose up to 20 items per highlight.");
    const problem = files.map((f) => validateSelection([f])).find(Boolean);
    if (problem) return setError(problem);
    const added = files.map((file): Choice => {
      const src = URL.createObjectURL(file);
      blobs.current.push(src);
      return {
        id: crypto.randomUUID(),
        src,
        kind: file.type.startsWith("video/") ? "video" : "image",
        file,
        background: "#161616",
        body: null,
        created_at: new Date().toISOString(),
      };
    });
    setChoices((old) => [...added, ...old]);
    setChosen([...chosen, ...added]);
    setError("");
  }
  async function submit() {
    if (busy || !title.trim() || !chosen.length) return;
    setError("");
    setBusy("Saving…");
    try {
      const items: Selection[] = [];
      for (const slide of chosen) {
        if (!slide.file) {
          items.push({ id: slide.id });
          continue;
        }
        setBusy(
          "Uploading " + (items.length + 1) + " of " + chosen.length + "…",
        );
        const upload = { type: slide.file.type, size: slide.file.size };
        const ticket = await startHighlightUpload(username, admin, upload);
        const result = await fetch(ticket.url, {
          method: "PUT",
          headers: { "Content-Type": upload.type },
          body: slide.file,
        });
        if (!result.ok) throw Error();
        items.push({ id: ticket.id, upload });
      }
      setBusy("Saving…");
      await saveHighlight(username, admin, {
        id: group?.id,
        revision: group?.revision,
        title,
        items,
      });
      saved();
    } catch {
      setBusy("");
      setError(
        "Couldn’t save. Check your connection or refresh if a Story expired.",
      );
    }
  }
  async function remove() {
    if (
      !group ||
      busy ||
      !confirm(
        "Delete this highlight and all its saved items? Your active Stories will stay up.",
      )
    )
      return;
    setBusy("Deleting…");
    try {
      await removeHighlight(username, admin, group.id, group.revision);
      saved();
    } catch {
      setBusy("");
      setError("Couldn’t delete this highlight. Refresh and try again.");
    }
  }
  return (
    <div className="absolute inset-0 m-auto flex h-fit max-h-[94dvh] w-[min(94vw,460px)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1b1e23] shadow-2xl">
      <header className="flex items-center justify-between border-b border-white/10 p-4">
        <button
          type="button"
          aria-label="Close editor"
          disabled={!!busy}
          onClick={close}
        >
          <X size={22} />
        </button>
        <h2 className="font-bold">
          {group ? "Edit highlight" : "New highlight"}
        </h2>
        <button
          type="button"
          className="text-sm font-semibold text-blue-300 disabled:opacity-40"
          disabled={!!busy || !chosen.length || !title.trim()}
          onClick={submit}
        >
          Save
        </button>
      </header>
      <fieldset
        disabled={!!busy}
        className="min-h-0 min-w-0 space-y-4 overflow-auto p-4"
      >
        <div className="flex items-center gap-4">
          <span
            aria-hidden
            className="grid size-[72px] shrink-0 place-items-center overflow-hidden rounded-full border-[3px] border-[#3b4046] bg-white/5"
          >
            {chosen.length ? (
              <span className="block h-full w-full overflow-hidden rounded-full">
                <HighlightCover slide={chosen[0]} />
              </span>
            ) : (
              <ImagePlus className="text-white/40" />
            )}
          </span>
          <label className="min-w-0 flex-1 text-xs font-semibold text-white/70">
            Highlight name
            <input
              maxLength={40}
              placeholder="Name your highlight"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg bg-black/30 px-3 py-2.5 text-base font-normal text-white outline-none focus:ring-1 focus:ring-blue-400"
            />
          </label>
        </div>
        <p className="text-sm text-white/70">
          Highlights stay on your profile until you remove them. The first item
          is the cover.
        </p>
        {chosen.length > 0 && (
          <div className="flex gap-2 overflow-x-auto">
            {chosen.map((item, i) => (
              <div key={item.id} className="w-20 shrink-0">
                <div
                  aria-hidden
                  className="relative h-24 overflow-hidden rounded-lg"
                >
                  <HighlightCover slide={item} />
                  <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-xs">
                    {i + 1}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <button
                    type="button"
                    aria-label={"Move item " + (i + 1) + " earlier"}
                    disabled={!i}
                    className="disabled:opacity-20"
                    onClick={() => move(i, -1)}
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    type="button"
                    aria-label={"Remove item " + (i + 1)}
                    onClick={() => toggle(item)}
                  >
                    <X size={18} />
                  </button>
                  <button
                    type="button"
                    aria-label={"Move item " + (i + 1) + " later"}
                    disabled={i === chosen.length - 1}
                    className="disabled:opacity-20"
                    onClick={() => move(i, 1)}
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        <label className="relative flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#4b5df9] py-3 text-sm font-semibold focus-within:ring-2">
          <ImagePlus size={19} />
          Add photos or videos
          <input
            type="file"
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            multiple
            accept={Object.keys(MEDIA_MIME).join(",")}
            onChange={(e) => {
              add(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </label>
        <div className="flex justify-between text-sm">
          <strong>Stories and uploads</strong>
          <span className="text-white/60">{chosen.length}/20 selected</span>
        </div>
        {loading && <p className="text-sm text-white/60">Loading Stories…</p>}
        <div className="grid grid-cols-3 gap-1">
          {choices.map((item, i) => (
            <button
              type="button"
              key={item.id}
              aria-label={"Select item " + (i + 1)}
              aria-pressed={chosen.includes(item)}
              onClick={() => toggle(item)}
              className="relative aspect-[3/4] overflow-hidden rounded-lg"
            >
              <HighlightCover slide={item} />
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 to-transparent p-2 pt-5 text-xs">
                {item.file ? "Upload" : relativePostTime(item.created_at)}
                <span
                  className={
                    "grid size-5 place-items-center rounded-full border " +
                    (chosen.includes(item)
                      ? "border-blue-500 bg-blue-500"
                      : "border-white")
                  }
                >
                  {chosen.includes(item) && <Check size={14} />}
                </span>
              </span>
            </button>
          ))}
        </div>
        {group && (
          <button
            type="button"
            className="flex items-center gap-2 text-sm text-red-300"
            onClick={remove}
          >
            <Trash2 size={16} />
            Delete highlight
          </button>
        )}
      </fieldset>
      {(busy || error) && (
        <p
          role="status"
          className="border-t border-white/10 p-3 text-center text-sm"
        >
          {busy || error}
        </p>
      )}
    </div>
  );
}
