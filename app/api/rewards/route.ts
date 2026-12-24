import {NextRequest,NextResponse} from "next/server";
import {createHmac,randomUUID} from "node:crypto";
import {isIP} from "node:net";
import {runRewards,sessionRewards,ticket,viewer} from "@/lib/server/rewards";

const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export async function POST(req:NextRequest){
 if(req.headers.get("origin")!=="https://"+req.headers.get("host") && !(process.env.NODE_ENV==="development"&&req.headers.get("origin")===req.nextUrl.origin)||!req.headers.get("content-type")?.startsWith("application/json"))return reply({},403);
 try{
  const {op,...p}=await req.json();
  if(op==="styles"){
   const users=Array.isArray(p.users)?p.users.filter((u:unknown)=>typeof u==="string"&&u.length<=40).slice(0,60):[];
   return reply(await runRewards("styles",null,{users}));
  }
  if(op==="session")return reply(await sessionRewards());
  if(op==="visit"){
    if(!req.cookies.has(ticket))return reply({});
    await sessionRewards(true);return reply({});
  }
  if(op==="forget"){
   const token=req.cookies.get(ticket)?.value;
   await runRewards("forget",(await viewer())?.id??null,{token:token&&uuid.test(token)?token:null});
   const res=reply({});res.cookies.delete(ticket);return res;
  }
  const user=await viewer();
  const id=user?.id??null;
  if(op==="begin"){
   if(id||!/^([a-f0-9]{16})$/.test(p.code)||req.cookies.has(ticket)||/bot|crawler|spider|headless|curl|preview|scrapy/i.test(req.headers.get("user-agent")||"bot"))return reply({});
   const ip=req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim();
   if(!ip||!isIP(ip))return reply({});
   const token=randomUUID();
   const network=createHmac("sha256",process.env.SUPABASE_SECRET_KEY!).update("rewards/network/"+ip).digest("hex");
   const result=await runRewards("begin",null,{code:p.code,network,token,owner:req.cookies.get("gg_owner")?.value});
   const res=reply(result);
   if(result.started)res.cookies.set(ticket,token,{httpOnly:true,sameSite:"lax",secure:true,path:"/",maxAge:30*86400});
   return res;
  }
  if(op==="board")return reply(await runRewards("board",id,{period:p.period,metric:p.metric}));
  if(!id)return reply({error:"Sign in to use rewards."},401);
  if(op==="wallet")return reply(await runRewards("wallet",id,{offset:Math.max(0,Number(p.offset)||0)}));
  if(op==="settings"&&(typeof p.sharing==="boolean"||typeof p.listed==="boolean"))
    return reply(await runRewards("settings",id,{sharing:typeof p.sharing==="boolean"?p.sharing:undefined,listed:typeof p.listed==="boolean"?p.listed:undefined}));
  if(op==="open"&&uuid.test(p.id))return reply(await runRewards(op,id,{id:p.id}));
  if(op==="equip"&&typeof p.sku==="string")return reply(await runRewards(op,id,{sku:p.sku}));
  if(op==="buy"&&uuid.test(p.request)&&typeof p.sku==="string"&&typeof p.to==="string"&&p.to.length<=40&&typeof p.note==="string"&&p.note.length<=200){
    return reply(await runRewards(op,id,{sku:p.sku,request:p.request,to:p.to,note:p.note.trim()}));
  }
  return reply({error:"Invalid request"},400);
 }catch(e){
  const msg=e instanceof Error?e.message:"";
  if(["Recipient unavailable","Insufficient coins","Already owned","Item unavailable","Not owned"].includes(msg))return reply({error:msg},409);
  return reply({error:"Rewards are temporarily unavailable."},503);
 }
}
export async function GET(req:NextRequest){
 const key=process.env.CRON_SECRET;
 if(!key||key.length<20||req.headers.get("authorization")!=="Bearer "+key)return reply({},401);
 return reply(await runRewards("settle",null));
}
