// Delivery is independent of chat rendering. Signals are hints, never data.
// Fold bursts into a single pass, including signals received during a transfer.
export function startDelivery({api,store,sync,active,deliverPending=true}){
 let stopped=false,running=false,requested=false,next=0,deferred=null;
 const live=()=>!stopped&&active();
 const check=row=>store.checkRevision(row);
 const tick=async()=>{
  if(!live()||running)return;
  const wait=next-Date.now();
  if(wait>0){
   if(requested&&deferred===null)deferred=setTimeout(()=>{deferred=null;void tick();},wait);
   return;
  }
  const force=requested;
  requested=false;
  next=Date.now()+2500;
  running=true;
  try{
   const tasks=[()=>sync({force})];
   if(api)tasks.push(()=>api.redeliver(check,live));
   if(api&&deliverPending)tasks.push(()=>api.deliverPending(check,live));
   await Promise.allSettled(tasks.map(async task=>task()));
  }finally{
   running=false;
   if(requested&&live())void tick();
  }
 };
 const wake=()=>{requested=true;void tick();};
 const events=["online","pageshow","focus"];
 const timer=setInterval(tick,20000);
 for(const event of events)window.addEventListener(event,tick);
 document.addEventListener("visibilitychange",tick);
 void tick();
 return {wake,stop(){
  stopped=true;clearInterval(timer);clearTimeout(deferred);
  for(const event of events)window.removeEventListener(event,tick);
  document.removeEventListener("visibilitychange",tick);
 }};
}

// A transient authentication, storage or network error on page load should
// not leave a signed-in browser permanently disconnected until the next visit.
export function retryStartup(start){
 let delay=2000,timer=null,running=false,finished=false;
 const stop=()=>{
  finished=true;
  clearTimeout(timer);
  window.removeEventListener("online",attempt);
  window.removeEventListener("pageshow",attempt);
 };
 async function attempt(){
  if(finished||running)return;
  running=true;
  clearTimeout(timer);
  try{await start();stop();}
  catch{
   if(finished)return;
   timer=setTimeout(attempt,delay);
   delay=Math.min(60000,delay*2);
  }finally{running=false;}
 }
 window.addEventListener("online",attempt);
 window.addEventListener("pageshow",attempt);
 void attempt();
 return stop;
}
