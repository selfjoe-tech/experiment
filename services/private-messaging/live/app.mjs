const looks=new Map(), styling=new Set();
let queuedLooks=false;
function dress(node,owner,part){
 const name=username(owner);
 if(!name||name==="Account")return node;
 if(looks.has(name)){
  const sku=looks.get(name)?.[part];
  if(sku)node.dataset[part==="Avatar"?"ring":"plate"]=sku;
  return node;
 }
 styling.add({name,node,part});
 if(!queuedLooks){
  queuedLooks=true;
  setTimeout(async()=>{
   queuedLooks=false;
   const all=[...styling];styling.clear();
   const users=[...new Set(all.map(row=>row.name))];
   for(let i=0;i<users.length;i+=60){
    const group=users.slice(i,i+60);
    try{
     const res=await fetch("https://www.goongram.com/api/rewards/styles",{method:"POST",credentials:"omit",body:JSON.stringify(group)});
     if(!res.ok)continue;
     const items=await res.json();
     for(const n of group)looks.set(n,Object.hasOwn(items,n)?items[n]:{});
    }catch{}
   }
   for(const row of all){
    const sku=looks.get(row.name)?.[row.part];
    if(sku)row.node.dataset[row.part==="Avatar"?"ring":"plate"]=sku;
   }
  },80);
 }
 return node;
}

import {client,messagingSession,storyReference} from "./session.mjs";
import {migrateHistory} from "../account-access.mjs";
import {startDelivery} from "../delivery-runner.mjs";
const root=document.getElementById("root"), E=(tag,cls="",txt)=>{const n=document.createElement(tag);n.className=cls;if(txt)n.textContent=txt;return n;};
const B=(parent,txt,fn,cls="secondary")=>{const b=E("button",cls,txt);b.type="button";b.onclick=()=>run(fn);parent.append(b);return b;};
const input=(parent,label,type="text")=>{const l=E("label","field",label),i=E("input");i.type=type;i.autocomplete="off";l.append(i);parent.append(l);return i;};
let unread={total:0,rooms:{}},seenSeq=null;
const badge=n=>n>20?"20+":String(n);
const unreadIn=c=>unread.rooms[c.id]?.count||0;
let closeSession=null,worker=null,channel=null,refreshQueued=false,notifications=false;let account=null,recovery=null,api=null,trust=null,rooms=[],names=new Map(),room=null,rows=[],timer=null,generation=0,busy=false,refreshing=false,reply=null,edit=null,attachment=[],lastTyping=0,peerState={},requestTab=false,loadedBefore=null,photoUrls=[],status=null,listNode=null,thread=null,head=null,timeline=null,composer=null,draft=null,context=null,search=null;
const rpc=async(name,args)=>{const r=await client.rpc(name,args);if(r.error)throw Error("Request rejected or unavailable");return r.data;};
const ui=(action,args={})=>rpc("dm_ui_v1",{action,args});

const msg=text=>{if(status)status.textContent=text;const old=document.getElementById("chat-toast");old?.remove();if(text&&root.classList.contains("app")){const toast=E("div","chat-toast",text);toast.id="chat-toast";toast.setAttribute("role","status");root.append(toast);setTimeout(()=>toast.remove(),4500);}};
async function run(fn){if(busy)return;busy=true;try{await fn();}catch(error){
 msg("Action could not be completed. Please try again.");
 }finally{busy=false;if(refreshQueued&&!refreshing&&!document.hidden){refreshQueued=false;void refresh();}}}
