import test from "node:test";
import assert from "node:assert/strict";
import {createDevice,verifyDevice,encryptMessage,decryptMessage,encryptPhoto,decryptPhoto} from "../services/private-messaging/crypto.mjs";
const alice=await createDevice(crypto.randomUUID());
const bob=await createDevice(crypto.randomUUID());
const outsider=await createDevice(crypto.randomUUID());
const pin=d=>({device:d.publicDevice,expectedFingerprint:d.publicDevice.fingerprint});
const pins=[pin(alice),pin(bob)];
const metadata={conversation:crypto.randomUUID(),id:crypto.randomUUID(),sender:alice.publicDevice.account,version:1};
const recipient=bob.publicDevice.account;
const text="Synthetic confidential fixture @example";
const seal=body=>encryptMessage({local:alice,recipient,pins,metadata,body});
const open=(envelope,local=bob,overrides={})=>decryptMessage({local,senderPin:pin(alice),recipient,metadata,envelope,...overrides});

test("private device keys cannot be exported; pin changes fail closed",async()=>{
 assert.equal(alice.decryptionKey.extractable,false);
 assert.equal(alice.signingKey.extractable,false);
 await assert.rejects(crypto.subtle.exportKey("jwk",alice.decryptionKey));
 await assert.rejects(verifyDevice(alice.publicDevice,bob.publicDevice.fingerprint),/changed/);
});
test("text and reply context encrypt for both participants; outsiders fail",async()=>{
 const replyTo=crypto.randomUUID();
 const envelope=await seal({text,replyTo,forwarded:true});
 assert.ok(!atob(envelope).includes(text));
 assert.ok(!envelope.includes(text));
 const received=await open(envelope);
 assert.equal(received.text,text);
 assert.equal(received.replyTo,replyTo);
 assert.equal(received.forwarded,true);
 assert.equal((await open(envelope,alice)).text,text);
 await assert.rejects(open(envelope,outsider));
 await assert.rejects(open(envelope,bob,{metadata:{...metadata,version:2}}),/context mismatch/);
 await assert.rejects(open(envelope,bob,{metadata:{...metadata,conversation:crypto.randomUUID()}}),/context mismatch/);
 await assert.rejects(open(envelope,bob,{senderPin:pin(outsider)}));
 const parts=atob(envelope).split(".");
 parts[1]=(parts[1][0]==="A"?"B":"A")+parts[1].slice(1);
 await assert.rejects(open(btoa(parts.join("."))));
});
test("each message is randomized; unverified recipient is rejected",async()=>{
 assert.notEqual(await seal({text}),await seal({text}));
 await assert.rejects(encryptMessage({local:alice,recipient,pins:[pin(alice),{device:bob.publicDevice,expectedFingerprint:outsider.publicDevice.fingerprint}],metadata,body:{text}}));
});
test("photo content and key are separate; encrypted descriptor round trips",async()=>{
 // 1x1 PNG fixture, non-sensitive.
 const bytes=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+W7S0AAAAASUVORK5CYII="),c=>c.charCodeAt(0));
 const {encrypted,descriptor}=await encryptPhoto(bytes,"image/png");
 assert.notDeepEqual(encrypted,bytes);
 assert.ok(!new TextDecoder().decode(encrypted).includes(descriptor.key));
 const envelope=await seal({text:"",photos:[descriptor]});
 const received=await open(envelope);
 assert.deepEqual(await decryptPhoto(encrypted,received.photos[0]),bytes);
 const tampered=encrypted.slice();tampered[20]^=1;
 await assert.rejects(decryptPhoto(tampered,descriptor));
 await assert.rejects(decryptPhoto(encrypted,{...descriptor,key:outsider.publicDevice.fingerprint}));
 await assert.rejects(encryptPhoto(new TextEncoder().encode("<svg/>"),"image/svg+xml"));
});

