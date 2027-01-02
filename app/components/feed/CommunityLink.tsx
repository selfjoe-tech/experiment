import { Pin } from "lucide-react";
import { roomUrl, type CommunityRef } from "@/lib/communities";
import CommunityAvatar from "./CommunityAvatar";

export default function CommunityLink({ room, reel = false }: { room: CommunityRef; reel?: boolean }) {
  return (
    <a
      href={roomUrl(room.slug)}
      onClick={(event) => event.stopPropagation()}
      className={
        "flex items-center gap-2 text-[13px] font-semibold " +
        (reel
          ? "w-fit max-w-full rounded-full bg-black/60 py-1 pl-1 pr-3 text-white"
          : "mb-2 px-3 text-white hover:underline")
      }
    >
      <CommunityAvatar room={room} size={reel ? 24 : 30} />
      <span className="truncate">{room.name}</span>
      {room.pinned && <Pin size={14} aria-label="Pinned" className="shrink-0 text-emerald-400" />}
      {room.flair && (
        <span className="max-w-[35%] truncate rounded-full bg-white/15 px-2 py-0.5 text-xs font-normal">
          {room.flair}
        </span>
      )}
    </a>
  );
}
