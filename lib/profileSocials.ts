export const socials = [
  {key:"x",label:"X",base:"x.com/",color:"#fff",alternate:"twitter.com"},
  {key:"instagram",label:"Instagram",base:"instagram.com/",color:"#ff5897",alternate:""},
  {key:"facebook",label:"Facebook",base:"facebook.com/",color:"#4590ff",alternate:""},
  {key:"snapchat",label:"Snapchat",base:"snapchat.com/add/",color:"#fffc00",alternate:""},
  {key:"tiktok",label:"TikTok",base:"tiktok.com/@",color:"#fff",alternate:""},
  {key:"youtube",label:"YouTube",base:"youtube.com/@",color:"#ff3648",alternate:""},
  {key:"telegram",label:"Telegram",base:"t.me/",color:"#36b5f5",alternate:"telegram.me"},
  {key:"threads",label:"Threads",base:"threads.net/@",color:"#fff",alternate:"threads.com"},
  {key:"reddit",label:"Reddit",base:"reddit.com/user/",color:"#ff6028",alternate:""},
  {key:"discord",label:"Discord",base:"discord.gg/",color:"#8491ff",alternate:"discord.com"},
] as const;

export function socialUrl(key:string,input:string):string {
  const site=socials.find(s=>s.key===key);
  const raw=input.trim();
  if(!site||!raw||raw.length>2048||/[\s\\]/.test(raw))return "";
  const domains=[site.base.split("/")[0],site.alternate].filter(Boolean);
  const handle=raw.replace(/^@/,"");
  const isHandle=/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/i.test(handle)
    && !domains.includes(handle.toLowerCase());
  try {
    const url=new URL(isHandle?"https://"+site.base+handle:/^https?:\/\//i.test(raw)?raw:"https://"+raw);
    const host=url.hostname.replace(/^(www|m|mobile)\./,"");
    if(!domains.includes(host)||url.username||url.password||url.port||url.pathname==="/")return "";
    if(key==="discord"&&host==="discord.com"&&!/^\/(invite|users)\/[^/]+/.test(url.pathname))return "";
    if(/^\/(l\.php|redirect|away|intent)(\/|$)/i.test(url.pathname))return "";
    url.protocol="https:";
    return url.href;
  }catch{return "";}
}

// Website links are independent of the social and verification provider lists.
// Validate on display too, since a profile can have older or directly stored data.
export function websiteUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const raw = value.trim();
  if (!raw || raw.length > 2048 || /[\s\\\p{Cc}]/u.test(raw)) return "";
  const address = raw.replace(/^https?:\/\//i, "");
  if (!address || /^[/?#]/.test(address) || address.split(/[/?#]/, 1)[0].includes("@")) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
    const labels = url.hostname.split(".");
    if (url.username || url.password || url.href.length > 2048 || url.hostname.length > 253 ||
        labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
      return "";
    }
    return url.href;
  } catch {
    return "";
  }
}