test("second device can send to the peer and first device after enrollment",async()=>{
 const {createInboxClient}=await import("../services/private-messaging/inbox-client.mjs");
 const account=alice.publicDevice.account;
 const phone=await createDevice(account);
 const devices=[alice,phone,bob].map(d=>d.publicDevice);
 const room={id:crypto.randomUUID(),peer:recipient,status:"accepted"};
 let saved,ready=false;
 const client={async rpc(name,{action,args}){
   if(action==="list")return {data:devices.filter(d=>d.account===args.account&&(ready||d.account===account)).map(device=>({device}))};
   if(action==="send")saved={...args,sender:account,version:1};
   if(action==="fetch")return {data:[saved]};
   return {data:saved};
 }};
 const api=local=>createInboxClient({client,account:local.publicDevice.account,local,
   getPinnedFingerprint:async(owner,id)=>devices.find(d=>d.account===owner&&d.device===id)?.fingerprint});
 const queued=await api(phone).send(room,{text});
 assert.equal(queued.delivery_pending,true);
 assert.equal((await api(alice).fetch(room))[0].body.text,text);
 ready=true;
 await api(phone).send(room,{text});
 for(const local of [alice,phone,bob]){
   const [row]=await api(local).fetch(local===bob?{...room,peer:account}:room);
   assert.equal(row.body?.text,text);
 }
});

test("history transfer keeps the original sender and revision and requires the target device",async()=>{
 const {copyHistory}=await import("../services/private-messaging/crypto.mjs");
 const phone=await createDevice(recipient);
 const envelope=await seal({text});
 await assert.rejects(open(envelope,phone),/History required/);
 const row={envelope,body:await open(envelope)};
 const packet=await copyHistory({local:bob,target:pin(phone),row});
 const history=async()=>({source:pin(bob),packet});
 assert.equal((await open(envelope,phone,{history})).text,text);
 await assert.rejects(copyHistory({local:bob,target:pin(outsider),row}));
 await assert.rejects(open(await seal({text:"different"}),phone,{history}));
 await assert.rejects(open(envelope,phone,{history:async()=>({source:pin(bob),packet:"invalid"})}));
});

test("automatic history sync delivers a readable copy only to the active sibling device",async()=>{
 const {historySync}=await import("../services/private-messaging/history-sync.mjs");
 const phone=await createDevice(recipient);
 const envelope=await seal({text});
 const row={envelope,body:await open(envelope),id:metadata.id,seq:1,version:1};
 const saved=[];
 const sync=historySync({owner:recipient,source:bob,active:()=>true,
  directory:async()=>[{device:bob.publicDevice},{device:alice.publicDevice},{device:phone.publicDevice},{device:{account:recipient},revoked_at:"yesterday"}],
  api:{inbox:async()=>[{status:"accepted"}],fetch:async(_,before)=>before?[]:[row,{...row,unsent_at:"now"}]},
  store:{pin:async d=>assert.equal(d.device,phone.publicDevice.device),checkRevision:async r=>assert.equal(r.id,row.id)},
  rpc:async(name,args)=>{
   assert.equal(name,"dm_history_sync_v1");assert.equal(args.target_id,phone.publicDevice.device);
   if(args.ids)return [];
   saved.push(...args.copies);return args.copies.length;
  }});
 await sync();await sync();
 assert.equal(saved.length,1);
 assert.equal((await open(envelope,phone,{history:async()=>({source:pin(bob),packet:saved[0].packet})})).text,text);
});

