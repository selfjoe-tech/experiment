import {createBrowserClient} from "@supabase/ssr";
import {inspectPublicDevice} from "../crypto.mjs";
import {loadLocalDevice} from "../device-store.mjs";
import {createInboxClient} from "../inbox-client.mjs";
import {accountAccess} from "../account-access.mjs";
import {trustStore,sessionRevisions} from "../trust-store.mjs";
const SUPABASE_URL="https://tkplsmxyouexyirhkqlf.supabase.co";
export const client=createBrowserClient(SUPABASE_URL,__DM_PUBLIC_KEY__,{cookieOptions:{path:"/",sameSite:"lax",secure:true,...(location.hostname==="messages.goongram.com"?{domain:"goongram.com"}:{})},auth:{detectSessionInUrl:false}});

export async function messagingSession(account,{existingOnly=false}={}){
 // Start account messaging immediately. Even a slow IndexedDB open can
 // still recover old messages later, without holding up sends or account reads.
 let closed=false;
 const active=()=>!closed;
 const trust=sessionRevisions();
 const access=accountAccess({account,client,active});
 const api=createInboxClient({client,account,accountAccess:access});
 let oldAccess=null;
 const recovery=loadLocalDevice(account).then(local=>{
   if(!local||closed)return null;
   const legacy=trustStore(account);
   oldAccess=accountAccess({account,client,legacy,active});
   const reader=createInboxClient({
    client,account,local,accountAccess:oldAccess,getPinnedFingerprint:legacy.getPinnedFingerprint,
    rememberFirstSeenDevice:async raw=>{
      const device=await inspectPublicDevice(raw);
      if(device.fingerprint!==raw.fingerprint)throw Error("Invalid device");
      await legacy.pin(device,device.fingerprint);
      return device.fingerprint;
    }
   });
   // Only reads ever need legacy access. All new sends use account access.
   api.fetch=reader.fetch;
   api.preview=reader.preview;
   return reader;
 }).catch(()=>null);
 const reader=existingOnly?await recovery:null;
 if(existingOnly&&!reader)return null;
 const close=()=>{closed=true;access.clear();oldAccess?.clear();};
 return {trust,api:reader??api,close,recovery};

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
