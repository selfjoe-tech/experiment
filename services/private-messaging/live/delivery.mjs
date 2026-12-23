// Runs on the isolated Messages origin. No parent commands, message data or key export.
import {client,messagingSession} from "./session.mjs";
import {loadLocalDevice} from "../device-store.mjs";

import {historySync} from "../history-sync.mjs";
import {startDelivery,retryStartup} from "../delivery-runner.mjs";

async function start(){
 const token=location.hash.slice(1);
 const historyOnly=token.endsWith(".history");
 const expected=historyOnly?token.slice(0,-8):token;
 if(window.parent===window||!expected)return;
 const {data:{user},error:authError}=await client.auth.getUser();
 if(authError||!user)throw Error("Session unavailable");
 if(user.is_anonymous||user.id!==expected)return;
 const account=user.id;
 if(!await loadLocalDevice(account)){
   if(historyOnly)return;
   // Only bootstrap an account's first device in the background.
   const {data,error}=await client.rpc("dm_devices_v1",{action:"list",args:{account}});
   if(error||!Array.isArray(data))throw Error("Device list unavailable");
   if(data.some(r=>!r.revoked_at))return;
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
 const worker=startDelivery({api,store:trust,sync,active,deliverPending:!historyOnly});
 let channel;
 client.auth.onAuthStateChange((_,session)=>{
   if(session?.user?.id!==account){
     stopped=true;worker.stop();
     if(channel)void client.removeChannel(channel);
   }
 });
 // Timers remain active if realtime is unavailable.
 try{
   await client.realtime.setAuth();
   if(!active())return;
   channel=client.channel("dm-account:"+account,{config:{private:true}})
    .on("broadcast",{event:"delivery-needed"},worker.wake).subscribe();
 }catch{}
}
retryStartup(start);
