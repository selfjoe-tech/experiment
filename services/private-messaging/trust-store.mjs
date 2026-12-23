// Persistent, account-scoped trust and rollback detection, isolated origin only.
import {verifyDevice,inspectPublicDevice} from "./crypto.mjs";
const DB="goongram-dm-trust-v1";
async function transact(store,mode,fn){
 if(!globalThis.indexedDB||!globalThis.isSecureContext)throw Error("Secure storage unavailable");
 const db=await new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{r.result.createObjectStore("pins");r.result.createObjectStore("versions");};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(Error("Trust storage unavailable"));r.onblocked=()=>no(Error("Close other messaging tabs"));});
 try{return await new Promise((ok,no)=>{const tx=db.transaction(store,mode),s=tx.objectStore(store);let value,err;try{fn(s,x=>{value=x;},e=>{err=e;tx.abort();});}catch(e){err=e;tx.abort();}tx.oncomplete=()=>ok(value);tx.onabort=tx.onerror=()=>no(err||Error("Trust transaction failed"));});}finally{db.close();}
}
const get=(store,key)=>transact(store,"readonly",(s,done)=>{s.get(key).onsuccess=e=>done(e.target.result);});
export function trustStore(account){
 const key=(owner,device)=>[account,owner,device];
 return {
  async getPinnedFingerprint(owner,device){return await get("pins",key(owner,device))||null;},
  async pin(raw,independentFingerprint){const d=await verifyDevice(raw,independentFingerprint);await transact("pins","readwrite",(s,done,abort)=>{const k=key(d.account,d.device);s.get(k).onsuccess=e=>{if(e.target.result&&e.target.result!==d.fingerprint)return abort(Error("Device identity changed"));s.put(d.fingerprint,k);done(true);};});return d;},
  async pinLocal(local){const d=await inspectPublicDevice(local.publicDevice);return this.pin(d,d.fingerprint);},
  async checkRevision(row){
   // Run only AFTER signature/decryption succeeds, except server tombstones.
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(row.envelope||"tombstone")))).map(x=>x.toString(16).padStart(2,"0")).join("");
   return transact("versions","readwrite",(s,done,abort)=>{const k=[account,row.conversation_id,row.id];s.get(k).onsuccess=e=>{const old=e.target.result;if(old&&(old.version>row.version||(old.version===row.version&&old.digest!==digest)||(old.unsent&&!row.unsent_at)))return abort(Error("Message rollback detected"));s.put({version:row.version,digest,unsent:!!row.unsent_at},k);done(true);};});
  }
 };
}

// Current account messages are authenticated against their server revision.
// Detect inconsistent refreshes in this session even without IndexedDB.
export function sessionRevisions(){
 const versions=new Map();
 return {async checkRevision(row){
  const key=row.conversation_id+"/"+row.id;
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(row.envelope||"tombstone"));
  const hash=btoa(String.fromCharCode(...new Uint8Array(digest)));
  const old=versions.get(key);
  if(old&&(old.version>row.version||(old.version===row.version&&old.hash!==hash)||(old.unsent&&!row.unsent_at)))
   throw Error("Message rollback detected");
  versions.set(key,{version:row.version,hash,unsent:!!row.unsent_at});
 }};
}
