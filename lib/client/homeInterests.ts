"use client";
import { HOME_CONFIG,type Signal } from "@/lib/homeRanking";
const key=(viewer:string)=>"goongram:home-interest:v1:"+viewer;
export function readInterests(viewer:string|null):Signal[]{
 if(!viewer||typeof window==="undefined")return [];
 try{const x=JSON.parse(sessionStorage.getItem(key(viewer))||"[]");return Array.isArray(x)?x.filter(e=>e&&Number.isSafeInteger(e.id)&&(e.id>0||(e.kind==="search"&&typeof e.tag==="string"&&e.tag.length<=80))&&Number.isFinite(e.at)&&e.at>Date.now()-4*3600000&&e.at<=Date.now()+1000&&["watch","like","bookmark","open","comment","unlike","unbookmark","search"].includes(e.kind)).slice(0,HOME_CONFIG.maxSignals):[];}catch{return [];}
}
export function noteInterest(viewer:string|null,id:number,kind:Signal["kind"],seconds=0,ratio=0){
 if(!viewer||!Number.isSafeInteger(id)||id<=0||kind==="search")return;
 try{const rows=readInterests(viewer),group=(k:Signal["kind"])=>k==="unlike"?"like":k==="unbookmark"?"bookmark":k,match=(e:Signal)=>e.id===id&&group(e.kind)===group(kind),old=rows.find(match);
 const next:Signal={id,kind,at:Date.now()};if(kind==="watch"){next.seconds=Math.min(120,seconds+(old?.seconds||0));next.ratio=Math.min(1,Math.max(ratio,old?.ratio||0));}
 sessionStorage.setItem(key(viewer),JSON.stringify([next,...rows.filter(e=>!match(e))].slice(0,HOME_CONFIG.maxSignals)));}catch{}
}

export function noteSearchTag(viewer:string|null,tag:string){
 if(!viewer||!tag.trim()||tag.length>80)return;
 try{const rows=readInterests(viewer),label=tag.trim(),next:Signal={id:0,kind:"search",tag:label,at:Date.now()};sessionStorage.setItem(key(viewer),JSON.stringify([next,...rows.filter(e=>e.kind!=="search"||e.tag?.toLowerCase()!==label.toLowerCase())].slice(0,HOME_CONFIG.maxSignals)));}catch{}
}
