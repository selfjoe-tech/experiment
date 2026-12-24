// Match public.gg_video_public_id for feeds that already have the caption and tags.
type Fields={description?:string|null;tags?:string[]|null;hashtags?:string[]|null;public_video_id?:string|null};
function part(text:string,length:number){
 return text.replace(/(?:https?:\/\/|www\.)\S+/gi,"").replace(/[^a-zA-Z0-9]+/g,"-")
  .toLowerCase().slice(0,length).replace(/^-|-$/g,"");
}
export function videoPath(id:number|string,video:Fields){
 if(video.public_video_id)return "/watch/"+video.public_video_id;
 const caption=part(video.description||"",56);
 const tags=part((video.tags||video.hashtags||[]).join(" "),72);
 return "/watch/"+([caption,tags].filter(Boolean).join("-")||"video")+"-"+id;
}
export function watchKey(segment:string){
 if(segment.length>150||!/^(?:[a-z0-9]+-)*[1-9][0-9]*$/.test(segment))return null;
 const id=Number(segment.slice(segment.lastIndexOf("-")+1));
 return Number.isSafeInteger(id)?id:null;
}
