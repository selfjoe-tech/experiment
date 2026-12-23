import {copyHistory,inspectPublicDevice} from "./crypto.mjs";

// Only called on rows the inbox has already authenticated and decrypted.
function addressedTo(row, fingerprint){
 const segment=atob(row.envelope).split(".")[1];
 const packet=JSON.parse(atob(segment.replace(/-/g,"+").replace(/_/g,"/")));
 return packet.recipients.some(r=>r.header?.kid===fingerprint);
}

export function historySync({owner,source,store,api,directory,rpc,active}){
 const completed=new Map();
 let running=false,nextCheck=0;
 return async function sync({force=false}={}){
  if(running||!active()||(!force&&Date.now()<nextCheck))return;
  running=true;
  nextCheck=Date.now()+30000;
  let retry=false;
  try{
   const devices=(await directory(owner)).filter(r=>!r.revoked_at&&r.device.account===owner);
   const self=source.publicDevice;
   if(!devices.some(r=>r.device.fingerprint===self.fingerprint&&r.device.device===self.device))return;
   const targets=[];
   for(const entry of devices){
    if(!active())return;
    if(entry.device.device===self.device)continue;
    try{
     const device=await inspectPublicDevice(entry.device);
     if(device.fingerprint!==entry.device.fingerprint)continue;
     await store.pin(device,device.fingerprint);
     targets.push({device,expectedFingerprint:device.fingerprint});
    }catch{retry=true;} // A changed pin must never receive a copy.
   }
   if(!targets.length||!active())return;
   const targetSet=targets.map(t=>t.expectedFingerprint).sort().join(",");
   for(const chat of await api.inbox()){
    if(!active())return;
    if(!["accepted","pending"].includes(chat.status))continue;
    const stamp=[targetSet,chat.last_seq,chat.preview_message?.version].join(":");
    const cached=completed.get(chat.id);
    if(!force&&cached?.stamp===stamp&&cached.until>Date.now())continue;
    let complete=true;
    try{
     let before;
     while(active()){
      const page=await api.fetch(chat,before);
      if(!page.length)break;
      // Never permanently mark a chat synced if a source was itself waiting.
      if(page.some(r=>r.locked&&!r.unsent_at&&!r.delivery_pending))complete=false;
      const readable=page.filter(r=>r.body&&!r.unsent_at&&!r.locked&&!r.delivery_pending);
      for(const target of targets){
       if(!active())return;
       const {device}=target;
       try{
        const missing=readable.filter(row=>!addressedTo(row,device.fingerprint));
        if(!missing.length)continue;
        const existing=await rpc("dm_history_sync_v1",{target_id:device.device,ids:missing.map(r=>r.id)});
        const pending=missing.filter(row=>!existing.some(c=>c.id===row.id));
        for(let i=0;i<pending.length;i+=20){
         const copies=[];
         for(const row of pending.slice(i,i+20)){
          if(!active())return;
          try{
           await store.checkRevision(row);
           copies.push({source:self.device,message_id:row.id,revision:row.version,packet:await copyHistory({local:source,target,row})});
          }catch{complete=false;}
         }
         if(!active())return;
         if(!copies.length)continue;
         const written=await rpc("dm_history_sync_v1",{target_id:device.device,copies});
         if(written!==copies.length)complete=false;
        }
       }catch{complete=false;}
      }
      const cursor=page.at(-1).seq;
      if(page.length<100||cursor==null||cursor===before)break;
      before=cursor;
     }
    }catch{complete=false;}
    if(!active())return;
    if(complete)completed.set(chat.id,{stamp,until:Date.now()+300000});
    else{completed.delete(chat.id);retry=true;}
   }
   return {retry};
  }finally{running=false;}
 };
}

// Run independently of rendering and foreground chat refreshes. Browsers may
// suspend timers, so resume on reconnect, focus and back/forward restoration.
export function startDelivery({api,store,sync,active,deliverPending=true}){
 let stopped=false,soonest=0;
 const live=()=>!stopped&&active();
 const check=row=>store.checkRevision(row);
 const tick=()=>{
  if(!live()||Date.now()<soonest)return;
  soonest=Date.now()+5000;
  void sync().catch(()=>{});
  void api.redeliver(check,live).catch(()=>{});
  if(deliverPending)void api.deliverPending(check,live).catch(()=>{});
 };
 const events=["online","pageshow","focus"];
 const timer=setInterval(tick,20000);
 for(const event of events)window.addEventListener(event,tick);
 document.addEventListener("visibilitychange",tick);
 tick();
 return ()=>{
  stopped=true;clearInterval(timer);
  for(const event of events)window.removeEventListener(event,tick);
  document.removeEventListener("visibilitychange",tick);
 };
}
