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
 await assert.rejects(api(phone).send(room,{text}),/Recipient not enrolled/);
 assert.equal(saved,undefined);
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
