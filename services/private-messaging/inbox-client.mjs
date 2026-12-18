// Closed-beta controller. Do not connect to the public preview or main-site DOM.
import {copyHistory,encryptMessage,decryptMessage,verifyDevice} from "./crypto.mjs";
import {uploadEncryptedPhoto,downloadEncryptedPhoto} from "./photo-storage.mjs";
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const check=(x,m)=>{if(!x)throw new Error(m);};
export function createInboxClient({client,account,local,getPinnedFingerprint,rememberFirstSeenDevice}){
 check(uuid(account)&&local.publicDevice.account===account&&typeof getPinnedFingerprint==="function","Device unavailable");
 const rpc=async(name,args)=>{const r=await client.rpc(name,args);if(r.error)throw new Error("Messaging operation rejected");return r.data;};
 const action=(name,args={})=>rpc("dm_transport_v1",{action:name,args});
 const directory=(id)=>rpc("dm_devices_v1",{action:"list",args:{account:id}});
 const register=()=>rpc("dm_devices_v1",{action:"register",args:{device:local.publicDevice}});
 async function pins(peer){
  check(uuid(peer)&&peer!==account,"Invalid conversation participant");
  const rows=(await Promise.all([directory(account),directory(peer)])).flat().filter(r=>r.revoked_at==null);
  if(!rows.some(r=>r.device.account===peer))throw Error("Recipient not enrolled");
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
  return encryptMessage({local,recipient:room.peer,pins:await pins(room.peer),metadata:{conversation:room.id,id,sender:account,version},body});
 }
 async function send(room,{text="",storyId=null,replyTo=null,forwarded=false,photos=[]}){
  check(room.status==='accepted'||(room.status==='pending'&&Number(room.last_seq||0)===0&&!photos.length),'Wait for the recipient to accept');
  const id=crypto.randomUUID();
  // Verify devices before uploading any attachment.
  if(photos.length)await pins(room.peer);
  const descriptors=[];
  for(const photo of photos){
   descriptors.push(await uploadEncryptedPhoto(client,{conversationId:room.id,senderId:account,messageId:id,bytes:photo.bytes,mime:photo.mime}));
  }
  const envelope=await seal(room,id,1,{text,storyId,replyTo,forwarded,photos:descriptors});
  return action("send",{conversation_id:room.id,id,envelope});
 }
 async function open(room,row,lookups=new Map(),batch=[row]){
  if(row.unsent_at)return {...row,body:null};
  check(row.conversation_id===room.id&&[account,room.peer].includes(row.sender),"Invalid message");
  const wire=atob(row.envelope).split(".");
  const header=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(wire[0].replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))));
  if(!lookups.has(row.sender))lookups.set(row.sender,directory(row.sender));
  const devices=await lookups.get(row.sender);
  const matching=devices.find(d=>d.device.fingerprint===header.kid);
  check(matching,"Unknown sender device");
  const expectedFingerprint=await getPinnedFingerprint(row.sender,matching.device.device) || (rememberFirstSeenDevice?await rememberFirstSeenDevice(matching.device):null);
  check(expectedFingerprint,"Unverified sender device");
  // Historical messages signed by a revoked device are not trusted automatically.
  check(!matching.revoked_at,"Sender device revoked; history verification required");
  const body=await decryptMessage({local,senderPin:{device:matching.device,expectedFingerprint},recipient:row.sender===account?room.peer:account,metadata:{conversation:room.id,id:row.id,sender:row.sender,version:row.version},envelope:row.envelope,history:async()=>{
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
 return {register,preview:async(room)=>room.preview_message?open(room,room.preview_message):null,inbox:()=>action("inbox"),request:peer=>action("request",{peer}),accept:room=>action("accept",{conversation_id:room.id}),decline:room=>action("decline",{conversation_id:room.id}),block:peer=>action("block",{peer}),fetch:async(room,before_seq)=>{const lookups=new Map();const batch=await action("fetch",{conversation_id:room.id,...(before_seq?{before_seq}:{})});return Promise.all(batch.map(async row=>{try{return await open(room,row,lookups,batch);}catch(error){return {...row,body:null,locked:true,needsHistory:error.message==="History required"};}}));},send,
 edit:async(room,row,text)=>{check(row.sender===account&&row.body&&!row.unsent_at,"Message unavailable");const envelope=await seal(room,row.id,row.version+1,{...row.body,text});return action("edit",{conversation_id:room.id,id:row.id,version:row.version,envelope});},
 unsend:(room,row)=>action("unsend",{conversation_id:room.id,id:row.id}),hide:(room,row)=>action("hide",{conversation_id:room.id,id:row.id}),read:(room,row)=>action("read",{conversation_id:room.id,seq:row.seq}),
 // Re-encrypt text when forwarding. Photo forwarding requires new reservations and fresh photo keys.
 forward:async(room,row,sourceRoom)=>{check(row.body,"Message unavailable");const photos=[];if(row.body.photos.length){check(sourceRoom?.id===row.conversation_id,"Invalid source conversation");for(const p of row.body.photos){photos.push({bytes:await downloadEncryptedPhoto(client,{conversationId:sourceRoom.id,senderId:row.sender,descriptor:p}),mime:p.mime});}}return send(room,{text:row.body.text,forwarded:true,photos});},
 photo:(room,row,descriptor)=>downloadEncryptedPhoto(client,{conversationId:room.id,senderId:row.sender,descriptor})};
}
