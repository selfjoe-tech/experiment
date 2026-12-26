// Closed-beta controller. Do not connect to the public preview or main-site DOM.
import {encryptOutbox,encryptMessage,decryptMessage,verifyDevice} from "./crypto.mjs";
import {uploadEncryptedPhoto,downloadEncryptedPhoto} from "./photo-storage.mjs";
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const check=(x,m)=>{if(!x)throw new Error(m);};
export function createInboxClient({client,account,local,accountAccess,getPinnedFingerprint,rememberFirstSeenDevice}){
 check(uuid(account)&&(accountAccess||(local?.publicDevice.account===account&&typeof getPinnedFingerprint==="function")),"Device unavailable");
 const rpc=async(name,args)=>{const r=await client.rpc(name,args);if(r.error)throw new Error("Messaging operation rejected");return r.data;};
 const action=(name,args={})=>rpc("dm_transport_v1",{action:name,args});
 const directory=(id)=>rpc("dm_devices_v1",{action:"list",args:{account:id}});
 const register=()=>rpc("dm_devices_v1",{action:"register",args:{device:local.publicDevice}});
 async function pins(peer){
  check(uuid(peer)&&peer!==account,"Invalid conversation participant");
  const rows=(await Promise.all([directory(account),directory(peer)])).flat().filter(r=>r.revoked_at==null);
  check(rows.every(r=>[account,peer].includes(r.device.account)),"Unexpected device");
  check(rows.some(r=>r.device.fingerprint===local.publicDevice.fingerprint),"Local device inactive");
  const result=[];
  for(const row of rows){
   const expectedFingerprint=await getPinnedFingerprint(row.device.account,row.device.device) || (rememberFirstSeenDevice?await rememberFirstSeenDevice(row.device):null);
   check(expectedFingerprint,"Verify all active devices before sending");
   const device=await verifyDevice(row.device,expectedFingerprint);
   result.push({device,expectedFingerprint});
  }
  return result;
 }
 async function seal(room,id,version,body){
  check((room.status==="accepted"||room.status==="pending")&&uuid(room.id)&&uuid(room.peer),"Conversation unavailable");
  if(accountAccess)return accountAccess.seal(room,id,version,body);
  return encryptMessage({local,recipient:room.peer,pins:await pins(room.peer),metadata:{conversation:room.id,id,sender:account,version},body});
 }
 async function send(room,{text="",storyId=null,replyTo=null,forwarded=false,photos=[]}){
  check(room.status==='accepted'||(room.status==='pending'&&Number(room.last_seq||0)===0&&!photos.length),'Wait for the recipient to accept');
  const id=crypto.randomUUID();
  const recipients=accountAccess?null:await pins(room.peer);
  const pending=!!recipients&&!recipients.some(p=>p.device.account===room.peer);
  if(accountAccess&&photos.length)await accountAccess.preload([room.id]);
  const descriptors=[];
  for(const photo of photos){
   descriptors.push(await uploadEncryptedPhoto(client,{conversationId:room.id,senderId:account,messageId:id,bytes:photo.bytes,mime:photo.mime}));
  }
  const encrypt=pending?encryptOutbox:encryptMessage;
  const body={text,storyId,replyTo,forwarded,photos:descriptors};
  const envelope=accountAccess?await seal(room,id,1,body):await encrypt({local,recipient:room.peer,pins:recipients,
   metadata:{conversation:room.id,id,sender:account,version:1},body});
  return action("send",{conversation_id:room.id,id,envelope,delivery_pending:pending});
 }
 function signer(row){
  const wire=atob(row.envelope).split(".");
  const header=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(wire[0].replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))));
  return header.kid;
 }
 async function open(room,row,lookups=new Map(),batch=[row],allowHistory=true){
  if(row.unsent_at)return {...row,body:null};
  check(row.conversation_id===room.id&&[account,room.peer].includes(row.sender),"Invalid message");
  if(row.delivery_pending&&row.sender!==account)throw Error("Pending delivery");
  const kid=signer(row);
  if(!lookups.has(row.sender))lookups.set(row.sender,directory(row.sender));
  const devices=await lookups.get(row.sender);
  const matching=devices.find(d=>d.device.fingerprint===kid);
  check(matching,"Unknown sender device");
  const expectedFingerprint=await getPinnedFingerprint(row.sender,matching.device.device) || (rememberFirstSeenDevice?await rememberFirstSeenDevice(matching.device):null);
  check(expectedFingerprint,"Unverified sender device");
  // Historical messages signed by a revoked device are not trusted automatically.
  check(!matching.revoked_at,"Sender device revoked; history verification required");
  const body=await decryptMessage({local,pending:row.delivery_pending===true,senderPin:{device:matching.device,expectedFingerprint},recipient:row.sender===account?room.peer:account,metadata:{conversation:room.id,id:row.id,sender:row.sender,version:row.version},envelope:row.envelope,history:!allowHistory?undefined:async()=>{
    if(!lookups.has(account))lookups.set(account,directory(account));
    if(!lookups.has("history"))lookups.set("history",rpc("dm_history_sync_v1",{target_id:local.publicDevice.device,ids:batch.map(r=>r.id)}));
    const copy=(await lookups.get("history")).find(c=>c.id===row.id);
    check(copy,"History required");
    const device=(await lookups.get(account)).find(d=>!d.revoked_at&&d.device.device===copy.source)?.device;
    check(device,"Source unavailable");
    const expectedFingerprint=await getPinnedFingerprint(account,device.device)||await rememberFirstSeenDevice?.(device);
    return {source:{device,expectedFingerprint},packet:copy.packet};
  }});
  return {...row,body};
 }
 let flushing=false,cursor=0;
 async function deliverPending(checkRevision,active=()=>true){
  if(flushing||!active())return 0;
  flushing=true;
  let delivered=0;
  try{
   const entries=await action("outbox",{after_seq:cursor});
   for(const {row,peer,status} of entries){
    if(!active())break;
    if(row.sender!==account||!row.delivery_pending||row.unsent_at)continue;
    const room={id:row.conversation_id,peer,status};
    try{
     // Open only the signed outbox format, bound to the original peer and room.
     const original=await open(room,row);
     await checkRevision(original);
     const envelope=await seal(room,row.id,row.version+1,original.body);
     if(!active())break;
     await action("deliver",{conversation_id:room.id,id:row.id,version:row.version,envelope});
     delivered++;
    }catch{
     // A different sender device may own this envelope, or another tab already delivered it.
    }
   }
   cursor=entries.length===20?entries.at(-1).row.seq:0;
   return delivered;
  }finally{flushing=false;}
 }
 // This path only runs after the original signature was checked and no sibling
 // copy exists. The original envelope stays on the row for revision checks.
 const recovery=(action,args={})=>rpc("dm_redelivery_v1",{action,args:{...args,device:local.publicDevice.device}});
 const readBatch=(room,batch)=>accountAccess?accountAccess.read(room,batch,readLegacy):readLegacy(room,batch);
 async function readLegacy(room,batch){
  const lookups=new Map(),requests=[];
  const rows=await Promise.all(batch.map(async row=>{
   try{return await open(room,row,lookups,batch);}
   catch(error){
    const needsHistory=error.message==="History required";
    if(needsHistory&&row.sender===room.peer&&!row.delivery_pending&&!row.unsent_at){
     const source=(await lookups.get(row.sender)).find(d=>!d.revoked_at&&d.device.fingerprint===signer(row));
     if(source)requests.push({id:row.id,version:row.version,source:source.device.device});
    }
    return {...row,body:null,locked:true,needsHistory};
   }
  }));
  if(!requests.length)return rows;
  try{
   const copies=await recovery("request",{items:requests});
   const requested=new Set(requests.map(r=>r.id));
   for(const copy of copies){
    if(!requested.has(copy.id))continue;
    const row=rows.find(r=>r.id===copy.id);
    try{
     // Require the exact original signer, conversation, sender, id, version
     // and intended recipient. Never chain a recovery through another copy.
     const replay={...row,envelope:copy.envelope};
     if(signer(replay)!==signer(row))continue;
     const opened=await open(room,replay,lookups,batch,false);
     if(opened.body)Object.assign(row,{body:opened.body,locked:false,needsHistory:false});
    }catch{} // Leave just this row unread and retry on the next refresh.
   }
  }catch{} // A temporary delivery outage must not hide the rest of the batch.
  return rows;
 }
 let sendingCopies=false,after="0";
 async function redeliver(checkRevision,active=()=>true){
  if(sendingCopies||!active())return;
  sendingCopies=true;
  try{
   const work=await recovery("pending",{after});
   const lookups=new Map();
   for(const {job,row,peer,target} of work){
    if(!active())return;
    try{
     if(row.sender!==account||row.delivery_pending||row.unsent_at||peer===account||!uuid(peer)||
        signer(row)!==local.publicDevice.fingerprint)continue;
     const room={id:row.conversation_id,peer};
     const original=await open(room,row,lookups,[row],false);
     await checkRevision(original);
     if(!lookups.has(peer))lookups.set(peer,directory(peer));
     const dest=(await lookups.get(peer)).find(d=>!d.revoked_at&&d.device.device===target&&d.device.account===peer);
     if(!dest)continue;
     const expectedFingerprint=await getPinnedFingerprint(peer,target)||await rememberFirstSeenDevice?.(dest.device);
     if(!expectedFingerprint)continue;
     const envelope=await encryptMessage({local,recipient:peer,metadata:{
       conversation:room.id,id:row.id,sender:account,version:row.version
     },body:original.body,pins:[
       {device:local.publicDevice,expectedFingerprint:local.publicDevice.fingerprint},
       {device:dest.device,expectedFingerprint}
     ]});
     if(!active())return;
     await recovery("supply",{job,target,id:row.id,version:row.version,envelope});
    }catch{} // One offline or changed device must not block other recipients.
   }
   after=work.length===12?work.at(-1).job:"0";
  }finally{sendingCopies=false;}
 }
 return {register,deliverPending,redeliver,replacePending:accountAccess?.replacePending,preview:async room=>{
   if(!room.preview_message)return null;
   const [row]=await readBatch(room,[room.preview_message]);
   if(row.locked)throw Error("Unavailable preview");
   return row;
 },inbox:async()=>{
   const rooms=await action("inbox");
   if(accountAccess)await accountAccess.preload(rooms.slice(0,20).filter(r=>r.preview_message&&["accepted","pending"].includes(r.status)).map(r=>r.id)).catch(()=>{});
   return rooms;
 },request:peer=>action("request",{peer}),accept:room=>action("accept",{conversation_id:room.id}),decline:room=>action("decline",{conversation_id:room.id}),block:peer=>action("block",{peer}),fetch:async(room,before_seq)=>readBatch(room,await action("fetch",{conversation_id:room.id,...(before_seq?{before_seq}:{})})),send,
 edit:async(room,row,text)=>{check(row.sender===account&&row.body&&!row.unsent_at,"Message unavailable");const envelope=await seal(room,row.id,row.version+1,{...row.body,text});return action("edit",{conversation_id:room.id,id:row.id,version:row.version,envelope});},
 unsend:(room,row)=>action("unsend",{conversation_id:room.id,id:row.id}),hide:(room,row)=>action("hide",{conversation_id:room.id,id:row.id}),read:(room,row)=>action("read",{conversation_id:room.id,seq:row.seq}),
 // Re-encrypt text when forwarding. Photo forwarding requires new reservations and fresh photo keys.
 forward:async(room,row,sourceRoom)=>{check(row.body,"Message unavailable");const photos=[];if(row.body.photos.length){check(sourceRoom?.id===row.conversation_id,"Invalid source conversation");for(const p of row.body.photos){photos.push({bytes:await downloadEncryptedPhoto(client,{conversationId:sourceRoom.id,senderId:row.sender,descriptor:p}),mime:p.mime});}}return send(room,{text:row.body.text,forwarded:true,photos});},
 photo:(room,row,descriptor)=>downloadEncryptedPhoto(client,{conversationId:room.id,senderId:row.sender,descriptor})};
}

