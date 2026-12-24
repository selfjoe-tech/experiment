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
export function caption(value?:string|null) {
 const text=clean(value).replace(/(?:https?:\/\/|www\.)\S+|\b(?:x\.com|twitter\.com|t\.co|redgifs\.com)\/\S+/gi," ")
  .replace(/\b(?:source|original|via)\s*:?\s*$/i,"").replace(/^[\s|:–-]+|[\s|:–-]+$/g,"").replace(/\s+/g," ");
 return /^(?:video|image|photo|post|clip|untitled|imported video)(?:\s*#?\d+)?$/i.test(text)?"":text;
}
export function mediaCopy(item: Item) {
 const type=item.media_type==="image"?"photo":"video";
 const creator=clean(item.username||item.owner?.username);
 const by=creator?"by @"+creator:"on Goongram";
 const tags=[...new Set((item.tags||[]).map(t=>caption(t).replace(/^#+/,"").replace(/[_-]+/g," ")).filter(Boolean))].slice(0,3);
 const seconds=Math.round(Number(item.duration_seconds));
 const duration=seconds>0&&Number.isFinite(seconds)?Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0"):"";
 const date=item.created_at?.slice(0,10);
 const published=item.created_at?.slice(0,16).replace("T"," ");
 const copy=caption(item.description);
 const heading=caption(item.title);
 const topic=tags.length?shorten(tags.join(", "),48):"";
 const base=topic?topic[0].toUpperCase()+topic.slice(1)+" "+type:type==="video"?"Video":"Photo";
 const title=heading||copy?shorten(heading||copy,96):shorten(base+" "+by,68)+" · "+([duration,published].filter(Boolean).join(" · ")||"Post "+item.id);
 const summary=(type==="video"?"Watch this "+(duration?duration+" ":""):"View this ")+type+" "+by+(date?" from "+date:"")+".";
 const description=shorten([copy||heading,summary,topic?"Explore more posts tagged "+topic+".":""].filter(Boolean).join(" "),240);
 return {title,description};
}