test("story reply encrypts the reference, preserves it on edit and respects request limits",async()=>{
 const {createInboxClient}=await import("../services/private-messaging/inbox-client.mjs");
 const storyId=crypto.randomUUID(),account=alice.publicDevice.account;
 const room={id:crypto.randomUUID(),peer:recipient,status:"pending",last_seq:0};
 let saved;
 const client={async rpc(name,{action,args}){
   if(action==="list")return {data:pins.filter(p=>p.device.account===args.account).map(p=>({device:p.device}))};
   if(action==="send")saved={...args,sender:account,version:1};
   if(action==="edit")saved={...saved,envelope:args.envelope,version:2};
   return {data:action==="fetch"?[saved]:saved};
 }};
 const api=local=>createInboxClient({client,account:local.publicDevice.account,local,
   getPinnedFingerprint:async(owner,id)=>pins.find(p=>p.device.account===owner&&p.device.device===id)?.expectedFingerprint});
 await api(alice).send(room,{text,storyId});
 assert.equal(JSON.stringify(saved).includes(storyId),false);
 assert.equal(JSON.stringify(saved).includes(text),false);
 const [received]=await api(bob).fetch({...room,peer:account});
 assert.equal(received.body.storyId,storyId);
 assert.equal(received.body.text,text);
 await assert.rejects(api(alice).send({...room,last_seq:1},{text,storyId}),/Wait for the recipient/);
 room.status="accepted";
 await api(alice).edit(room,received,"Edited reply");
 const [edited]=await api(bob).fetch({...room,peer:account});
 assert.equal(edited.body.storyId,storyId);
 assert.equal(edited.body.text,"Edited reply");
 await assert.rejects(api(alice).send(room,{text,storyId:"https://example.org/"}),/Invalid story reference/);
});

test("first contact queues privately, then delivers the same request and story after first enrollment",async()=>{
 const {createInboxClient}=await import("../services/private-messaging/inbox-client.mjs");
 const account=alice.publicDevice.account;
 const room={id:crypto.randomUUID(),peer:recipient,status:"pending",last_seq:0};
 const storyId=crypto.randomUUID();
 let saved,ready=false,peer=recipient,deliveries=0;
 const client={async rpc(name,{action,args}){
   if(action==="list")return {data:pins.filter(p=>p.device.account===args.account&&(ready||args.account===account)).map(p=>({device:p.device}))};
   if(action==="send")saved={...args,sender:account,version:1,seq:7};
   if(action==="fetch")return {data:[saved]};
   if(action==="outbox")return {data:saved.delivery_pending?[{row:saved,peer,status:room.status}]:[]};
   if(action==="deliver"){
     assert.equal(args.version,saved.version);
     assert.equal(args.id,saved.id);
     assert.ok(!args.envelope.includes(text));
     saved={...saved,envelope:args.envelope,version:2,delivery_pending:false};
     deliveries++;
   }
   return {data:saved};
 }};
 const api=local=>createInboxClient({client,account:local.publicDevice.account,local,
   getPinnedFingerprint:async(owner,id)=>pins.find(p=>p.device.account===owner&&p.device.device===id)?.expectedFingerprint});
 const from=api(alice),to=api(bob);
 const original=await from.send(room,{text,storyId});
 assert.equal(original.delivery_pending,true);
 assert.ok(!JSON.stringify(original).includes(text));
 assert.ok(!JSON.stringify(original).includes(storyId));
 assert.equal((await from.fetch(room))[0].body.text,text);
 await assert.rejects(from.send({...room,last_seq:7},{text}),/Wait for the recipient/);
 const check=async row=>assert.equal(row.body.storyId,storyId);
 assert.equal(await from.deliverPending(check),0);
 ready=true;
 assert.equal((await to.fetch({...room,peer:account}))[0].locked,true);
 peer=outsider.publicDevice.account;
 assert.equal(await from.deliverPending(check),0);
 peer=recipient;
 assert.equal(await from.deliverPending(()=>{throw Error("stale");}),0);
 assert.equal(await from.deliverPending(check),1);
 assert.equal(await from.deliverPending(check),0);
 assert.equal(deliveries,1);
 const [message]=await to.fetch({...room,peer:account});
 assert.equal(message.id,original.id);
 assert.equal(message.body.text,text);
 assert.equal(message.body.storyId,storyId);
 assert.equal(message.delivery_pending,false);
});


