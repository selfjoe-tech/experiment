import type { Slide } from "@/lib/highlights";
import GridVideoPreview from "@/app/components/media/GridVideoPreview";

export default function HighlightCover({ slide }: { slide: Slide }) {
  if (slide.kind === "video" && slide.src)
    return (
      <GridVideoPreview
        src={slide.src}
        cacheKey={"highlight-" + slide.id}
        hoverPlay={false}
      />
    );
  if (slide.src)
    return (
      <img
        src={slide.src}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
      />
    );
  return (
    <span
      style={{ backgroundColor: slide.background }}
      className="grid h-full w-full place-items-center p-2 text-center text-[10px] leading-tight"
    >
      <span className="line-clamp-3 break-words">{slide.body}</span>
    </span>
  );
}