let references=new AbortController();
function clean(){references.abort();references=new AbortController();photoUrls.forEach(URL.revokeObjectURL);photoUrls=[];}
function clearSession(){generation++;closeSession?.();closeSession=null;worker?.stop();worker=null;clearInterval(timer);if(channel){void client.removeChannel(channel);channel=null;}unread={total:0,rooms:{}};seenSeq=null;notifications=false;refreshQueued=false;clean();account=null;recovery=null;api=null;trust=null;room=null;rows=[];rooms=[];names.clear();previews.clear();avatars.clear();prefs.clear();reply=edit=null;attachment=[];document.title="Goongram Messages";}
function panel(title,description){root.className="";root.replaceChildren();const p=E("section","login-panel");p.append(E("h1","",title),E("p","sub",description));status=E("p","status");p.append(status);root.append(p);return p;}
function mainLink(path="/"){return "https://goongram.com"+path;}
function unavailable(title,description,signIn=false){clearSession();const p=panel(title,description);const a=E("a","primary",signIn?"Log in on Goongram":"Back to Goongram");a.href=mainLink(signIn?"/auth/login":"/");p.append(a);}
async function boot(){
 const p=panel("Messages","Opening your chats…");
 try{
  const {data:{user},error}=await client.auth.getUser();
  if(error||!user||user.is_anonymous){unavailable("Messages","Log in on Goongram to open your messages.",true);return;}
  await ui("account");
  account=user.id;
  ({recovery,trust,api,close:closeSession}=await messagingSession(account));
  await start();
 }catch{const errorPanel=panel("Messages","Could not open chats. Try refreshing the page.");B(errorPanel,"Try again",()=>location.reload(),"primary");}
}
const resumeInbox=()=>{if(!document.hidden&&api)void refresh();};
document.addEventListener("visibilitychange",resumeInbox);
window.addEventListener("online",resumeInbox);
window.addEventListener("pageshow",resumeInbox);
async function hiddenAlert(){
 if(!notifications||seenSeq===null||!api)return;
 const token=generation;
 try{
  const {latest}=await rpc("dm_unread_counts_v1",{});
  if(token!==generation||!document.hidden||BigInt(latest)<=seenSeq)return;
  const note=new Notification("Goongram Messages",{body:"You have a new message.",tag:"goongram-message"});
  seenSeq=BigInt(latest);
  note.onclick=()=>{window.focus();note.close();};
 }catch{}
}
async function start(){clearInterval(timer);notifications="Notification" in window&&Notification.permission==="granted";layout();const session=generation;
 await refresh();
 if(session!==generation)return;
 const active=()=>session===generation;

 worker?.stop();
 worker=null;
 recovery.then(reader=>{
   if(!reader||!active())return;
   const migrate=migrateHistory(reader,active);
   worker=startDelivery({active,sync:async options=>{
     await migrate(options);
     if(active()&&!document.hidden)await refresh();
   }});
 });
 const target=new URL(location.href).searchParams.get("to");if(target){history.replaceState(null,"",location.pathname);await lookup(target); }timer=setInterval(()=>{if(!document.hidden&&!busy){void refresh();}},6000);try{await client.realtime.setAuth();channel=client.channel("dm-account:"+account,{config:{private:true}}).on("broadcast",{event:"delivery-needed"},()=>{if(active())worker?.wake();}).on("broadcast",{event:"refresh"},()=>{if(document.hidden){void hiddenAlert();return;}if(refreshing||busy)refreshQueued=true;else void refresh();}).subscribe();}catch{}}
let prefs=new Map(),avatars=new Map(),previews=new Map(),filter="all",filterControl=null;
const pref=(id)=>prefs.get(id)||{};
const preferences=(action,args={})=>rpc("dm_conversation_preferences_v1",{action,args});
const paths={plus:"M12 5v14M5 12h14",back:"m15 18-6-6 6-6",more:"M5 12h.01M12 12h.01M19 12h.01",search:"M21 21l-4.5-4.5M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z",home:"m3 10 9-7 9 7v10h-6v-6H9v6H3Z",chat:"M21 11.5a8.5 8.5 0 0 1-8.5 8.5 10 10 0 0 1-4-.8L3 21l1.8-5.5A8.5 8.5 0 1 1 21 11.5Z",profile:"M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",media:"M3 3h18v18H3ZM3 17l6-6 4 4 3-3 5 5",close:"M6 6l12 12M18 6 6 18"};
function glyph(kind){const svg=document.createElementNS("http://www.w3.org/2000/svg","svg"),p=document.createElementNS("http://www.w3.org/2000/svg","path");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");p.setAttribute("d",paths[kind]||paths.more);svg.append(p);return svg;}
function icon(parent,label,kind,fn,cls="icon"){const b=B(parent,"",fn,cls);b.append(glyph(kind));b.setAttribute("aria-label",label);b.title=label;return b;}
function avatar(owner,large=false){const n=E("div","avatar"+(large?" large":""));n.textContent=username(owner)[0].toUpperCase();const url=avatars.get(owner);if(url){const img=E("img");img.src=url;img.alt="";img.referrerPolicy="no-referrer";img.onerror=()=>img.remove();n.append(img);}return dress(n,owner,"Avatar");}
function layout(){root.replaceChildren();root.className="app"; const inbox=E("section","inbox"),ih=E("header","inbox-head");icon(ih,"New chat","plus",newChat);ih.append(E("h1","","Chat"));const filterSelect=E("select","filter");filterSelect.setAttribute("aria-label","Filter chats");for(const [v,t] of [["all","All"],["unread","Unread"],["requests","Requests"],["archived","Archived"]]){const o=E("option","",t);o.value=v;filterSelect.append(o);}filterControl=filterSelect;filterSelect.value=filter;filterSelect.onchange=()=>{filter=filterSelect.value;renderList();};ih.append(filterSelect);inbox.append(ih);inbox.append(E("p","preview-note","Goongram manages encryption so you can read chats wherever you sign in."));const sl=E("label","search");const magnifier=E("span","search-icon");magnifier.append(glyph("search"));sl.append(magnifier);search=E("input");search.placeholder="Search";search.setAttribute("aria-label","Search chats");search.oninput=renderList;sl.append(search);inbox.append(sl);listNode=E("div","chats");status=E("p","preview-note");status.setAttribute("role","status");inbox.append(listNode,status);
 thread=E("section","thread");head=E("header","thread-head");timeline=E("div","timeline");composer=E("div","composer-area");context=E("div","context");const form=E("form");draft=E("textarea");draft.rows=1;draft.placeholder="Message";draft.maxLength=5000;draft.setAttribute("aria-label","Message");const file=E("input");file.type="file";file.accept="image/jpeg,image/png,image/webp";file.multiple=true;file.hidden=true;const attachButton=icon(form,"Attach photos","plus",()=>file.click());attachButton.id="attach-photo";form.append(file,draft);const send=E("button","send","Send");send.type="submit";form.append(send);composer.append(context,form);thread.append(head,timeline,composer);root.append(inbox,thread);
 file.onchange=()=>{attachment=Array.from(file.files).slice(0,4);if(attachment.some(f=>f.size>5*1024*1024)){attachment=[];msg("Maximum 5 MiB per photo.");}renderContext();file.value="";};
 draft.oninput=()=>{resizeDraft();if(room?.status==="accepted"&&Date.now()-lastTyping>4500){lastTyping=Date.now();void ui("typing",{conversation_id:room.id}).catch(()=>{});}};
 draft.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}};
 form.onsubmit=e=>{e.preventDefault();if(busy){msg("Please wait for the current action to finish, then tap Send again.");return;}void run(async()=>{if(!room||!(room.status==="accepted"||room.status==="pending"&&Number(room.last_seq||0)===0))return;const text=draft.value.trim();if(!text&&!attachment.length)return;if(edit){if(attachment.length)throw Error("Cannot add photos to edit");await api.edit(room,edit,text);}else{const photos=await Promise.all(attachment.map(async f=>({bytes:new Uint8Array(await f.arrayBuffer()),mime:f.type})));const sent=await api.send(room,{text,replyTo:reply?.id,photos});if(room.status==="pending"){room={...room,requester:account,last_seq:sent.seq};renderThread();}}resetComposer();await refresh();});};renderThread();}
