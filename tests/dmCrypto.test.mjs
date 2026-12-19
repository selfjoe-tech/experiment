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

