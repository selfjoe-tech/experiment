/** Use stable carousel indices, never infer item identity from its type. */
export function selectedCarouselIndices(indices:readonly number[],count:number):number[]{
 return [...new Set(indices.filter(i=>Number.isSafeInteger(i)&&i>=0&&i<count))].sort((a,b)=>a-b);
}
export function carouselDownloadName(id:number,index:number,type:"image"|"video",mime?:string){
 const ext=type==="video"?"mp4":mime==="image/jpeg"?"jpg":"png";
 return "goongram-"+id+"-item-"+(index+1)+"."+ext;
}
export function clampSeek(time:number,duration:number){
 return Number.isFinite(time)&&Number.isFinite(duration)&&duration>0?Math.max(0,Math.min(duration,time)):0;
}
export function formatPlaybackTime(seconds:number){
 const whole=Math.floor(Number.isFinite(seconds)?Math.max(0,seconds):0),h=Math.floor(whole/3600),m=Math.floor(whole/60)%60,s=String(whole%60).padStart(2,"0");
 return h?h+":"+String(m).padStart(2,"0")+":"+s:m+":"+s;
}

export const HOME_PREVIEW_SECONDS=30;
export function carouselPlaybackParams(item:unknown,start:unknown){
 const index=typeof item==="string"&&/^\d{1,3}$/.test(item)?Number(item):0;
 const seconds=typeof start==="string"&&/^\d{1,7}(?:\.\d{1,3})?$/.test(start)?Number(start):0;
 return {index:Math.min(9,index),seconds:Math.min(86400,seconds)};
}
export function carouselStartIndex(index:number,count:number){
 return Number.isSafeInteger(index)&&index>=0&&index<count?index:0;
}
export function carouselWatchHref(id:number,index:number,seconds:number){
 const item=carouselStartIndex(index,10);
 const time=Number.isFinite(seconds)?Math.max(0,Math.min(HOME_PREVIEW_SECONDS,seconds)):0;
 return "/carousel/"+id+"?item="+item+"&s="+Math.round(time*1000)/1000;
}
export function shouldStopHomePreview(time:number,duration:number){
 // An unknown or live duration must still respect the Home limit.
 return time >= HOME_PREVIEW_SECONDS && !(duration > 0 && duration <= HOME_PREVIEW_SECONDS);
}
