// Experimental pairing: authorization is signed by an independently pinned
// old device; the directory is never a trust anchor.
import {CompactSign,compactVerify,importJWK,CompactEncrypt,compactDecrypt,generateKeyPair,exportJWK,base64url} from "jose";
import {inspectPublicDevice,verifyDevice} from "./crypto.mjs";
const te=new TextEncoder(),td=new TextDecoder("utf-8",{fatal:true});
const enc=x=>te.encode(JSON.stringify(x)),dec=x=>JSON.parse(td.decode(x));
const requireThat=(x,m)=>{if(!x)throw new Error(m);};
const ALG="RSA-OAEP-256",SIGN="ES256",ENC="A256GCM";
export async function approveDeviceLink({local,newDevice,newFingerprint,now=Date.now()}){
 const old=await inspectPublicDevice(local.publicDevice), next=await verifyDevice(newDevice,newFingerprint);
 requireThat(old.account===next.account&&old.device!==next.device,"Different account or same device");
 return new CompactSign(enc({v:1,account:old.account,from:old.fingerprint,to:next.fingerprint,device:next.device,iat:now,expires:now+600000}))
 .setProtectedHeader({alg:SIGN,typ:"goongram-device-link-v1",kid:old.fingerprint}).sign(local.signingKey);
}
export async function verifyDeviceLink({proof,trustedOld,newDevice,newFingerprint,now=Date.now()}){
 const old=await verifyDevice(trustedOld.device,trustedOld.expectedFingerprint),next=await verifyDevice(newDevice,newFingerprint);
 requireThat(typeof proof==="string"&&proof.length<=4096,"Invalid link proof");
 const r=await compactVerify(proof,await importJWK(old.signing,SIGN),{algorithms:[SIGN]});
 const p=dec(r.payload);
 requireThat(r.protectedHeader.typ==="goongram-device-link-v1"&&r.protectedHeader.kid===old.fingerprint&&p.v===1&&p.account===old.account&&p.account===next.account&&p.from===old.fingerprint&&p.to===next.fingerprint&&p.device===next.device&&old.device!==next.device&&Number.isSafeInteger(p.iat)&&p.expires===p.iat+600000&&p.iat<=now&&now<p.expires,"Expired or mismatched device link");
 return next;
}
const onlyPublic=(jwk,fields)=>Object.fromEntries(fields.map(k=>[k,jwk[k]]));
async function restoreMaterial(account,device,ek,sk){
 const publicDevice=await inspectPublicDevice({v:1,account,device,encryption:onlyPublic(ek,["kty","n","e"]),signing:onlyPublic(sk,["kty","crv","x","y"])});
 const decryptionKey=await importJWK({...ek,ext:false,key_ops:["decrypt","unwrapKey"]},ALG,{extractable:false});
 const signingKey=await importJWK({...sk,ext:false,key_ops:["sign"]},SIGN,{extractable:false});
 requireThat(decryptionKey.type==="private"&&!decryptionKey.extractable&&signingKey.type==="private"&&!signingKey.extractable,"Private key protection failed");
 return {publicDevice,decryptionKey,signingKey};
}
// Explicit opt-in at creation only. Existing non-extractable keys cannot be
// exported retroactively. A random 256-bit recovery secret is NOT a password.
export async function createRecoverableDevice(account){
 const [e,s]=await Promise.all([generateKeyPair(ALG,{modulusLength:3072,extractable:true}),generateKeyPair(SIGN,{extractable:true})]);
 const [ek,sk]=await Promise.all([exportJWK(e.privateKey),exportJWK(s.privateKey)]);
 const device=crypto.randomUUID(),secret=crypto.getRandomValues(new Uint8Array(32));
 try{
  const local=await restoreMaterial(account,device,ek,sk);
  const recoveryFile=await new CompactEncrypt(enc({v:1,account,device,fingerprint:local.publicDevice.fingerprint,ek,sk}))
   .setProtectedHeader({alg:"dir",enc:ENC,typ:"goongram-device-recovery-v1"}).encrypt(secret);
  return {local,recoveryFile,recoverySecret:base64url.encode(secret)};
 }finally{secret.fill(0);}
}
export async function restoreRecoverableDevice({recoveryFile,recoverySecret,expectedAccount,expectedFingerprint}){
 requireThat(typeof recoveryFile==="string"&&recoveryFile.length<=20000&&typeof recoverySecret==="string"&&/^[A-Za-z0-9_-]{43}$/.test(recoverySecret),"Invalid recovery material");
 const key=base64url.decode(recoverySecret);
 try{
  const r=await compactDecrypt(recoveryFile,key,{keyManagementAlgorithms:["dir"],contentEncryptionAlgorithms:[ENC]});
  const p=dec(r.plaintext);
  requireThat(r.protectedHeader.typ==="goongram-device-recovery-v1"&&p.v===1&&p.account===expectedAccount&&p.fingerprint===expectedFingerprint,"Wrong recovery identity");
  const local=await restoreMaterial(p.account,p.device,p.ek,p.sk);
  requireThat(local.publicDevice.fingerprint===expectedFingerprint,"Recovery fingerprint mismatch");
  return local;
 }finally{key.fill(0);}
}