function resetComposer(){reply=edit=null;attachment=[];if(draft)draft.value="";renderContext();}
function resizeDraft(){
 draft.style.height="auto";
 draft.style.height=Math.min(128,Math.max(40,draft.scrollHeight))+"px";
}
function renderContext(){
 resizeDraft();
 context.replaceChildren();
 context.hidden=!reply&&!edit&&!attachment.length;
 if(context.hidden)return;
 const preview=E("div","reply-preview");
 preview.append(E("strong","",edit?"Editing message":reply?"Replying to "+(reply.sender===account?"yourself":username(reply.sender)):"Attachments"),
   E("span","",edit?.body?.text||reply?.body?.text||(reply?"Photo":attachment.length+" attached")));
 context.append(preview);
 icon(context,"Cancel","close",()=>{if(edit)resetComposer();else{if(reply)reply=null;else attachment=[];renderContext();}draft.focus();});
}
const username=id=>names.get(id)||"Account";
function rememberPerson(p){names.set(p.id,p.username);try{const u=new URL(p.avatar_url);if(u.origin==="https://media.goongram.com"&&!u.username&&!u.password)avatars.set(p.id,u.href);}catch{}}
function newChat(){const {d,close}=dialog("New message");d.classList.add("recipient-picker");const field=E("label","recipient-search");field.append(E("span","","To:"));const i=E("input");i.placeholder="Search username";i.setAttribute("aria-label","Search username");field.append(i);d.append(field);const result=E("div","recipient-results");d.append(result);let serial=0,timer;
 async function load(){const n=++serial;try{const people=await ui("directory",{query:i.value.trim().replace(/^@/,"")});if(n!==serial||!d.isConnected)return;result.replaceChildren();for(const p of people){rememberPerson(p);const b=E("button","recipient-row");b.type="button";b.append(avatar(p.id));const label=E("span","recipient-name");label.append(E("strong","",p.username),E("small","","@"+p.username));b.append(label);b.onclick=()=>run(async()=>{await openPeer(p);close();});result.append(b);}if(!people.length)result.append(E("p","list-empty","No matching accounts"));}catch{if(n===serial&&d.isConnected)result.replaceChildren(E("p","list-empty","Could not load accounts"));}}
 i.oninput=()=>{clearTimeout(timer);timer=setTimeout(load,180);};d.addEventListener("close",()=>{serial++;clearTimeout(timer);});i.focus();void load();}
