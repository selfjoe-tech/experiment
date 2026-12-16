// Inject an authenticated Supabase client belonging to the isolated origin.
// The server receives ciphertext, a random object ID and no photo descriptor/key.
import {encryptPhoto,decryptPhoto} from "./crypto.mjs";
const BUCKET="dm-encrypted-photos";
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
function path(room,uploader,id){
 if(![room,uploader,id].every(uuid))throw new Error("Invalid attachment path");
 return room+"/"+uploader+"/"+id+".enc";
}
export async function uploadEncryptedPhoto(client,{conversationId,senderId,messageId,bytes,mime}){
 const {encrypted,descriptor}=await encryptPhoto(bytes,mime);
 const objectPath=path(conversationId,senderId,descriptor.id);
 const reserved=await client.rpc("dm_reserve_photo_v1",{args:{conversation_id:conversationId,message_id:messageId,id:descriptor.id}});
 if(reserved.error||reserved.data?.path!==objectPath)throw new Error("Photo reservation failed");
 const uploaded=await client.storage.from(BUCKET).upload(objectPath,new Blob([encrypted],{type:"application/octet-stream"}),{contentType:"application/octet-stream",upsert:false,cacheControl:"0"});
 if(uploaded.error)throw new Error("Encrypted photo upload failed");
 return descriptor; // Must be included only inside encryptMessage's body.
}
export async function downloadEncryptedPhoto(client,{conversationId,senderId,descriptor}){
 const result=await client.storage.from(BUCKET).download(path(conversationId,senderId,descriptor.id));
 if(result.error||!result.data||result.data.size>8388608)throw new Error("Encrypted photo unavailable");
 return decryptPhoto(new Uint8Array(await result.data.arrayBuffer()),descriptor);
}
