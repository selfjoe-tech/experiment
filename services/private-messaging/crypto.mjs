// Experimental, closed-beta client. NEVER import into the ad-bearing main site.
// JOSE (RFC 7515/7516), WebCrypto, pinned device identities. Not a ratcheting protocol.
import {
  generateKeyPair, exportJWK, importJWK, calculateJwkThumbprint,
  GeneralEncrypt, generalDecrypt, CompactSign, compactVerify,
  CompactEncrypt, compactDecrypt, base64url,
} from "jose";

const te = new TextEncoder();
const td = new TextDecoder("utf-8", {fatal:true});
const enc = x => te.encode(JSON.stringify(x));
const dec = x => JSON.parse(td.decode(x));
const fail = (condition, message) => { if (!condition) throw new Error(message); };
const uuid = x => typeof x==="string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const fp = x => typeof x==="string" && /^[A-Za-z0-9_-]{43}$/.test(x);
const digest = async x => base64url.encode(new Uint8Array(await crypto.subtle.digest("SHA-256",x)));
const PHOTO_LIMIT = 5*1024*1024;
const MAX_ENVELOPE = 65536;
const ALG = "RSA-OAEP-256", ENC = "A256GCM", SIGN = "ES256";

function publicOnly(jwk, fields) {
  fail(jwk && typeof jwk==="object" && !("d" in jwk) && !("k" in jwk),"Private or missing public key");
  const result = {};
  for(const field of fields) {
    fail(typeof jwk[field]==="string","Invalid public key");
    result[field]=jwk[field];
  }
  return result;
}
export async function inspectPublicDevice(raw) {
  fail(raw?.v===1 && uuid(raw.account) && uuid(raw.device),"Invalid device identity");
  const encryption=publicOnly(raw.encryption,["kty","n","e"]);
  const signing=publicOnly(raw.signing,["kty","crv","x","y"]);
  fail(encryption.kty==="RSA" && encryption.e==="AQAB" &&
    base64url.decode(encryption.n).length===384,"Expected RSA-3072 encryption key");
  fail(signing.kty==="EC" && signing.crv==="P-256" &&
    base64url.decode(signing.x).length===32 && base64url.decode(signing.y).length===32,"Expected P-256 signing key");
  const [ek,sk]=await Promise.all([calculateJwkThumbprint(encryption),calculateJwkThumbprint(signing)]);
  const fingerprint=await digest(enc(["goongram-dm-device-v1",raw.account,raw.device,ek,sk]));
  return {v:1,account:raw.account,device:raw.device,encryption,signing,fingerprint};
}
export async function createDevice(account) {
  fail(uuid(account),"Invalid account");
  const [encryption, signing]=await Promise.all([
    generateKeyPair(ALG,{modulusLength:3072,extractable:false}),
    generateKeyPair(SIGN,{extractable:false}),
  ]);
  const publicDevice=await inspectPublicDevice({v:1,account,device:crypto.randomUUID(),
    encryption:await exportJWK(encryption.publicKey),signing:await exportJWK(signing.publicKey)});
  fail(!encryption.privateKey.extractable && !signing.privateKey.extractable,"Key protection unavailable");
  return {publicDevice,decryptionKey:encryption.privateKey,signingKey:signing.privateKey};
}
// Call only after out-of-band comparison. The expected fingerprint MUST NOT
// come from the same unverified directory response as raw.
export async function verifyDevice(raw,expectedFingerprint) {
  fail(fp(expectedFingerprint),"Independent fingerprint verification required");
  const device=await inspectPublicDevice(raw);
  fail(device.fingerprint===expectedFingerprint,"Device key changed or was not verified");
  return Object.freeze({...device,encryption:Object.freeze(device.encryption),signing:Object.freeze(device.signing)});
}
function context(value) {
  fail(value && uuid(value.conversation) && uuid(value.id) && uuid(value.sender) &&
    Number.isSafeInteger(value.version) && value.version>=1 && value.version<=2147483647,"Invalid message context");
  return [value.conversation,value.id,value.sender,value.version];
}
function photoType(bytes,mime) {
  const prefix=(...xs)=>xs.every((x,i)=>bytes[i]===x);
  if(mime==="image/jpeg") return bytes.length>=4 && prefix(255,216,255);
  if(mime==="image/png") return bytes.length>=8 && prefix(137,80,78,71,13,10,26,10);
  if(mime==="image/webp") return bytes.length>=12 && prefix(82,73,70,70) && [87,69,66,80].every((x,i)=>bytes[8+i]===x);
  return false;
}
function attachment(a) {
  fail(a && uuid(a.id) && fp(a.key) && fp(a.sha256) &&
    Number.isSafeInteger(a.size) && a.size>0 && a.size<=PHOTO_LIMIT &&
    ["image/jpeg","image/png","image/webp"].includes(a.mime),"Invalid encrypted photo descriptor");
  return {id:a.id,key:a.key,sha256:a.sha256,size:a.size,mime:a.mime};
}
function payload(value) {
  fail(value && typeof value.text==="string" && te.encode(value.text).length<=12000,"Invalid message text");
  fail(value.replyTo==null || uuid(value.replyTo),"Invalid reply reference");
  fail(value.forwarded==null || typeof value.forwarded==="boolean","Invalid forward flag");
  fail(value.storyId==null || uuid(value.storyId),"Invalid story reference");
  const photos=value.photos??[];
  fail(Array.isArray(photos) && photos.length<=4,"Too many photos");
  const checked=photos.map(attachment);
  fail(new Set(checked.map(a=>a.id)).size===checked.length,"Duplicate attachment");
  fail(value.text.trim() || checked.length,"Empty message");
  return {text:value.text,replyTo:value.replyTo??null,forwarded:value.forwarded??false,photos:checked,...(value.storyId?{storyId:value.storyId}:{})};
}
async function verifiedList(pins,accounts) {
  fail(Array.isArray(pins) && pins.length>=accounts.length && pins.length<=8,"Verified devices required");
  const out=[];
  for (const pin of pins) {
    const d=await verifyDevice(pin.device,pin.expectedFingerprint);
    fail(accounts.includes(d.account),"Unrelated device");
    out.push(d);
  }
  fail(new Set(out.map(d=>d.fingerprint)).size===out.length,"Duplicate device");
  for (const a of accounts) fail(out.some(d=>d.account===a),"Both accounts need verified devices");
  return out;
}
export function encryptMessage(options) {return seal(options,false);}
// A pending envelope is only for the sender's own devices. Keep it distinct
// from a delivered message, including in the signed and encrypted headers.
export function encryptOutbox(options) {return seal(options,true);}
async function seal({local,recipient,pins,metadata,body},pending) {
  const typ=pending?"goongram-outbox-v1":"goongram-dm-v1";
  const ctx=context(metadata);
  const sender=await inspectPublicDevice(local.publicDevice);
  fail(ctx[2]===sender.account && uuid(recipient) && recipient!==sender.account,"Invalid recipient");
  const devices=await verifiedList(pins,pending?[sender.account]:[sender.account,recipient]);
  fail(devices.some(d=>d.fingerprint===sender.fingerprint),"Sender device must be included");
  const data=enc({v:1,context:ctx,senderDevice:sender.fingerprint,recipient,
    devices:devices.map(d=>d.fingerprint).sort(),body:payload(body)});
  const jwe=new GeneralEncrypt(data).setProtectedHeader({alg:ALG,enc:ENC,typ});
  for (const d of devices) jwe.addRecipient(await importJWK(d.encryption,ALG)).setUnprotectedHeader({kid:d.fingerprint});
  const encrypted=await jwe.encrypt();
  const signed=await new CompactSign(enc(encrypted))
    .setProtectedHeader({alg:SIGN,typ,kid:sender.fingerprint}).sign(local.signingKey);
  fail(te.encode(signed).length<=MAX_ENVELOPE,"Encrypted message exceeds transport limit");
  // Existing transport expects ordinary base64; signed compact JOSE is ASCII.
  return btoa(signed);
}
export async function decryptMessage({local,senderPin,recipient,metadata,envelope,history,pending=false}) {
  const typ=pending?"goongram-outbox-v1":"goongram-dm-v1";
  const ctx=context(metadata);
  fail(typeof envelope==="string" && envelope.length<=87384,"Invalid envelope");
  const wire=atob(envelope);
  fail(wire.length<=MAX_ENVELOPE,"Envelope too large");
  const sender=await verifyDevice(senderPin.device,senderPin.expectedFingerprint);
  const me=await inspectPublicDevice(local.publicDevice);
  fail(sender.account===ctx[2] && uuid(recipient) && recipient!==sender.account &&
    [sender.account,recipient].includes(me.account),"Unexpected sender or recipient");
  const {payload:signed,protectedHeader}=await compactVerify(wire,await importJWK(sender.signing,SIGN),{algorithms:[SIGN]});
  fail(!pending||me.account===sender.account,"Pending delivery");
  fail(protectedHeader.typ===typ && protectedHeader.kid===sender.fingerprint,"Wrong signed envelope");
  const jwe=dec(signed);
  fail(Array.isArray(jwe.recipients) && jwe.recipients.length>=(pending?1:2) && jwe.recipients.length<=8,"Invalid recipients");
  if(!jwe.recipients.some(r=>r.header?.kid===me.fingerprint)){
    if(!history||pending)throw Error("History required");
    const {source,packet}=await history();
    const origin=await verifyDevice(source.device,source.expectedFingerprint);
    fail(origin.account===me.account && origin.device!==me.device,"Invalid source");
    const verified=await compactVerify(packet,await importJWK(origin.signing,SIGN),{algorithms:[SIGN]});
    fail(verified.protectedHeader.typ==="dm-history-v1","Invalid transfer");
    const restored=await compactDecrypt(td.decode(verified.payload),local.decryptionKey,{keyManagementAlgorithms:[ALG],contentEncryptionAlgorithms:[ENC]});
    const value=dec(restored.plaintext);
    fail(value.hash===await digest(enc(envelope)) && value.target===me.fingerprint,"Wrong message");
    return payload(value.body);
  }
  const decrypted=await generalDecrypt(jwe,local.decryptionKey,{keyManagementAlgorithms:[ALG],contentEncryptionAlgorithms:[ENC]});
  fail(decrypted.protectedHeader?.typ===typ,"Wrong encrypted envelope");
  const contents=dec(decrypted.plaintext);
  fail(contents?.v===1 && JSON.stringify(contents.context)===JSON.stringify(ctx) &&
    contents.senderDevice===sender.fingerprint && contents.recipient===recipient &&
    Array.isArray(contents.devices) && contents.devices.includes(me.fingerprint),"Message context mismatch");
  const ids=jwe.recipients.map(r=>r.header?.kid).sort();
  fail(ids.every(fp) && new Set(ids).size===ids.length && JSON.stringify(ids)===JSON.stringify(contents.devices),"Device set mismatch");
  return payload(contents.body);
}
export async function encryptPhoto(bytes,mime) {
  fail(bytes instanceof Uint8Array && bytes.length>0 && bytes.length<=PHOTO_LIMIT && photoType(bytes,mime),"Unsupported photo");
  const id=crypto.randomUUID(),key=crypto.getRandomValues(new Uint8Array(32));
  try {
    const cipher=await new CompactEncrypt(bytes).setProtectedHeader({alg:"dir",enc:ENC,typ:"goongram-dm-photo-v1"}).encrypt(key);
    const encrypted=te.encode(cipher);
    return {encrypted,descriptor:{id,key:base64url.encode(key),mime,size:bytes.length,sha256:await digest(encrypted)}};
  } finally {key.fill(0);}
}
export async function decryptPhoto(encrypted,descriptor) {
  const d=attachment(descriptor);
  fail(encrypted instanceof Uint8Array && encrypted.length<PHOTO_LIMIT*1.5+1024 &&
    await digest(encrypted)===d.sha256,"Invalid or altered attachment");
  const key=base64url.decode(d.key);
  fail(key.length===32,"Invalid attachment key");
  try {
    const result=await compactDecrypt(td.decode(encrypted),key,{keyManagementAlgorithms:["dir"],contentEncryptionAlgorithms:[ENC]});
    fail(result.protectedHeader.typ==="goongram-dm-photo-v1" && result.plaintext.length===d.size &&
      photoType(result.plaintext,d.mime),"Invalid decrypted photo");
    return result.plaintext;
  } finally {key.fill(0);}
}