async function openPeer(peer){rememberPerson(peer);const res=await api.request(peer.id);if(pref(res.id).deleted_through!=null||pref(res.id).archived)await preferences("archive",{conversation_id:res.id,value:false});const selected={...res,peer:peer.id};filter=selected.status==="pending"&&Number(selected.last_seq)>0?"requests":"all";if(filterControl)filterControl.value=filter;await select(selected);return true;}
async function lookup(value){const u=String(value||"").trim().replace(/^@/,"");if(!u)return;const found=await ui("search",{username:u});if(!found.length){msg("Account unavailable for messaging.");return;}return openPeer(found[0]);}
function visible(c){const p=pref(c.id);return (p.deleted_through==null||Number(c.last_seq)>Number(p.deleted_through))&&(filter==="archived"?p.archived:filter==="requests"?c.status==="pending"&&Number(c.last_seq)>0&&c.requester!==account&&!p.archived:filter==="unread"?unreadIn(c)>0&&!p.archived:(c.status!=="pending"||c.requester===account||Number(c.last_seq)>0)&&!p.archived);}
function renderList(){if(!listNode)return;listNode.replaceChildren();const q=search.value.trim().toLowerCase();for(const c of rooms.filter(c=>visible(c)&&username(c.peer).toLowerCase().includes(q))){const b=E("button","chat"+(c.id===room?.id?" active":""));b.append(avatar(c.peer));const t=E("div","chat-copy");t.append(dress(E("strong","",username(c.peer)),c.peer,"Nameplate"),E("small","",c.status==="accepted"?(previews.get(c.id)?.text|| (Number(c.last_seq)>0?"Conversation":"Start chatting")):c.status==="pending"?(Number(c.last_seq)===0?"Start chatting":c.requester===account?"Request sent":"Incoming message request"):c.status));b.append(t);if(unreadIn(c))b.append(E("span","unread-count",badge(unreadIn(c))));b.onclick=()=>run(()=>select(c));listNode.append(b);}if(!listNode.children.length)listNode.append(E("p","list-empty",q?"No matching chats":filter==="requests"?"No requests":filter==="archived"?"No archived chats":filter==="unread"?"No unread messages":"No conversations yet"));document.title=(unread.total?"("+badge(unread.total)+") ":"")+"Goongram Messages";}
async function select(c){room=c;rows=[];loadedBefore=null;peerState={};resetComposer();root.classList.add("open");renderThread();void refresh();}
async function refresh(){if(!api)return;if(refreshing){refreshQueued=true;return;}refreshing=true;const token=generation,selected=room?.id;try{const [inbox,people,settings,counts]=await Promise.all([api.inbox(),ui("names"),preferences("list"),rpc("dm_unread_counts_v1",{include_rooms:true}).catch(()=>null)]);if(token!==generation)return;prefs=new Map(settings.map(p=>[p.conversation_id,p]));if(counts){
 unread=counts;
 const incoming=inbox.some(c=>unreadIn(c)&&!pref(c.id).muted&&c.id!==selected&&seenSeq!==null&&BigInt(counts.rooms[c.id].latest)>seenSeq);
 if(seenSeq===null||BigInt(counts.latest)>seenSeq)seenSeq=BigInt(counts.latest);
 if(incoming){
   msg("New message");
   if(notifications&&"Notification" in window&&Notification.permission==="granted"){
    try{const note=new Notification("Goongram Messages",{body:"You have a new message.",tag:"goongram-message"});note.onclick=()=>{window.focus();note.close();};}catch{}
   }
 }
}rooms=inbox;for(const p of people)rememberPerson(p);renderList();await Promise.all(inbox.slice(0,20).map(async c=>{const m=c.preview_message;if(!m){previews.delete(c.id);return;}const stamp=m.id+":"+m.version+":"+m.envelope;if(m.delivery_pending&&m.sender!==account){previews.set(c.id,{stamp,text:"Message pending"});return;}const old=previews.get(c.id);if(old?.stamp===stamp)return;try{const row=await api.preview(c);if(token!==generation)return;await trust.checkRevision(row);const text=row.unsent_at?"Message unsent":row.body?.text|| (row.body?.photos?.length?"Photo":"Message");previews.set(c.id,{stamp,text:(row.sender===account?"You: ":"")+text});}catch{if(token===generation)previews.delete(c.id);}}));if(token!==generation)return;renderList();if(selected&&room?.id===selected){const current=rooms.find(c=>c.id===selected);if(!current&&room.status==="pending"&&Number(room.last_seq||0)===0)return;if(!current||(pref(current.id).deleted_through!=null&&Number(current.last_seq)<=Number(pref(current.id).deleted_through))){room=null;rows=[];renderThread();return;}room=current;const [recent,state]=await Promise.all([api.fetch(current),ui("state",{conversation_id:current.id})]);if(token!==generation||room?.id!==selected)return;const verified=[];for(const row of recent){if(!row.locked){try{await trust.checkRevision(row);}catch{row.body=null;row.locked=true;}}verified.push(row);}const previousSignature=JSON.stringify([rows.map(r=>[r.id,r.version,r.locked,r.needsHistory,r.unsent_at]),peerState,head.dataset.roomStatus]);const oldCount=rows.length;let combined=verified;while(combined.length<Math.min(oldCount,300)&&combined.length%100===0&&combined.length){const older=await api.fetch(current,combined.at(-1).seq);if(!older.length)break;for(const r of older)if(!r.locked)try{await trust.checkRevision(r);}catch{r.body=null;r.locked=true;}combined=[...combined,...older];if(older.length<100)break;}if(token!==generation||room?.id!==selected)return;rows=combined;peerState=state;const nextSignature=JSON.stringify([rows.map(r=>[r.id,r.version,r.locked,r.needsHistory,r.unsent_at]),peerState,room.status]);if(previousSignature!==nextSignature)renderThread();const latest=verified[0];if(!document.hidden&&root.classList.contains("open")&&latest&&!latest.locked&&!rows.some(r=>r.sender!==account&&(r.delivery_pending||r.locked)&&Number(r.seq)>Number(room.last_read_seq||0))&&Number(latest.seq)>Number(room.last_read_seq))await api.read(room,latest).then(()=>{if(token===generation&&room?.id===selected){unread.total=Math.max(0,unread.total-unreadIn(room));delete unread.rooms[selected];renderList();}}).catch(()=>{});}}catch{if(token===generation){try{await ui("account");msg("Connection interrupted. Retrying while this page is open.");}catch{clean();rows=[];if(timeline)timeline.replaceChildren(E("div","empty","Messaging session unavailable. Sign in again."));if(composer)composer.hidden=true;}}}finally{refreshing=false;if(refreshQueued&&!busy&&!document.hidden){refreshQueued=false;queueMicrotask(()=>void refresh());}}}
function mentions(n,text){for(const s of text.split(/(@[A-Za-z0-9_.]{1,30})/g)){if(/^@[A-Za-z0-9_.]{1,30}$/.test(s)){const a=E("a","",s);a.href="https://goongram.com/"+encodeURIComponent(s.slice(1));a.target="_blank";a.rel="noopener noreferrer";n.append(a);}else n.append(document.createTextNode(s));}}
function attachStory(bubble,row){
 const id=row.body.storyId, owner=row.sender===account?room.peer:account;
 const signal=references.signal;
 const card=E("div","story-reference");
 const label=E("span","story-label",row.sender===account?"You replied to their story":"Replied to your story");
 const preview=E("a","story-preview","Loading story…");
 card.append(label,preview);
 bubble.append(card);
 let timeout;
 function unavailable(text){
   if(signal.aborted)return;
   clearTimeout(timeout);
   preview.removeAttribute("href");
   preview.classList.add("story-expired");
   preview.textContent=text;
 }
 async function show(){
   try{
     const story=await storyReference(id,account,owner,signal);
     if(signal.aborted||!preview.isConnected)return;
     preview.href="https://www.goongram.com/stories/"+encodeURIComponent(story.username)+"?story="+id;
     preview.setAttribute("aria-label","Open "+story.username+"’s story");
     preview.replaceChildren();
     timeout=setTimeout(()=>unavailable("Story expired"),Math.max(0,Date.parse(story.expires)-Date.now()));
     if(story.kind==="text"){preview.textContent=story.body;return;}
     if(!story.src)return unavailable("Story unavailable");
     const video=story.kind==="video";
     const media=E(video?"video":"img");
     if(video){
       media.muted=true;media.playsInline=true;media.preload="metadata";
       preview.append(E("span","story-play","▶"));
     }else media.alt="Story photo";
     media.onerror=()=>unavailable("Story unavailable");
     media.src=story.src+(video?"#t=0.1":"");
     preview.append(media);
   }catch(error){unavailable(error.message==="Story unavailable"?"Story unavailable":"Preview unavailable");}
 }
 const observer=new IntersectionObserver(entries=>{
   if(entries.some(e=>e.isIntersecting)){observer.disconnect();void show();}
 },{root:timeline,rootMargin:"150px"});
 observer.observe(card);
 signal.addEventListener("abort",()=>{observer.disconnect();clearTimeout(timeout);},{once:true});
}
function recoveryActions(b,row){
 const mine=row.sender===account;
 if(row.delivery_pending&&mine){
   b.append(E("p","","Your first message hasn’t reached this person."));
   B(b,"Write a replacement",()=>{
     const target=room,session=generation;
     const {d,close}=dialog("Replace undelivered message");
     d.append(E("p","","Sending replaces the original message request. Only this new text will be delivered."));
     const input=E("textarea");
     input.maxLength=5000;input.placeholder="New message";input.setAttribute("aria-label","New message");
     d.append(input);
     B(d,"Send replacement",async()=>{
       if(!input.value.trim()||session!==generation||room?.id!==target.id)return;
       await api.replacePending(target,row,input.value);
       close();
       if(session===generation)await refresh();
     },"primary");
     input.focus();
   });
   return;
 }
 if(row.delivery_pending)b.append(E("p","","This older request hasn’t been delivered yet."));
 else if(!row.needsHistory)b.append(E("p","","Couldn’t load this message. We’ll try again."));
 else b.append(E("p","",mine?"This older message has no saved copy.":"This older message has no saved copy. You can ask for it again."));
 B(b,"Retry",async()=>{worker?.wake();await refresh();});
 if(!mine&&row.needsHistory&&room.status==="accepted"){
   B(b,"Draft resend request",()=>{
     if(draft.value||attachment.length||reply||edit){msg("Finish your current draft first.");return;}
     draft.value="I couldn’t read your earlier message. Could you send it again?";
     renderContext();draft.focus();
   });
 }
}
function renderThread(){clean();head.replaceChildren();timeline.replaceChildren();icon(head,"Back to chats","back",()=>{root.classList.remove("open");room=null;rows=[];renderThread();renderList();},"back icon");if(!room){head.hidden=true;const empty=E("div","empty start-chat");const mark=E("div","start-mark");mark.append(glyph("chat"));empty.append(mark,E("h2","","Start conversation"),E("p","","Choose from your existing conversations, or start a new one."));B(empty,"New chat",newChat,"primary");timeline.append(empty);composer.hidden=true;return;}head.hidden=false;const who=E("button","thread-person");who.type="button";who.onclick=()=>run(chatDetails);who.append(avatar(room.peer));const id=E("span","identity");id.append(dress(E("strong","",username(room.peer)),room.peer,"Nameplate"),E("small","",peerState.typing?"Typing…":""));who.append(id);head.append(who);icon(head,"Conversation options","more",chatDetails);head.dataset.roomStatus=room.status;const initial=room.status==="pending"&&Number(room.last_seq||0)===0;const pending=room.status==="pending"&&!initial;const photoControl=document.getElementById("attach-photo");if(photoControl)photoControl.hidden=room.status!=="accepted";
 if(!initial&&!pending&&room.status!=="accepted"){composer.hidden=true;timeline.append(E("div","empty","Conversation unavailable"));return;}
 composer.hidden=!(room.status==="accepted"||initial);timeline.append(E("div","notice",initial?"Send one message to start the conversation.":pending?"Message request":"Goongram manages encryption so you can read chats wherever you sign in."));
 if(pending){const n=E("div","request-banner");n.append(E("p","",room.requester===account?"Waiting for the recipient to accept your message.":"Accept to continue this conversation."));if(room.requester!==account){B(n,"Accept",async()=>{await api.accept(room);await refresh();},"primary");B(n,"Decline",async()=>{await api.decline(room);await refresh();});}timeline.append(n);}
 if(rows.length>=100&&rows.length<300)B(timeline,"Load older messages",async()=>{const oldest=rows.at(-1);const older=await api.fetch(room,oldest.seq);for(const r of older)if(!r.locked)try{await trust.checkRevision(r);}catch{r.locked=true;r.body=null;}rows.push(...older.filter(r=>!rows.some(x=>x.id===r.id)));renderThread();});
 for(const row of [...rows].reverse()){const line=E("div","message"+(row.sender===account?" mine":"")),b=E("div","bubble");line.id="message-"+row.id;if(row.unsent_at)b.textContent="Message unsent";else if(row.locked||!row.body)recoveryActions(b,row);else{if(row.body.storyId)attachStory(b,row);if(row.body.replyTo){const original=rows.find(r=>r.id===row.body.replyTo);b.append(E("div","quote",original?.body?.text||"Original message unavailable"));}if(row.body.forwarded)b.append(E("div","meta","Forwarded"));mentions(b,row.body.text);for(const p of row.body.photos)B(b,"Open photo",async()=>{const bytes=await api.photo(room,row,p);const url=URL.createObjectURL(new Blob([bytes],{type:p.mime}));photoUrls.push(url);const im=E("img");im.src=url;im.alt="Photo";b.append(im);});if(row.delivery_pending)b.append(E("div","meta","Sending…"));if(row.edited_at)b.append(E("div","meta","Edited"));}line.append(b);B(line,"⋯",()=>options(row),"more");timeline.append(line);}
 const recent=rows[0];if(recent?.sender===account&&!recent.delivery_pending&&Number(peerState.peer_read_seq)>=Number(recent.seq))timeline.append(E("div","day","Seen"));timeline.scrollTop=timeline.scrollHeight;}
