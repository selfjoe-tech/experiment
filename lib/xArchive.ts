export type ArchivePost = {id:string; caption:string; files:File[]};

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
      const items=post.extended_entities?.media??post.entities?.media;
      if (!Array.isArray(items)||!items.length) continue;
      if (/^RT @/.test(caption)||post.retweeted_status || items.some(m=>m?.source_status_id_str && m.source_status_id_str!==id)) {
        skipped++;
        continue;
      }
      const pool=media.get(id)??[];
      const ordered:File[]=[];
      for(const item of items){
        const video=item?.type==="video"||item?.type==="animated_gif";
        const candidates=pool.filter(f=>!ordered.includes(f)&&f.type.startsWith(video?"video/":"image/"));
        const urls=video?(item.video_info?.variants??[]).map((v:{url:string})=>v.url):[item?.media_url_https,item?.media_url];
        const match=candidates.find(f=>urls.some((u:unknown)=>typeof u==="string" && u.split("?")[0].endsWith("/"+f.name.slice(id.length+1))));
        const file=match??(candidates.length===1&&items.length===1?candidates[0]:undefined);
        if(!file)break;
        ordered.push(file);
      }
      if(ordered.length!==items.length){skipped++;continue;}
      posts.set(id,{id,files:ordered,caption:caption.replace(/\s*https:\/\/t\.co\/\w+\s*$/,link=>items.some(m=>m.url===link.trim())?"":link)});
    }
  }
  return {posts:[...posts.values()],skipped};
}
