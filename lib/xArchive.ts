export type ArchivePost = {id:string; caption:string; files:File[]; repostUrl?:string};

export function bookmarkLinks(input:string) {
  const ids = new Set<string>();
  for (const match of input.matchAll(/https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/(?:[\w]+|i\/web)\/status\/(\d{1,20})\b/gi)) ids.add(match[1]);
  return Array.from(ids,id=>"https://x.com/i/status/"+id);
}

export async function readArchive(files:File[]) {
  const media = new Map<string, File[]>();
  const parts:File[] = [];
  const posts = new Map<string,ArchivePost>();
  let skipped = 0;
  for (const file of files) {
    const path=file.webkitRelativePath;
    if (/(?:^|\/)data\/tweets?(?:-part\d+)?\.js$/i.test(path)) parts.push(file);
    const id=path.match(/(?:^|\/)data\/tweets?_media\/(\d+)-[^/]+\.(?:jpg|jpeg|png|webp|gif|mp4|mov|webm)$/i)?.[1];
    if (!id) continue;
    const group=media.get(id) ?? [];
    group.push(file);
    media.set(id,group);
  }
  if (!parts.length) throw Error("Choose the extracted archive folder containing data/tweets.js.");
  for (const part of parts) {
    if (part.size>128*1024*1024) throw Error("Post index exceeds the 128 MB browser limit.");
    // X wraps JSON in an assignment. Never execute archive scripts.
    const raw=(await part.text()).trim().replace(/^window\.YTD\.tweets?\.part\d+\s*=\s*/,"").replace(/;$/,"");
    const entries=JSON.parse(raw);
    if (!Array.isArray(entries)) throw Error("Unexpected X post index.");
    for (const row of entries) {
      const post=row?.tweet;
      const id=String(post?.id_str??post?.id??"");
      if (!post || posts.has(id) || !/^\d+$/.test(id)) continue;
      const caption=String(post.full_text??post.text??"");
      const original=post.retweeted_status;
      const attached=original?.extended_entities?.media??post.extended_entities?.media??original?.entities?.media??post.entities?.media;
      const items=Array.isArray(attached)?attached:[];
      const source=items.find(m=>m?.source_status_id_str && m.source_status_id_str!==id);
      const reference=Array.isArray(post.referenced_tweets)?post.referenced_tweets.find((r:{type:string})=>r?.type==="retweeted"):null;
      const rawId=original?.id_str??original?.id??post.retweeted_status_id_str??reference?.id??source?.source_status_id_str;
      const sourceId=typeof rawId==="string" && /^\d{1,20}$/.test(rawId)?rawId:id;
      const repost=!!(original||reference||rawId||/^RT @/i.test(caption));
      if (!items.length&&!repost) continue;
      const pool=media.get(id)??media.get(sourceId)??[];
      const ordered:File[]=[];
      for(const item of items){
        if(!item) break;
        const video=item?.type==="video"||item?.type==="animated_gif";
        const candidates=pool.filter(f=>!ordered.includes(f)&&f.type.startsWith(video?"video/":"image/"));
        const urls=video?(item.video_info?.variants??[]).map((v:{url:string})=>v.url):[item?.media_url_https,item?.media_url];
        const match=candidates.find(f=>urls.some((u:unknown)=>typeof u==="string" && u.split("?")[0].endsWith("/"+f.name.slice(f.name.indexOf("-")+1))));
        const file=match??(candidates.length===1&&items.length===1?candidates[0]:undefined);
        if(!file)break;
        ordered.push(file);
      }
      if(repost){
        posts.set(id,{id,caption,files:ordered.length===items.length?ordered:[],repostUrl:"https://x.com/i/status/"+sourceId});
        continue;
      }
      if(ordered.length!==items.length){skipped++;continue;}
      posts.set(id,{id,files:ordered,caption:caption.replace(/\s*https:\/\/t\.co\/\w+\s*$/,link=>items.some(m=>m.url===link.trim())?"":link)});
    }
  }
  return {posts:[...posts.values()],skipped};
}

// Parse saved pages as text only. Never mount HTML or execute exported JS.
export function exportedBookmarks(raw:string){
  const found=new Set<string>();
  const add=(id:string)=>{if(/^\d{1,20}$/.test(id))found.add("https://x.com/i/status/"+id);};
  if(/^\s*(?:<!doctype|<html|<a\s)/i.test(raw)){
    for(const match of raw.matchAll(/<a\b[^>]*?\bhref=["'](?:https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com)?\/(?:\w+|i\/web)\/status\/(\d{1,20})\b/gi))add(match[1]);
  }else{
    for(const url of bookmarkLinks(raw.replace(/\\\//g,"/")))found.add(url);
    for(const match of raw.matchAll(/"(?:tweetId|tweet_id|postId|post_id)"\s*:\s*"?(\d{1,20})\b/g)){
      add(match[1]);
    }
    const lines=raw.split(/\r?\n/);
    const col=lines[0].split(",").findIndex(s=>/^"?(tweet|post)[ _-]?id"?$/i.test(s.trim()));
    if(col>=0)for(const line of lines.slice(1))add((line.split(",")[col]??"").trim().replace(/^"|"$/g,""));
  }
  return [...found];
}

export async function importBookmarkFiles(files:File[]){
  const links=new Set<string>();
  for(const file of files){
    if(file.size>32*1024*1024)throw Error("Choose bookmark files under 32 MB each.");
    for(const link of exportedBookmarks(await file.text()))links.add(link);
  }
  return [...links];
}
