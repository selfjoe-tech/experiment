import Image from "next/image";
import { UsersRound } from "lucide-react";
import { artUrl, type CommunityRef } from "@/lib/communities";

export default function CommunityAvatar({
  room,
  size = 36,
}: {
  room: Pick<CommunityRef, "slug" | "icon_id">;
  size?: number;
}) {
  const url = artUrl(room.slug, "icon", room.icon_id);
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#273541] text-[#c3d6e6]"
    >
      {url ? (
        <Image unoptimized src={url} width={size} height={size} alt="" className="size-full object-cover" />
      ) : (
        <UsersRound size={Math.round(size * 0.55)} strokeWidth={1.8} />
      )}
    </span>
  );
}