export async function copyHistory({local,target,row}){
  const to=await verifyDevice(target.device,target.expectedFingerprint);
  fail(to.account===local.publicDevice.account && to.device!==local.publicDevice.device,"Invalid target");
  fail(row.body && !row.unsent_at && !row.locked,"Unavailable message");
  const encrypted=await new CompactEncrypt(enc({hash:await digest(enc(row.envelope)),target:to.fingerprint,body:payload(row.body)}))
    .setProtectedHeader({alg:ALG,enc:ENC,typ:"dm-copy-v1"}).encrypt(await importJWK(to.encryption,ALG));
  return new CompactSign(te.encode(encrypted)).setProtectedHeader({alg:SIGN,typ:"dm-history-v1"}).sign(local.signingKey);
}


// Account messages use a server-managed conversation key. Authenticate the
// database identity and revision as well as the body, including photo keys.
const ACCOUNT_PREFIX="GG2.";
export const isAccountMessage=row=>row.envelope?.startsWith("R0cyL")===true;
async function binding(row,original){
  const fields=context({conversation:row.conversation_id,id:row.id,sender:row.sender,version:row.version});
  return [...fields,original?await digest(enc(original)):null];
}
export async function encryptAccountMessage(key,row,body,original=null){
  const data=enc({context:await binding(row,original),body:payload(body)});
  const encrypted=await new CompactEncrypt(data)
    .setProtectedHeader({alg:"dir",enc:ENC,typ:"goongram-dm-v2"}).encrypt(key);
  fail(encrypted.length+ACCOUNT_PREFIX.length<=MAX_ENVELOPE,"Message too large");
  return btoa(ACCOUNT_PREFIX+encrypted);
}
export async function decryptAccountMessage(key,row,envelope,original=null){
  fail(typeof envelope==="string"&&envelope.length<=87384,"Invalid message");
  const wire=atob(envelope);
  fail(wire.startsWith(ACCOUNT_PREFIX),"Unexpected message");
  const result=await compactDecrypt(wire.slice(ACCOUNT_PREFIX.length),key,
    {keyManagementAlgorithms:["dir"],contentEncryptionAlgorithms:[ENC]});
  const value=dec(result.plaintext);
  fail(result.protectedHeader.typ==="goongram-dm-v2"&&
    JSON.stringify(value.context)===JSON.stringify(await binding(row,original)),"Wrong message");
  return payload(value.body);
}
