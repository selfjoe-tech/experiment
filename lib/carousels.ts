export const MAX_CAROUSEL_ITEMS=10;
export const MAX_CAROUSEL_BYTES=300*1024*1024;
export const MEDIA_MIME:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/avif":"avif","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"};
export type CarouselItem={type:"image"|"video";src:string};
export function parseCarouselItems(value:unknown):CarouselItem[]{
 if(!Array.isArray(value)||value.length<2||value.length>MAX_CAROUSEL_ITEMS)return [];
 const output:CarouselItem[]=[];
 for(const item of value){
  if(!item||!["image","video"].includes(item.type)||typeof item.src!=="string")return [];
  try{const u=new URL(item.src);if(u.origin!=="https://media.goongram.com"||u.username||u.password||u.search||u.hash||!u.pathname.startsWith(item.type==="video"?"/videos/":"/images/"))return [];}catch{return [];}
  if(output.some(row=>row.src===item.src))return [];
  output.push({type:item.type,src:item.src});
 }
 return output;
}
export function validateSelection(files:readonly {size:number;type:string}[]):string|null{
 if(!files.length||files.length>MAX_CAROUSEL_ITEMS)return "Select 1–10 photos or videos.";
 if(files.some(f=>!Object.prototype.hasOwnProperty.call(MEDIA_MIME,f.type)||!Number.isSafeInteger(f.size)||f.size<1))return "Choose supported photos or videos only.";
 if(files.some(f=>f.size>(f.type.startsWith("video/")?100:20)*1024*1024))return "Videos must be at most 100 MB and photos at most 20 MB.";
 if(files.reduce((sum,f)=>sum+f.size,0)>MAX_CAROUSEL_BYTES)return "A post may contain at most 300 MB in total.";
 return null;
}
