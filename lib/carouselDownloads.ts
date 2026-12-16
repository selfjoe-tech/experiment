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
