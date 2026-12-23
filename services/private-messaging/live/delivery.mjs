// Runs on the isolated Messages origin. No parent commands, message data or key export.
import {client,messagingSession} from "./session.mjs";
import {loadLocalDevice} from "../device-store.mjs";

import {historySync,startDelivery} from "../history-sync.mjs";

async function start(){
 const token=location.hash.slice(1);
 const historyOnly=token.endsWith(".history");
 const expected=historyOnly?token.slice(0,-8):token;
 if(window.parent===window||!expected)return;
 const {data:{user}}=await client.auth.getUser();
 if(!user||user.is_anonymous||user.id!==expected)return;
 const account=user.id;
 if(!await loadLocalDevice(account)){
   if(historyOnly)return;
   // Only bootstrap an account's first device in the background.
   const {data,error}=await client.rpc("dm_devices_v1",{action:"list",args:{account}});
   if(error||!Array.isArray(data)||data.some(r=>!r.revoked_at))return;
 }
 const {api,trust,local}=await messagingSession(account,{existingOnly:historyOnly});
 let stopped=false;
 const active=()=>!stopped;
 const rpc=async(name,args)=>{
   const {data,error}=await client.rpc(name,args);
   if(error)throw Error("Sync unavailable");
   return data;
 };
 const directory=id=>rpc("dm_devices_v1",{action:"list",args:{account:id}});
 const sync=historySync({owner:account,source:local,store:trust,api,directory,rpc,active});
 const stop=startDelivery({api,store:trust,sync,active,deliverPending:!historyOnly});
 client.auth.onAuthStateChange((_,session)=>{
   if(session?.user?.id!==account){
     stopped=true;stop();
   }
 });
}
start().catch(()=>{});
