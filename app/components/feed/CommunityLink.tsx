import { ChevronRight, Pin, UsersRound } from "lucide-react";
import { roomUrl, type CommunityRef } from "@/lib/communities";

export default function CommunityLink({ room, reel = false }: { room: CommunityRef; reel?: boolean }) {
  return (
    <a
      href={roomUrl(room.slug)}
      onClick={(event) => event.stopPropagation()}
      className={
        "flex items-center gap-2 text-sm font-semibold " +
        (reel
          ? "w-fit max-w-full rounded-full border border-white/25 bg-black/60 px-3 py-1.5 backdrop-blur"
          : "mb-2 rounded-lg bg-blue-400/10 px-3 py-2.5 text-blue-100 hover:bg-blue-400/20")
      }
    >
      <UsersRound size={16} className="shrink-0 text-blue-300" />
      <span className="truncate">{room.name}</span>
      {room.pinned && <Pin size={14} aria-label="Pinned" className="shrink-0" />}
      {room.flair && (
        <span className="max-w-[35%] truncate rounded-md bg-white/10 px-2 py-0.5 text-xs">{room.flair}</span>
      )}
      <ChevronRight size={16} className="ml-auto shrink-0" />
    </a>
  );
}
