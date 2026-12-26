import {decryptAccountMessage,encryptAccountMessage,isAccountMessage} from "./crypto.mjs";

// Only used by the isolated Messages origin. No persistent device enrollment.
export function accountAccess({account,client,legacy,active}){
 const keys=new Map();
 async function rpc(name,args){
  if(!active())throw Error("Signed out");
  const {data,error}=await client.rpc(name,{viewer:account,...args});
  if(error||!active())throw Error("Conversation unavailable");
  return data;
 }
 async function preload(ids){
  const rooms=[...new Set(ids)].filter(id=>!keys.has(id));
  if(!rooms.length)return;
  const data=await rpc("dm_account_keys_v2",{rooms});
  await Promise.all(rooms.map(async id=>{
   if(!data[id])return;
   const bytes=Uint8Array.from(atob(data[id]),c=>c.charCodeAt(0));
   try{
    if(bytes.length!==32)throw Error("Invalid room");
    const k=await crypto.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt","decrypt"]);
    if(active())keys.set(id,k);
   }finally{bytes.fill(0);}
  }));
 }
 async function key(id){
  if(!active())throw Error("Signed out");
  if(!keys.has(id))await preload([id]);
  if(!keys.has(id)||!active())throw Error("Conversation unavailable");
  return keys.get(id);
 }
 async function seal(room,id,version,body){
  if(!["accepted","pending"].includes(room.status)||room.peer===account)throw Error("Conversation unavailable");
  return encryptAccountMessage(await key(room.id),{conversation_id:room.id,id,sender:account,version},body);
 }
 const history=(rid,args)=>rpc("dm_account_history_v2",{rid,...args});
 async function read(room,batch,readLegacy){
  if(!batch.length)return [];
  const matches=row=>row.conversation_id===room.id&&[account,room.peer].includes(row.sender);
  const older=batch.filter(row=>matches(row)&&!row.unsent_at&&!isAccountMessage(row));
  const ids=older.filter(r=>!r.delivery_pending).map(r=>r.id);
  let retry=false;
  const saved=ids.length?await history(room.id,{ids}).catch(()=>{retry=true;return {};}):{};
  const missing=older.filter(row=>!saved[row.id]&&(!row.delivery_pending||row.sender===account));
  const originals=new Map();
  if(legacy&&missing.length){
   const readable=await readLegacy(room,missing);
   for(const row of readable){
    if(!row.body||row.locked)continue;
    try{
     await legacy.checkRevision(row);
     originals.set(row.id,row);
    }catch{} // Keep unverified revisions out of account history.
   }
  }
  const needsKey=originals.size||ids.some(id=>saved[id])||batch.some(isAccountMessage);
  const k=needsKey?await key(room.id).catch(()=>null):null;
  const rows=await Promise.all(batch.map(async row=>{
   if(row.unsent_at)return {...row,body:null};
   if(matches(row)){
    if(originals.has(row.id))return originals.get(row.id);
    const copy=saved[row.id];
    if(k&&(copy||isAccountMessage(row))){
     try{
      const body=await decryptAccountMessage(k,row,copy||row.envelope,copy?row.envelope:null);
      return {...row,body};
     }catch{} // Do not display damaged data or mark it read.
    }
   }
   const needsHistory=matches(row)&&!isAccountMessage(row)&&!saved[row.id]&&(!retry||row.delivery_pending);
   return {...row,body:null,locked:true,needsHistory};
  }));
  // Migration is best-effort. A failed write must never prevent a local read.
  if(k&&originals.size&&active()){
   const copies=[];
   for(const row of originals.values()){
    const pending=!!row.delivery_pending;
    try{
     const packet=await encryptAccountMessage(k,pending?{...row,version:row.version+1}:row,
      row.body,pending?null:row.envelope);
     copies.push({id:row.id,revision:row.version,pending,packet});
    }catch{}
   }
   for(let i=0;i<copies.length&&active();i+=20){
    await history(room.id,{copies:copies.slice(i,i+20)}).catch(()=>{});
   }
  }
  return rows;
 }
 // Only an explicit new draft from the sender may replace a pending
 // first contact. The server checks sender, room, pending state and version.
 async function replacePending(room,row,text){
  if(!active()||!row.delivery_pending||row.sender!==account||row.unsent_at||
    row.conversation_id!==room.id||isAccountMessage(row)||!text.trim())throw Error("Invalid request");
  const packet=await seal(room,row.id,row.version+1,{text:text.trim()});
  const count=await history(room.id,{copies:[{id:row.id,revision:row.version,pending:true,packet}]});
  if(count!==1)throw Error("Request has changed");
 }
 return {seal,read,preload,replacePending,clear:()=>keys.clear()};
}

// Run only where a legacy key already exists. Scan beyond the first page,
// including chats the user doesn't reopen, without issuing read receipts.
export function migrateHistory(api,active){
 let next=0;
 const complete=new Map();
 return async ({force=false}={})=>{
  if(!active()||(!force&&Date.now()<next))return;
  next=Date.now()+300000;
  for(const room of await api.inbox()){
   if(!active())return;
   if(!["accepted","pending"].includes(room.status))continue;
   try{
    const stamp=[room.last_seq,room.preview_message?.version].join(":");
    if(!force&&complete.get(room.id)===stamp)continue;
    let before,done=true;
    while(active()){
     const page=await api.fetch(room,before);
     if(page.some(r=>!r.unsent_at&&!isAccountMessage(r)))done=false;
     const cursor=page.at(-1)?.seq;
     if(page.length<100||cursor==null||cursor===before)break;
     before=cursor;
    }
    if(active()&&done)complete.set(room.id,stamp);
   }catch{next=Date.now()+30000;}
  }
 };
}