test("history sync retries a partial pass, skips inaccessible targets and restores the actual inbox",async()=>{
 const {historySync}=await import("../services/private-messaging/history-sync.mjs");
 const {createInboxClient}=await import("../services/private-messaging/inbox-client.mjs");
 const phone=await createDevice(recipient);
 const old=await createDevice(recipient);
 const entries=[alice,bob,old,phone].map(local=>({device:local.publicDevice}));
 const chat={id:metadata.conversation,status:"accepted",peer:metadata.sender,last_seq:1};
 const message={id:metadata.id,conversation_id:chat.id,seq:1,sender:metadata.sender,version:1,envelope:await seal({text})};
 const copies=[];
 let online=false,attempts=0;
 const directory=async owner=>entries.filter(entry=>entry.device.account===owner);
 const rpc=async(name,args)=>{
   if(name!=="dm_history_sync_v1")throw Error("Wrong endpoint");
   if(args.target_id===old.publicDevice.device)throw Error("Target unavailable");
   if(args.target_id!==phone.publicDevice.device)throw Error("Unknown target");
   if(args.ids)return copies.filter(copy=>args.ids.includes(copy.id));
   for(const copy of args.copies)copies.push({id:copy.message_id,packet:copy.packet,source:copy.source});
   return args.copies.length;
 };
 const client={async rpc(name,args){
   if(name==="dm_history_sync_v1")return {data:await rpc(name,args)};
   if(args.action==="list")return {data:await directory(args.args.account)};
   if(args.action==="fetch")return {data:[message]};
   if(args.action==="inbox")return {data:[chat]};
   throw Error("Unexpected operation");
 }};
 const inbox=local=>createInboxClient({client,account:recipient,local,
   getPinnedFingerprint:async(owner,id)=>entries.find(e=>e.device.account===owner&&e.device.device===id)?.device.fingerprint});
 const api=inbox(bob),receiver=inbox(phone);
 assert.equal((await receiver.fetch(chat))[0].needsHistory,true);
 const sync=historySync({owner:recipient,source:bob,active:()=>online,directory,rpc,api,
   store:{pin:async()=>{},checkRevision:async()=>{if(++attempts===1)throw Error("Temporary storage error");}}});
 await sync();
 assert.equal(attempts,0);
 online=true;
 await sync();
 assert.equal(copies.length,0);
 await sync({force:true});
 assert.equal(copies.length,1);
 assert.ok(!JSON.stringify(copies).includes(text));
 assert.equal((await receiver.fetch(chat))[0].body.text,text);
 await sync({force:true});
 assert.equal(copies.length,1);
});

test("newly readable history propagates without enrolling another device",async t=>{
 const {historySync}=await import("../services/private-messaging/history-sync.mjs");
 const phone=await createDevice(recipient);
 const envelope=await seal({text});
 const row={id:metadata.id,envelope,version:1,seq:1,body:await open(envelope)};
 let ready=false,saved=0,now=1000;
 t.mock.method(Date,"now",()=>now);
 const sync=historySync({owner:recipient,source:bob,active:()=>true,
   directory:async()=>[bob,phone].map(d=>({device:d.publicDevice})),
   api:{inbox:async()=>[{id:metadata.conversation,status:"accepted",last_seq:1}],
     fetch:async()=>ready?[row]:[{...row,locked:true,body:null}]},
   store:{pin:async()=>{},checkRevision:async()=>{}},
   rpc:async(_,args)=>{if(args.ids)return [];saved+=args.copies.length;return args.copies.length;}});
 await sync();
 assert.equal(saved,0);
 now+=31000;ready=true;
 await sync();
 assert.equal(saved,1);
 now+=31000;
 await sync();
 assert.equal(saved,1);
});

