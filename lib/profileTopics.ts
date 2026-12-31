export type ProfileTab = "all" | "video" | "image" | "carousel" | "repost";
export function profileTab(tag: string | null): ProfileTab {
  tag = tag?.toLowerCase() ?? null;
  return tag === "image" ||
    tag === "video" ||
    tag === "carousel" ||
    tag === "repost"
    ? tag
    : "all";
}
export function profileCount(n: number) {
  return n < 10000
    ? n.toLocaleString("en-US")
    : new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(n);
}
