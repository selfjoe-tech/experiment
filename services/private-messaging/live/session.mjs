import {createBrowserClient} from "@supabase/ssr";
import {inspectPublicDevice} from "../crypto.mjs";
import {loadLocalDevice} from "../device-store.mjs";
import {createInboxClient} from "../inbox-client.mjs";
import {accountAccess} from "../account-access.mjs";
import {trustStore,sessionRevisions} from "../trust-store.mjs";
const SUPABASE_URL="https://tkplsmxyouexyirhkqlf.supabase.co";
export const client=createBrowserClient(SUPABASE_URL,__DM_PUBLIC_KEY__,{cookieOptions:{path:"/",sameSite:"lax",secure:true,...(location.hostname==="messages.goongram.com"?{domain:"goongram.com"}:{})},auth:{detectSessionInUrl:false}});

export async function messagingSession(account,{existingOnly=false}={}){
 // Local storage is optional and used only to recover pre-upgrade messages.
 const lookup=loadLocalDevice(account).catch(()=>null);
 // A stalled legacy storage request must never hold up a new conversation.
 let timer;
 const local=existingOnly?await lookup:await Promise.race([
  lookup,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1200);})
 ]).finally(()=>clearTimeout(timer));
 if(existingOnly&&!local)return null;
 const legacy=local?trustStore(account):null;
 const trust=sessionRevisions();
 let closed=false;
 const active=()=>!closed;
 const access=accountAccess({account,client,legacy,active});
 const api=createInboxClient({
   client,account,local,accountAccess:access,getPinnedFingerprint:legacy?.getPinnedFingerprint,
   rememberFirstSeenDevice:async raw=>{
     const device=await inspectPublicDevice(raw);
     if(device.fingerprint!==raw.fingerprint)throw Error("Invalid device");
     await legacy.pin(device,device.fingerprint);
     return device.fingerprint;
   }
 });
 const close=()=>{closed=true;access.clear();};
 return {local,trust,api,close};
}

export async function storyReference(id,viewer,owner,signal){
 const result=await fetch("https://www.goongram.com/api/stories?reference="+encodeURIComponent(id),
   {credentials:"include",cache:"no-store",signal});
 if(!result.ok)throw Error(result.status===404?"Story unavailable":"Unable to load story");
 const story=await result.json();
 if(story.id!==id||story.viewer!==viewer||story.owner!==owner||!(Date.parse(story.expires)>Date.now()))
   throw Error("Story unavailable");
 return story;
}