test("incoming history can be redelivered asynchronously by the original signer without the old recipient browser",async()=>{
 const {createInboxClient}=await import("../services/private-messaging/inbox-client.mjs");
 const phone=await createDevice(recipient);
 const chat={id:metadata.conversation,status:"accepted",peer:metadata.sender,last_seq:1};
 const message={id:metadata.id,conversation_id:chat.id,seq:1,sender:metadata.sender,version:1,envelope:await seal({text})};
 const devices=[alice,bob,phone,outsider].map(local=>({device:local.publicDevice}));
 const key=phone.publicDevice.device;
 let work=[],copies=[],running=true,changed=false,requests=0;
 function session(local){
  const account=local.publicDevice.account;
  const client={async rpc(name,{action,args}){
   if(name==="dm_history_sync_v1")return {data:[]};
   if(action==="list")return {data:devices.filter(d=>d.device.account===args.account)};
   if(action==="fetch")return {data:[message]};
   if(name!=="dm_redelivery_v1")throw Error("unexpected RPC");
   if(action==="request"){
    requests++;
    assert.equal(account,recipient);
    assert.equal(args.device,key);
    assert.equal(args.items[0].source,alice.publicDevice.device);
    if(!copies.length)work=[{job:"3",peer:recipient,target:key,row:message}];
    return {data:copies};
   }
   if(action==="pending")return {data:work};
   if(action==="supply"){
    assert.equal(account,metadata.sender);
    assert.equal(args.target,key);
    assert.equal(args.id,message.id);
    assert.equal(args.version,1);
    copies=[{id:args.id,envelope:args.envelope}];work=[];
    return {data:true};
   }
   throw Error("unexpected action");
  }};
  return createInboxClient({account,client,local,getPinnedFingerprint:async(owner,id)=>
   changed&&id===key?outsider.publicDevice.fingerprint:devices.find(d=>d.device.account===owner&&d.device.device===id)?.device.fingerprint});
 }
 const receiver=session(phone);
 assert.equal((await receiver.fetch(chat))[0].needsHistory,true);
 assert.equal(requests,1);
 // The receiving browser has now closed. No keys from Bob are used.
 const sender=session(alice),send=()=>sender.redeliver(async()=>{},()=>running);
 changed=true;await send();assert.equal(copies.length,0);
 changed=false;running=false;await send();assert.equal(copies.length,0);
 running=true;await send();assert.equal(copies.length,1);
 assert.ok(!JSON.stringify(copies).includes(text));
 const saved=copies[0].envelope;
 copies[0].envelope=await encryptMessage({local:alice,recipient,pins:[pin(alice),pin(phone)],metadata:{...metadata,version:2},body:{text:"later revision"}});
 assert.ok((await receiver.fetch(chat))[0].locked);
 copies[0].envelope=saved;
 const row=(await session(phone).fetch(chat))[0];
 assert.equal(row.body.text,text);
 assert.equal(row.envelope,message.envelope);
 assert.equal(row.locked,false);
 assert.equal((await session(phone).preview({...chat,preview_message:message})).body.text,text);
 message.unsent_at=new Date().toISOString();
 assert.equal((await receiver.fetch(chat))[0].body,null);
});

test("private device wakeups coalesce during sync, retry offline startup and stop on account change",async t=>{
 const {startDelivery,retryStartup}=await import("../services/private-messaging/delivery-runner.mjs");
 const previousWindow=globalThis.window,previousDocument=globalThis.document;
 globalThis.window=new EventTarget();
 globalThis.document=new EventTarget();
 const finish=()=>new Promise(resolve=>setImmediate(resolve));
 let time=0,attempts=0,active=true;
 t.mock.method(Date,"now",()=>time);
 let worker,cancel;
 try{
  cancel=retryStartup(async()=>{if(++attempts===1)throw Error("offline");});
  await finish();
  window.dispatchEvent(new Event("online"));
  await finish();
  window.dispatchEvent(new Event("online"));
  assert.equal(attempts,2);
  const passes=[];
  let release,redeliveries=0,outbox=0;
  const held=new Promise(resolve=>{release=resolve;});
  worker=startDelivery({active:()=>active,store:{},deliverPending:false,
   sync:async({force})=>{passes.push(force);if(!force)await held;},
   api:{redeliver:async()=>{redeliveries++;},deliverPending:async()=>{outbox++;}}});
  worker.wake();worker.wake();worker.wake();
  assert.deepEqual(passes,[false]);
  time+=3000;release();await finish();
  assert.deepEqual(passes,[false,true]);
  assert.equal(redeliveries,2);
  assert.equal(outbox,0);
  active=false;time+=3000;worker.wake();
  window.dispatchEvent(new Event("focus"));
  assert.equal(redeliveries,2);
  worker.stop();active=true;worker.wake();
  assert.equal(redeliveries,2);
 }finally{
  cancel?.();worker?.stop();
  if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;
  if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;
 }
});

