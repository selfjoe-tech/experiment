// Only for the isolated messaging origin. No localStorage or exportable private keys.
import {createDevice,inspectPublicDevice} from "./crypto.mjs";
const DB="goongram-dm-keys-v1", TABLE="devices";
function openDb(){
  if(!globalThis.indexedDB || !globalThis.isSecureContext) throw new Error("Secure device storage unavailable");
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open(DB,1);
    r.onupgradeneeded=()=>r.result.createObjectStore(TABLE,{keyPath:"account"});
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(new Error("Cannot open device storage"));
    r.onblocked=()=>reject(new Error("Close other messaging tabs"));
  });
}
async function transact(mode,operation){
  const db=await openDb();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(TABLE,mode);
      let output;
      const request=operation(tx.objectStore(TABLE));
      request.onsuccess=()=>{output=request.result;};
      tx.oncomplete=()=>resolve(output);
      tx.onabort=tx.onerror=()=>reject(new Error("Device storage transaction failed"));
    });
  } finally {db.close();}
}
export async function loadLocalDevice(account){
  const row=await transact("readonly",s=>s.get(account));
  if(!row)return null;
  const pub=await inspectPublicDevice(row.device.publicDevice);
  if(pub.account!==account || pub.fingerprint!==row.device.publicDevice.fingerprint ||
     row.device.decryptionKey?.type!=="private" || row.device.decryptionKey.extractable ||
     row.device.signingKey?.type!=="private" || row.device.signingKey.extractable)
    throw new Error("Stored device key is invalid; recovery required");
  return row.device;
}
// Only from explicit enrollment UI. Never regenerate on a read/storage error.
export async function enrollLocalDevice(account){
  if(await loadLocalDevice(account))throw new Error("Device already enrolled");
  const device=await createDevice(account);
  // add (not put) ensures a racing tab cannot silently replace the identity.
  await transact("readwrite",s=>s.add({account,device}));
  return await loadLocalDevice(account);
}

export async function saveRecoveredDevice(account,device){
 if(await loadLocalDevice(account))throw Error("Existing identity must not be replaced");
 const pub=await inspectPublicDevice(device.publicDevice);
 if(pub.account!==account||device.decryptionKey?.extractable!==false||device.signingKey?.extractable!==false)throw Error("Invalid restored device");
 await transact("readwrite",s=>s.add({account,device}));return loadLocalDevice(account);
}
