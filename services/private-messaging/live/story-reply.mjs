import {client,messagingSession,storyReference} from "./session.mjs";
const params=new URLSearchParams(location.hash.slice(1));
const id=params.get("id"), owner=params.get("owner"), viewer=params.get("viewer");
const form=document.querySelector("form"), input=form.querySelector("input"), send=form.querySelector("button");
input.placeholder="Message "+params.get("name")+"…";
input.setAttribute("aria-label",input.placeholder);
let busy=false;
function notify(status=""){
 send.disabled=busy||!input.value.trim();
 for(const origin of ["https://www.goongram.com","https://goongram.com"]){
   parent.postMessage({type:"story-reply",id,active:busy||document.activeElement===input||!!input.value,status},origin);
 }
}
input.oninput=input.onfocus=input.onblur=()=>notify();
input.onkeydown=e=>{if(e.key==="Escape")input.blur();};
form.onsubmit=async event=>{
 event.preventDefault();
 const text=input.value.trim();
 if(!text||busy||window===parent)return;
 busy=true;
 input.readOnly=true;
 send.textContent="…";
 notify("Sending…");
 let status;
 try{
   const {data:{user}}=await client.auth.getUser();
   if(!user||user.is_anonymous||user.id!==viewer)throw Error("Sign in again");
   await storyReference(id,user.id,owner);
   const {error}=await client.rpc("dm_ui_v1",{action:"account",args:{}});
   if(error)throw Error("Messaging unavailable");
   const {api}=await messagingSession(user.id);
   const room=await api.request(owner);
   if(room.peer!==owner)throw Error("Messaging unavailable");
   await api.send(room,{text,storyId:id});
   input.value="";
   input.blur();
   status="Reply sent";
 }catch(error){
   status=({
     "Wait for the recipient to accept":"Wait for them to accept your message request.",
     "Recipient not enrolled":"They need to open Messages before you can reply.",
     "Story unavailable":"This story is no longer available.",
     "Sign in again":"Sign in to Goongram again to reply."
   })[error.message]||"Couldn’t send your reply. Please try again.";
 }finally{
   busy=false;
   input.readOnly=false;
   send.textContent="Send";
   notify(status);
 }
};
notify();
