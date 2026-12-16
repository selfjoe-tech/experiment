import {validateSelection} from "./carousels.ts";
export function moveSelection<T>(items:readonly T[],from:number,to:number):T[]{
 const next=[...items];
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=next.length||to>=next.length||from===to)return next;
 const [item]=next.splice(from,1);next.splice(to,0,item);return next;
}
export function appendSelection<T extends {type:string;size:number}>(current:readonly T[],added:readonly T[]):{files:T[];error:string|null}{
 if(!added.length)return {files:[...current],error:null};
 const merged=[...current,...added],error=validateSelection(merged);
 return {files:error?[...current]:merged,error};
}
