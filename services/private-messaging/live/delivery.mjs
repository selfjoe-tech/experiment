// Runs on the isolated Messages origin. No parent commands, message data or key export.
import {client,messagingSession} from "./session.mjs";
import {loadLocalDevice} from "../device-store.mjs";

async function start(){
 const expected=location.hash.slice(1);
 if(window.parent===window||!expected)return;
 const {data:{user}}=await client.auth.getUser();
 if(!user||user.is_anonymous||user.id!==expected)return;
 const account=user.id;
 if(!await loadLocalDevice(account)){
   // Only bootstrap an account's first device in the background.
   const {data,error}=await client.rpc("dm_devices_v1",{action:"list",args:{account}});
   if(error||!Array.isArray(data)||data.some(r=>!r.revoked_at))return;
 }
 const {api,trust}=await messagingSession(account);
 let stopped=false;
 const active=()=>!stopped&&!document.hidden;
 const retry=()=>{if(active())void api.deliverPending(row=>trust.checkRevision(row),active).catch(()=>{});};
 const timer=setInterval(retry,30000);
 document.addEventListener("visibilitychange",retry);
 client.auth.onAuthStateChange((_,session)=>{
   if(session?.user?.id!==account){
     stopped=true;clearInterval(timer);document.removeEventListener("visibilitychange",retry);
   }
 });
 retry();
}
start().catch(()=>{});