import {accountAccess,migrateHistory} from "../services/private-messaging/account-access.mjs";
import {createInboxClient as accountInbox} from "../services/private-messaging/inbox-client.mjs";
import {encryptOutbox} from "../services/private-messaging/crypto.mjs";
import {sessionRevisions} from "../services/private-messaging/trust-store.mjs";

function accountFixture(){
 const account=metadata.sender;
 const key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
 const room={id:metadata.conversation,status:"pending",peer:recipient,last_seq:0};
 const rows=[],copies={},files=new Map();
 let offline=false;
 function session(owner,local=null){
  let live=true;
  const client={
   storage:{from:()=>({upload:async(path,blob)=>{files.set(path,blob);return {};},download:async path=>({data:files.get(path)})})},
   async rpc(name,{viewer,rooms,ids,copies:batch,action,args}){
    if(name==="dm_account_keys_v2"){
     assert.equal(viewer,owner);
     if(offline)return {error:true};
     return {data:rooms.includes(room.id)&&[account,recipient].includes(owner)?{[room.id]:key}:{}};
    }
    if(name==="dm_account_history_v2"){
     assert.equal(viewer,owner);
     if(ids)return {data:copies};
     for(const item of batch){
      const row=rows.find(r=>r.id===item.id);
      if(item.pending)Object.assign(row,{version:row.version+1,envelope:item.packet,delivery_pending:false});
      else copies[item.id]=item.packet;
     }
     return {data:batch.length};
    }
    if(name==="dm_reserve_photo_v1")return {data:{path:room.id+"/"+owner+"/"+args.id+".enc"}};
    if(name==="dm_devices_v1"&&local&&action==="list")
      return {data:pins.filter(p=>p.device.account===args.account).map(p=>({device:p.device}))};
    assert.equal(name,"dm_transport_v1");
    if(action==="send"){
     const row={...args,sender:owner,seq:rows.length+1,version:1};
     rows.unshift(row);return {data:row};
    }
    if(action==="edit"){
     const row=rows.find(r=>r.id===args.id);
     Object.assign(row,{version:row.version+1,envelope:args.envelope});
     return {data:row};
    }
    if(action==="inbox")return {data:[{...room,preview_message:rows[0]}]};
    if(action==="fetch")return {data:structuredClone(rows)};
    throw Error("Unexpected RPC "+name+" "+action);
   }
  };
  const access=accountAccess({client,account:owner,active:()=>live,legacy:local?sessionRevisions():null});
  return {api:accountInbox({client,account:owner,accountAccess:access,local,
   getPinnedFingerprint:async(owner,id)=>pins.find(p=>p.device.account===owner&&p.device.device===id)?.expectedFingerprint}),
   logout(){live=false;access.clear();}};
 }
 return {session,room,rows,copies,offline:value=>{offline=value;}};
}

test("account access works on first contact and fresh browsers without enrollment or an online sender",async()=>{
 const {session,room,rows,offline}=accountFixture();
 const sender=session(metadata.sender);
 const storyId=crypto.randomUUID();
 const row=await sender.api.send(room,{text,storyId});
 assert.equal(row.delivery_pending,false);
 assert.ok(!atob(row.envelope).includes(text));
 sender.logout();
 await assert.rejects(sender.api.send(room,{text}));
 const incoming={...room,peer:metadata.sender,last_seq:1};
 const phone=session(recipient).api;
 offline(true);
 assert.ok((await phone.fetch(incoming))[0].locked);
 offline(false);
 assert.equal((await phone.fetch(incoming))[0].body.storyId,storyId);
 assert.equal((await session(recipient).api.preview({...incoming,preview_message:row})).body.text,text);
 assert.equal((await session(metadata.sender).api.fetch(room))[0].body.text,text);
 assert.ok((await session(outsider.publicDevice.account).api.fetch(incoming))[0].locked);
 room.status=incoming.status="accepted";
 const fresh=session(metadata.sender).api;
 const [original]=await fresh.fetch(room);
 await fresh.edit(room,original,"edited");
 assert.equal((await phone.fetch(incoming))[0].body.text,"edited");
 const bytes=new Uint8Array([255,216,255,42]);
 await fresh.send(room,{replyTo:row.id,photos:[{bytes,mime:"image/jpeg"}]});
 const [photo]=await phone.fetch(incoming);
 assert.equal(photo.body.replyTo,row.id);
 assert.deepEqual(await phone.photo(incoming,photo,photo.body.photos[0]),bytes);
 rows[0].version++;
 assert.ok((await phone.fetch(incoming))[0].locked);
 rows[0].version--;
 rows[0].envelope=rows[1].envelope;
 assert.ok((await phone.fetch(incoming))[0].locked);
});

