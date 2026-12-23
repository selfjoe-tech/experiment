export const SITE = "https://www.goongram.com";
export const BRAND = "Goongram";
export const DEFAULT_IMAGE = SITE + "/icons/logo7.png";

type Item = {
  id: number; title?: string | null; description?: string | null;
  media_type?: string; username?: string | null; owner?: {username:string} | null;
  tags?: string[] | null; duration_seconds?: number | null; created_at?: string;
};
const clean = (s?: string | null) => (s ?? "").replace(/[\u0000-\u001f\u007f\s]+/g," ").trim();
function shorten(value: string, length: number) {
  const chars = Array.from(value);
  return chars.length <= length ? value : chars.slice(0,length-1).join("").trimEnd()+"…";
}
export function mediaCopy(item: Item) {
  const type = item.media_type === "image" ? "photo" : "video";
  const owner = clean(item.username || item.owner?.username);
  const tags = [...new Set((item.tags ?? []).map(t=>clean(t).replace(/^#+/,"")).filter(Boolean))].slice(0,3);
  const seconds = Math.round(Number(item.duration_seconds));
  const length = seconds > 0 && Number.isFinite(seconds) ? Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0") : "";
  const by = owner ? "by @"+owner : "on "+BRAND;
  const explicit = [item.title,item.description].map(clean).find(t=>t && !/^(video|image|photo)\s*#?\d+$/i.test(t));
  const topic = tags.length ? shorten(tags.join(" · "),55) : type==="video"?"Video":"Photo";
  const title = explicit ? shorten(explicit,96) : [topic,owner&&"@"+owner,length,"#"+item.id].filter(Boolean).join(" · ");
  const date = item.created_at?.slice(0,10);
  const summary = [type==="video"?"Watch":"View",length, type, by].filter(Boolean).join(" ");
  const description = shorten([clean(item.description)||clean(item.title),summary+(date?" published "+date:"")+".",
    tags.length?"Topics include "+tags.join(", ")+".":""].filter(Boolean).join(" "),240);
  return {title,description};
}
