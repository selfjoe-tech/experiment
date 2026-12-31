export type Slide = {
  id: string;
  kind: "text" | "video" | "image";
  background: string;
  body: string | null;
  created_at: string;
  src: string | null;
  liked?: boolean;
};
export type Highlight = {
  id: string;
  title: string;
  revision: string;
  items: Slide[];
};
export type Selection = { id: string; upload?: { type: string; size: number } };
export type HighlightDraft = {
  id?: string;
  revision?: string;
  title: string;
  items: Selection[];
};
export const validId = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export function validDraft(d: HighlightDraft) {
  return (
    !!d &&
    typeof d.title === "string" &&
    d.title.trim().length > 0 &&
    d.title.trim().length <= 40 &&
    (d.id === undefined
      ? d.revision === undefined
      : validId(d.id) && validId(d.revision)) &&
    Array.isArray(d.items) &&
    d.items.length > 0 &&
    d.items.length <= 20 &&
    d.items.every((s) => validId(s?.id)) &&
    new Set(d.items.map((s) => s.id)).size === d.items.length
  );
}
