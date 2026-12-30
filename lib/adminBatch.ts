import {slugify,toTitleCase} from "@/lib/utils/text";
import {validateSelection} from "@/lib/carousels";

export const audiences = ["straight","gay","trans","bisexual","lesbian","animated"];
export type Publisher = {id:string; username:string; enabled:boolean};
export type Asset = {type:string; size:number; duration:number|null; caption:string};
export type Draft = {story?:boolean; owner:string; audience:string; tags:string; description:string; files:Asset[]};
export function tagsFor(raw:string) {
  return [...new Map(raw.split(/[,\n]/).map(x=>toTitleCase(x.trim().replace(/^#+/,"")))
    .filter(Boolean).map(label=>[slugify(label),label] as const)).values()];
}
export function batchError(posts:Draft[]){
  if(!Array.isArray(posts)||!posts.length||posts.length>20) return "Choose 1–20 files.";
  let count=0;
  for(const [i,p] of posts.entries()){
    const prefix="Post "+(i+1)+" · ";
    if(!p||typeof p.owner!=="string"||!p.owner||!audiences.includes(p.audience)) return prefix+"Choose an account and audience.";
    if(typeof p.description!=="string"||p.description.length>5000||typeof p.tags!=="string"||p.tags.length>1000)
      return prefix+"Check the details and tags.";
    if ((p.story!==undefined&&typeof p.story!=="boolean")||!!p.story!==!!posts[0].story)
      return "Publish stories separately from posts.";
    if(p.story&&(!Array.isArray(p.files)||p.files.length!==1||p.description.length>500))
      return prefix+"Choose one story file with a caption of at most 500 characters.";
    const labels=tagsFor(p.tags);
    if(!p.story&&(labels.length<3||labels.length>10||labels.some(t=>!slugify(t)||t.length>80)))
      return prefix+"Enter 3–10 different tags, up to 80 characters each.";
    if(!Array.isArray(p.files)||p.files.some(f=>!f||typeof f.type!=="string"||typeof f.caption!=="string"||
        f.caption.length>500||!(f.duration===null || (Number.isFinite(f.duration)&&f.duration>=0))))
      return prefix+"Check the selected files.";
    const error=validateSelection(p.files);
    if(error) return prefix+error;
    count+=p.files.length;
  }
  return count>20?"Upload at most 20 files per batch.":null;
}