test("a legacy browser migrates verified history and an undelivered first message for fresh sessions",async()=>{
 const {room,session,rows,copies}=accountFixture();
 room.status="accepted";
 const old={conversation_id:room.id,id:metadata.id,sender:metadata.sender,version:1,seq:1,
  envelope:await seal({text}),delivery_pending:false};
 const id=crypto.randomUUID();
 const queued={...old,id,seq:2,delivery_pending:true,envelope:await encryptOutbox({
  local:alice,pins:[pin(alice)],recipient,metadata:{...metadata,id},body:{text:"queued"}})};
 rows.push(queued,old);
 const incoming={...room,peer:metadata.sender};
 const phone=session(recipient).api;
 assert.ok((await phone.fetch(incoming)).every(r=>r.locked));
 const oldBrowser=session(metadata.sender,alice);
 await migrateHistory(oldBrowser.api,()=>true)();
 oldBrowser.logout();
 assert.ok(copies[old.id]);
 assert.ok(!atob(copies[old.id]).includes(text));
 assert.equal(queued.delivery_pending,false);
 assert.equal(queued.version,2);
 assert.deepEqual((await phone.fetch(incoming)).map(r=>r.body.text),["queued",text]);
 old.envelope=await seal({text:"changed"});
 assert.ok((await phone.fetch(incoming))[1].locked);
 old.unsent_at=new Date().toISOString();
 assert.equal((await phone.fetch(incoming))[1].body,null);
});

test("an old pending first message can be replaced by its sender without the original browser",async()=>{
 const {room,session,rows}=accountFixture();
 const old={conversation_id:room.id,id:metadata.id,sender:metadata.sender,version:1,seq:1,
  envelope:await encryptOutbox({local:alice,pins:[pin(alice)],recipient,metadata,body:{text:"old draft"}}),delivery_pending:true};
 rows.push(old);
 const sender=session(metadata.sender).api;
 const incoming={...room,peer:metadata.sender};
 const phone=session(recipient).api;
 const [locked]=await sender.fetch(room);
 assert.ok(locked.locked&&locked.needsHistory);
 await assert.rejects(phone.replacePending(incoming,locked,"not mine"));
 await assert.rejects(sender.replacePending({...room,id:crypto.randomUUID()},locked,"other thread"));
 await assert.rejects(sender.replacePending(room,locked,"  "));
 assert.equal(old.version,1);
 await sender.replacePending(room,locked,"new text");
 assert.equal(rows.length,1);
 assert.equal(old.delivery_pending,false);
 assert.equal(old.version,2);
 assert.equal((await phone.fetch(incoming))[0].body.text,"new text");
 await assert.rejects(sender.replacePending(room,old,"already sent"));
});

test("network errors retry separately from missing legacy history",async()=>{
 const {room,session,rows,offline}=accountFixture();
 await session(metadata.sender).api.send(room,{text:"account text"});
 const phone=session(recipient).api;
 const incoming={...room,peer:metadata.sender};
 offline(true);
 const [failed]=await phone.fetch(incoming);
 assert.ok(failed.locked&&!failed.needsHistory);
 offline(false);
 assert.equal((await phone.fetch(incoming))[0].body.text,"account text");
});