function dialog(title){const d=E("dialog");d.className="dialog-body";const top=E("div","dialog-head");top.append(E("h2","",title));const close=()=>{d.close();d.remove();};const closeButton=icon(top,"Close","close",close);closeButton.onclick=close;d.append(top);let outsidePointer=null,backdropReady=false;const outside=e=>{const r=d.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};d.addEventListener("pointerdown",e=>{backdropReady=false;outsidePointer=e.isPrimary&&e.button===0&&outside(e)?e.pointerId:null;});d.addEventListener("pointerup",e=>{backdropReady=outsidePointer===e.pointerId&&outside(e);outsidePointer=null;});d.addEventListener("pointercancel",()=>{outsidePointer=null;backdropReady=false;});d.addEventListener("click",e=>{if(backdropReady&&outside(e)){e.stopPropagation();close();}backdropReady=false;});d.addEventListener("close",()=>d.remove(),{once:true});root.append(d);d.showModal();return {d,close};}
function confirmDialog(message){
 const {d,close}=dialog("Confirm");d.classList.add("confirmation-dialog");d.append(E("p","confirm-copy",message));
 return new Promise(resolve=>{let confirmed=false;d.addEventListener("close",()=>resolve(confirmed),{once:true});const actions=E("div","confirm-actions");const cancel=E("button","secondary","Cancel");cancel.type="button";cancel.onclick=close;const proceed=E("button","primary","Confirm");proceed.type="button";proceed.onclick=()=>{confirmed=true;close();};actions.append(cancel,proceed);d.append(actions);});
}
function options(row){const {d,close}=dialog("Message options");const age=Date.now()-Date.parse(row.created_at);const act=(label,fn)=>B(d,label,async()=>{close();await fn();});if(row.body&&!row.locked&&!row.unsent_at){act("Reply",()=>{resetComposer();reply=row;renderContext();draft.focus();});act("Forward",()=>{const pick=dialog("Forward to");for(const c of rooms.filter(r=>r.status==="accepted"))B(pick.d,username(c.peer),async()=>{if(row.body.photos.length&&!await confirmDialog("Forward the photos to this conversation?"))return;pick.close();await api.forward(c,row,room);await refresh();});});if(row.sender===account&&!row.delivery_pending&&age>=0&&age<15*60000)act("Edit",()=>{resetComposer();edit=row;draft.value=row.body.text;renderContext();draft.focus();});}if(row.sender===account&&!row.unsent_at&&age>=0&&age<30*60000)act("Delete for everyone",async()=>{await api.unsend(room,row);await refresh();});if(row.sender!==account&&!row.unsent_at)act("Report message",()=>reportMessage(row));act("Delete for me",async()=>{await api.hide(room,row);rows=rows.filter(r=>r.id!==row.id);await refresh();});}
async function changePreference(action,value){if(!room)return;const current=room;await preferences(action,{conversation_id:current.id,...(typeof value==="boolean"?{value}:{})});if(action==="delete"||action==="archive"&&value){room=null;rows=[];root.classList.remove("open");renderThread();}if(action==="clear"){rows=[];renderThread();}await refresh();}
function chatDetails(){if(!room)return;const current=room,{d,close}=dialog("");d.classList.add("details-dialog");d.replaceChildren();const top=E("div","details-top");icon(top,"Close details","back",close);d.append(top);const person=E("div","details-person");person.append(avatar(current.peer,true),E("h2","",username(current.peer)),E("p","sub","@"+username(current.peer)));d.append(person);const actions=E("div","detail-actions");const profile=E("a","detail-action");profile.href=mainLink("/"+encodeURIComponent(username(current.peer)));const profileCircle=E("span","action-circle");profileCircle.append(glyph("profile"));profile.append(profileCircle,E("span","","Profile"));actions.append(profile);const gift=E("a","detail-action");gift.href=mainLink("/store?to="+encodeURIComponent(username(current.peer)));const gc=E("span","action-circle","GC");gift.append(gc,E("span","","Send gift"));actions.append(gift);const more=E("button","detail-action");const moreCircle=E("span","action-circle");moreCircle.append(glyph("more"));more.append(moreCircle,E("span","","More"));more.onclick=()=>moreOptions(d,close);actions.append(more);d.append(actions);const media=B(d,"Media, links, docs",()=>{close();mediaGallery();},"detail-row");const mediaIcon=E("span","row-icon");mediaIcon.append(glyph("media"));media.prepend(mediaIcon);media.append(E("span","chevron","›"));const n=E("p","details-note","Goongram manages encryption so you can read chats wherever you sign in.");d.append(n);}
function moreOptions(parent,close){const existing=parent.querySelector(".more-popover");if(existing){existing.remove();return;}const current=room,p=pref(current.id),menu=E("div","more-popover");const add=(name,fn,danger=false)=>B(menu,name,async()=>{menu.remove();close();await fn();},danger?"danger":"");add(p.muted?"Unmute":"Mute",()=>changePreference("mute",!p.muted));add(p.archived?"Unarchive":"Archive",()=>changePreference("archive",!p.archived));add("Search",searchThread);add("Block messages",async()=>{if(await confirmDialog("Block messages from this account?")){await api.block(current.peer);await refresh();}},true);add("Report user",()=>{const selected=rows.find(r=>r.sender!==account&&!r.unsent_at);if(selected)reportMessage(selected);else msg("No received message to report yet.");},true);add("Clear conversation",async()=>{if(await confirmDialog("Clear this conversation for you only?"))await changePreference("clear");},true);add("Delete conversation",async()=>{if(await confirmDialog("Delete this conversation from your inbox? The other person keeps their messages."))await changePreference("delete");},true);parent.append(menu);const dismiss=e=>{if(!menu.contains(e.target)&&!e.target.closest?.(".detail-action"))menu.remove();};parent.addEventListener("pointerdown",dismiss);parent.addEventListener("close",()=>parent.removeEventListener("pointerdown",dismiss),{once:true});}
function searchThread(){const {d}=dialog("Search conversation"),i=input(d,"Search messages"),result=E("div","search-results");d.append(result);const render=()=>{result.replaceChildren();const q=i.value.trim().toLowerCase();if(!q)return;for(const r of rows.filter(r=>r.body?.text?.toLowerCase().includes(q))){const b=B(result,r.body.text,()=>{d.close();d.remove();const node=document.getElementById("message-"+r.id);node?.scrollIntoView({block:"center"});},"search-result");b.title=r.body.text;}if(!result.children.length)result.append(E("p","sub","No matches in loaded messages."));};i.oninput=render;i.focus();}
function linksFrom(text){return (text.match(/https?:\/\/[^\s<>"']+/gi)||[]).flatMap(s=>{try{const u=new URL(s);return ["http:","https:"].includes(u.protocol)?[u.href]:[];}catch{return [];}});}
function mediaGallery(){const current=room,{d,close}=dialog("Media, links, docs");d.classList.add("gallery-dialog");const tabs=E("div","gallery-tabs"),grid=E("div","gallery-grid");d.append(tabs,grid);let epoch=0;async function show(type){const token=++epoch;grid.replaceChildren();for(const b of tabs.children)b.classList.toggle("active",b.dataset.type===type);if(type==="docs"){grid.append(E("p","sub","No documents. Document uploads are not supported."));return;}if(type==="links"){for(const url of [...new Set(rows.flatMap(r=>linksFrom(r.body?.text||"")))]){const a=E("a","gallery-link",url);a.href=url;a.target="_blank";a.rel="noopener noreferrer";grid.append(a);}if(!grid.children.length)grid.append(E("p","sub","No links in loaded messages."));return;}const items=rows.flatMap(r=>(r.body?.photos||[]).map(p=>({r,p})));if(!items.length){grid.append(E("p","sub","No photos in loaded messages."));return;}for(const {r,p} of items){const tile=E("button","gallery-tile","Photo");tile.type="button";tile.onclick=()=>{const img=tile.querySelector("img");if(img){const full=dialog("Photo");const copy=E("img","full-photo");copy.src=img.src;copy.alt="Photo";full.d.append(copy);}};grid.append(tile);try{const bytes=await api.photo(current,r,p);if(token!==epoch||!d.isConnected)break;const url=URL.createObjectURL(new Blob([bytes],{type:p.mime}));galleryUrls.push(url);const img=E("img");img.src=url;img.alt="Shared photo";tile.replaceChildren(img);}catch{tile.textContent="Unavailable";}}}const galleryUrls=[];d.addEventListener("close",()=>{epoch++;galleryUrls.forEach(URL.revokeObjectURL);},{once:true});for(const [v,t] of [["media","Media"],["links","Links"],["docs","Docs"]]){const b=B(tabs,t,()=>show(v));b.dataset.type=v;}void show("media");}
client.auth.onAuthStateChange((event,session)=>{if(account&&(event==="SIGNED_OUT"||session?.user?.id&&session.user.id!==account))queueMicrotask(()=>{clearSession();location.reload();});});void boot();

function reportMessage(row){
 const rid=room?.id;if(!rid)return;
 const {d,close}=dialog("Report message");
 d.append(E("p","sub","Reporting shares the selected message reference, your account, the reported account and reason with moderators. You can optionally share a text excerpt. No photo or encryption key is included."));
 const select=E("select");select.setAttribute("aria-label","Report reason");
 for(const [value,label] of [["harassment","Harassment"],["spam","Spam"],["threat","Threat"],["nonconsensual_content","Non-consensual content"],["other","Other"]]){const o=E("option","",label);o.value=value;select.append(o);}d.append(select);
 const l=E("label","field","Share selected text with moderators"),check=E("input");check.type="checkbox";check.disabled=!row.body?.text;l.append(check);d.append(l);
 const excerpt=E("textarea");excerpt.readOnly=true;excerpt.hidden=true;excerpt.value=(row.body?.text||"").slice(0,4000);d.append(excerpt);
 check.onchange=()=>{excerpt.hidden=!check.checked;};
 const consentLabel=E("label","field","I consent to disclose the selected report information."),consent=E("input");consent.type="checkbox";consentLabel.append(consent);d.append(consentLabel);
 B(d,"Submit report",async()=>{if(!consent.checked){msg("Confirm report consent.");return;}await rpc("dm_report_v1",{args:{conversation_id:rid,message_id:row.id,version:row.version,reason:select.value,consent:true,share_excerpt:check.checked,...(check.checked?{excerpt:excerpt.value}:{})}});close();msg("Report submitted.");},"primary");
}
