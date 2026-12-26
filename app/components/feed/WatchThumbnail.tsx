"use client";

import {useState} from "react";
import {Play} from "lucide-react";

function durationLabel(seconds: number) {
  const total = Math.max(1, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return (hours ? hours + ":" + pad(minutes) : minutes) + ":" + pad(total % 60);
}

export default function WatchThumbnail({poster, seconds, preview}: {
  poster?: string;
  seconds?: number | null;
  preview?: string;
}) {
  const [failed, setFailed] = useState<string>();
  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(false);
  const hasPoster = poster && poster !== failed;
  return <div aria-hidden="true"
    className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#18191d]"
    onPointerEnter={e => { if (preview && e.pointerType === "mouse") setHovered(true); }}
    onPointerLeave={() => { setHovered(false); setPlaying(false); }}>
    {hasPoster && <img src={poster} alt="" loading="lazy" decoding="async"
      className="absolute inset-0 h-full w-full object-cover transition-opacity group-hover:opacity-90"
      onError={() => setFailed(poster)}/>}
    {hovered && preview && <video src={preview} muted playsInline autoPlay loop
      onPlaying={() => setPlaying(true)} onError={() => setPlaying(false)}
      className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${playing ? "" : "opacity-0"}`}/>}
    {!playing && <span className={`pointer-events-none absolute inset-0 grid place-items-center transition-opacity ${hasPoster ? "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" : ""}`}>
      <Play className="size-10 rounded-full bg-black/65 p-2.5 fill-white text-white"/>
    </span>}
    {seconds != null && seconds > 0 && Number.isFinite(seconds) &&
      <span className="absolute bottom-2 right-2 rounded bg-black/85 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white">
        {durationLabel(seconds)}
      </span>}
  </div>;
}
