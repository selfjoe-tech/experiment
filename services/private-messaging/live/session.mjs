import {createBrowserClient} from "@supabase/ssr";
import {inspectPublicDevice} from "../crypto.mjs";
import {loadLocalDevice,enrollLocalDevice} from "../device-store.mjs";
import {createInboxClient} from "../inbox-client.mjs";
import {trustStore} from "../trust-store.mjs";
const SUPABASE_URL="https://tkplsmxyouexyirhkqlf.supabase.co";
export const client=createBrowserClient(SUPABASE_URL,__DM_PUBLIC_KEY__,{cookieOptions:{path:"/",sameSite:"lax",secure:true,...(location.hostname==="messages.goongram.com"?{domain:"goongram.com"}:{})},auth:{detectSessionInUrl:false}});

export async function messagingSession(account,{existingOnly=false}={}){
 const trust=trustStore(account);
 let local=await loadLocalDevice(account);
 if(!local){
   if(existingOnly)throw Error("This browser is not enrolled");
   try{local=await enrollLocalDevice(account);}
   catch(error){local=await loadLocalDevice(account);if(!local)throw error;}
 }
 await trust.pinLocal(local);
 const api=createInboxClient({
   client,account,local,getPinnedFingerprint:trust.getPinnedFingerprint,
   rememberFirstSeenDevice:async raw=>{
     const device=await inspectPublicDevice(raw);
     if(device.fingerprint!==raw.fingerprint)throw Error("Invalid device");
     await trust.pin(device,device.fingerprint);
     return device.fingerprint;
   }
 });
 if(!existingOnly)await api.register();
 return {local,trust,api};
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
