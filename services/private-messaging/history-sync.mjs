import {copyHistory,inspectPublicDevice} from "./crypto.mjs";

// Only called on rows the inbox has already authenticated and decrypted.
function addressedTo(row, fingerprint){
 const segment=atob(row.envelope).split(".")[1];
 const packet=JSON.parse(atob(segment.replace(/-/g,"+").replace(/_/g,"/")));
 return packet.recipients.some(r=>r.header?.kid===fingerprint);
}

export function historySync({owner,source,store,api,directory,rpc,active}){
 const completed=new Set();
 let running=false,nextCheck=0;
 return async function sync(){
  if(running||!active()||Date.now()<nextCheck)return;
  running=true;
  nextCheck=Date.now()+30000;
  try{
   const devices=(await directory(owner)).filter(r=>!r.revoked_at&&r.device.account===owner);
   const self=source.publicDevice;
   if(!devices.some(r=>r.device.fingerprint===self.fingerprint&&r.device.device===self.device))return;
   for(const entry of devices){
    if(!active())return;
    if(entry.device.device===self.device||completed.has(entry.device.fingerprint))continue;
    const device=await inspectPublicDevice(entry.device);
    if(device.fingerprint!==entry.device.fingerprint)continue;
    // Same first-use and changed-key checks as sending a new message.
    await store.pin(device,device.fingerprint);
    const target={device,expectedFingerprint:device.fingerprint};
    for(const chat of await api.inbox()){
     if(!["accepted","pending"].includes(chat.status))continue;
     let before;
     while(active()){
      const page=await api.fetch(chat,before);
      if(!page.length)break;
      const missing=page.filter(row=>row.body&&!row.unsent_at&&!row.locked&&!addressedTo(row,device.fingerprint));
      if(missing.length){
       const existing=await rpc("dm_history_sync_v1",{target_id:device.device,ids:missing.map(r=>r.id)});
       const pending=missing.filter(row=>!existing.some(c=>c.id===row.id));
       for(let i=0;i<pending.length;i+=20){
        if(!active())return;
        const copies=[];
        for(const row of pending.slice(i,i+20)){
         await store.checkRevision(row);
         copies.push({source:self.device,message_id:row.id,revision:row.version,packet:await copyHistory({local:source,target,row})});
        }
        if(!active())return;
        const written=await rpc("dm_history_sync_v1",{target_id:device.device,copies});
        if(written!==copies.length)return;
       }
      }
      const cursor=page.at(-1).seq;
      if(cursor==null||cursor===before)break;
      before=cursor;
     }
    }
    if(active())completed.add(device.fingerprint);
   }
  }finally{running=false;}
 };
}
