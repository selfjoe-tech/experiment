"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { listHighlights } from "@/lib/actions/highlights";
import HighlightCover from "./HighlightCover";
import HighlightEditor from "./HighlightEditor";
import HighlightViewer from "./HighlightViewer";

type Data = Awaited<ReturnType<typeof listHighlights>>;
export default function ProfileHighlights({
  username,
  admin = false,
}: {
  username: string;
  admin?: boolean;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, reload] = useState(0);
  const [view, setView] = useState("");
  const [edit, setEdit] = useState("");
  const rail = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const open = !!view || !!edit;
  useEffect(() => {
    let live = true;
    setFailed(false);
    listHighlights(username, admin)
      .then((result) => {
        if (!live) return;
        setData(result);
        const id = new URLSearchParams(location.search).get("highlight");
        if (!admin && id && result.groups.some((g) => g.id === id)) setView(id);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [username, admin, version]);
  useEffect(() => {
    const node = rail.current;
    if (!node) return;
    const measure = () =>
      setEdges({
        left: node.scrollLeft > 1,
        right: node.scrollWidth - node.clientWidth - node.scrollLeft > 1,
      });
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, [data]);
  useEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    node.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = previous;
    };
  }, [open]);
  function close() {
    setEdit("");
    setView("");
    const url = new URL(location.href);
    if (url.searchParams.has("highlight")) {
      url.searchParams.delete("highlight");
      history.replaceState(null, "", url);
    }
  }
  if (failed)
    return (
      <button
        onClick={() => reload((n) => n + 1)}
        className="mt-4 text-sm text-blue-300"
      >
        Retry loading highlights
      </button>
    );
  if (!data || (!data.groups.length && !data.canEdit)) return null;
  const tile =
    "flex w-[68px] shrink-0 snap-start flex-col items-center gap-2 text-xs font-semibold sm:w-[84px]";
  const ring =
    "block aspect-square w-full overflow-hidden rounded-full border-[3px] border-[#292d32] p-[3px] hover:border-white/60";
  return (
    <div className={"relative " + (admin ? "mt-4" : "mt-7 sm:mt-12 sm:ml-4")}>
      <div
        ref={rail}
        aria-label="Highlights"
        className="flex snap-x gap-3.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none] sm:gap-[12.5px]"
      >
        {data.canEdit && (
          <button
            type="button"
            aria-label="New highlight"
            onClick={() => setEdit("new")}
            className={tile}
          >
            <span className={ring}>
              <span className="grid h-full w-full place-items-center rounded-full bg-[#24272b] text-white/40">
                <Plus size={48} strokeWidth={1.4} />
              </span>
            </span>
            New
          </button>
        )}
        {data.groups.map((g) => (
          <button
            type="button"
            key={g.id}
            className={tile}
            onClick={() => setView(g.id)}
            title={g.title}
          >
            <span aria-hidden className={ring}>
              <span className="block h-full overflow-hidden rounded-full">
                <HighlightCover slide={g.items[0]} />
              </span>
            </span>
            <span className="w-full truncate">{g.title}</span>
          </button>
        ))}
      </div>
      {(["left", "right"] as const).map(
        (side) =>
          edges[side] && (
            <button
              type="button"
              key={side}
              aria-label={
                side === "left" ? "Previous highlights" : "Next highlights"
              }
              className={
                "absolute top-[34px] grid size-6 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-zinc-800 sm:top-[42px] " +
                (side === "left" ? "left-1" : "right-1")
              }
              onClick={() =>
                rail.current?.scrollBy({
                  left:
                    (side === "left" ? -1 : 1) *
                    rail.current.clientWidth *
                    0.75,
                  behavior: "smooth",
                })
              }
            >
              {side === "left" ? (
                <ChevronLeft size={17} />
              ) : (
                <ChevronRight size={17} />
              )}
            </button>
          ),
      )}
      {open && (
        <dialog
          ref={dialog}
          aria-label={edit ? "Manage highlight" : "View highlights"}
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          className="fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-none overflow-hidden bg-transparent p-0 text-white backdrop:bg-black/80"
        >
          {edit ? (
            <HighlightEditor
              username={username}
              admin={admin}
              group={data.groups.find((g) => g.id === edit)}
              close={close}
              saved={() => {
                close();
                reload((n) => n + 1);
              }}
            />
          ) : (
            <HighlightViewer
              groups={data.groups}
              owner={data.owner}
              initial={view}
              admin={admin}
              close={close}
              edit={data.canEdit ? setEdit : undefined}
              liked={(id, value) =>
                setData(
                  (prev) =>
                    prev && {
                      ...prev,
                      groups: prev.groups.map((g) => ({
                        ...g,
                        items: g.items.map((s) =>
                          s.id === id ? { ...s, liked: value } : s,
                        ),
                      })),
                    },
                )
              }
            />
          )}
        </dialog>
      )}
    </div>
  );
}
