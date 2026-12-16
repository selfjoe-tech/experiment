import test from "node:test";
import assert from "node:assert/strict";
import {createDevice,encryptMessage,decryptMessage} from "../services/private-messaging/crypto.mjs";
import {approveDeviceLink,verifyDeviceLink,createRecoverableDevice,restoreRecoverableDevice} from "../services/private-messaging/device-link.mjs";
import {uploadEncryptedPhoto,downloadEncryptedPhoto} from "../services/private-messaging/photo-storage.mjs";
const account=crypto.randomUUID(),old=await createDevice(account),next=await createDevice(account),other=await createDevice(crypto.randomUUID());
const pin=x=>({device:x.publicDevice,expectedFingerprint:x.publicDevice.fingerprint});
test("signed pairing binds independently verified old and new fingerprints, expiry and account",async()=>{
 const now=Date.now(),proof=await approveDeviceLink({local:old,newDevice:next.publicDevice,newFingerprint:next.publicDevice.fingerprint,now});
 const args={proof,trustedOld:pin(old),newDevice:next.publicDevice,newFingerprint:next.publicDevice.fingerprint,now:now+1000};
 assert.equal((await verifyDeviceLink(args)).fingerprint,next.publicDevice.fingerprint);
 await assert.rejects(verifyDeviceLink({...args,now:now+600000}));
 await assert.rejects(verifyDeviceLink({...args,trustedOld:pin(other)}));
 await assert.rejects(approveDeviceLink({local:old,newDevice:other.publicDevice,newFingerprint:other.publicDevice.fingerprint,now}));
});
test("recovery archive restores same identity, never plaintext key in file, and wrong key rejected",async()=>{
 const backup=await createRecoverableDevice(account);
 const args={recoveryFile:backup.recoveryFile,recoverySecret:backup.recoverySecret,expectedAccount:account,expectedFingerprint:backup.local.publicDevice.fingerprint};
 const recovered=await restoreRecoverableDevice(args);
 assert.equal(recovered.publicDevice.fingerprint,backup.local.publicDevice.fingerprint);
 assert.equal(recovered.decryptionKey.extractable,false);
 assert.equal(recovered.signingKey.extractable,false);
 await assert.rejects(restoreRecoverableDevice({...args,recoverySecret:other.publicDevice.fingerprint}));
 await assert.rejects(restoreRecoverableDevice({...args,expectedAccount:other.publicDevice.account}));
 assert.ok(!backup.recoveryFile.includes(backup.recoverySecret));
 const metadata={conversation:crypto.randomUUID(),id:crypto.randomUUID(),sender:other.publicDevice.account,version:1};
 const envelope=await encryptMessage({local:other,recipient:account,pins:[pin(other),pin(backup.local)],metadata,body:{text:"synthetic restored history"}});
 assert.equal((await decryptMessage({local:recovered,senderPin:pin(other),recipient:account,metadata,envelope})).text,"synthetic restored history");
});
test("photo adapter uploads only ciphertext, uses reserved opaque path and no overwrite",async()=>{
 const conversationId=crypto.randomUUID(),senderId=account,messageId=crypto.randomUUID();
 const bytes=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+W7S0AAAAASUVORK5CYII="),c=>c.charCodeAt(0));
 let reserved,blob;
 const client={rpc:async(name,{args})=>{assert.equal(name,"dm_reserve_photo_v1");assert.equal(args.message_id,messageId);reserved=conversationId+"/"+senderId+"/"+args.id+".enc";return {data:{path:reserved}};},
 storage:{from:bucket=>{assert.equal(bucket,"dm-encrypted-photos");return {upload:async(p,b,opts)=>{assert.equal(p,reserved);assert.equal(opts.upsert,false);assert.equal(b.type,"application/octet-stream");blob=b;return {};},download:async(p)=>{assert.equal(p,reserved);return {data:blob};}};}}};
 const descriptor=await uploadEncryptedPhoto(client,{conversationId,senderId,messageId,bytes,mime:"image/png"});
 assert.notDeepEqual(new Uint8Array(await blob.arrayBuffer()),bytes);
 assert.ok(!await blob.text().then(t=>t.includes(descriptor.key)));
 assert.deepEqual(await downloadEncryptedPhoto(client,{conversationId,senderId,descriptor}),bytes);
});
