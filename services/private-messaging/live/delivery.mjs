// Runs on the isolated Messages origin. No parent commands, message data or key export.
import {client,messagingSession} from "./session.mjs";
import {migrateHistory} from "../account-access.mjs";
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
 const session=await messagingSession(account,{existingOnly:true});
 if(!session)return;
 const {api,close}=session;
 let stopped=false;
 const active=()=>!stopped;
 const worker=startDelivery({sync:migrateHistory(api,active),active});
 let channel;
 client.auth.onAuthStateChange((_,session)=>{
   if(session?.user?.id!==account){
     stopped=true;worker.stop();close();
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
