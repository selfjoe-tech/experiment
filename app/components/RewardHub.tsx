"use client";
import {useEffect,useState,useRef} from "react";
import {ArrowLeft,Coins,Copy,Gift,Medal,Clock3,Check,ShoppingBag,X} from "lucide-react";
import {reward,Effect,Emblem,type Style} from "./Rewards";

const tabs={rewards:"Rewards",store:"Store",inventory:"Inventory",leaderboard:"Leaderboard",history:"History"};
const categories=["Pass","Avatar","Nameplate","Effect"];
const fmt=(v:number)=>v.toLocaleString("en-US");
type Product={label:string;sku:string;category:string;hours:number|null;cost:number|null;season:number|null};
type Wallet={code:string;sharing:boolean;listed:boolean;balance:number;until:string;pending:number;visits:number;signups:number;
 catalog:Product[];owned:string[];equipped:Style;
 gifts:{id:string;username:string;sku:string;note:string;opened:boolean}[];
 history:{id:number;username:string;kind:string;item:string;at_time:string;state:string;delta:number}[]};
type Row={username:string;score:number;rank:number;mine:boolean;avatar:string;style:Style};
const btn="rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold hover:bg-white/15 disabled:opacity-50";
const primary=btn+" !bg-[#4164df] hover:!bg-[#5376f1]";
const card="rounded-2xl border border-white/10 bg-[#141720] p-4 sm:p-6";
const field="mt-2 w-full rounded-xl border border-white/15 bg-black/30 px-3 py-3";
const fromQuery=()=>new URLSearchParams(location.search).get("to")||"";
function Preview({item}:{item:Product}){
 return <div className="relative mb-3 grid h-28 place-items-center overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_top,#293653,#0a0d17)] text-blue-200">
  {item.category==="Pass"?<Clock3 size={38}/>:item.category==="Nameplate"?<b data-plate={item.sku}>@you</b>:item.category==="Effect"?<Effect sku={item.sku} preview/>:
   <div className="grid size-14 place-items-center rounded-full bg-[#131929]" data-ring={item.sku}><Emblem sku={item.sku}/></div>}
 </div>
}
function Checkout({product,busy,close,buy,error}:{product:Product;busy:boolean;error:string;close:()=>void;buy:(args:Record<string,string>)=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const [to,setTo]=useState(fromQuery);
 const [gift,setGift]=useState(!!to);
 const [note,setNote]=useState("");
 const request=useRef("");
 useEffect(()=>{ref.current?.showModal()},[]);
 return <dialog ref={ref} aria-label="Confirm purchase" onCancel={e=>{e.preventDefault();if(!busy)close()}} onClick={e=>{if(e.target===ref.current&&!busy)close()}}
 className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,400px)] rounded-3xl bg-[#171b26] text-white backdrop:bg-black/75">
 <form className="space-y-4 p-5" onSubmit={e=>{
  e.preventDefault();request.current ||=crypto.randomUUID();
  buy({sku:product.sku,to:gift?to.trim().replace(/^@/,""):"",note:gift?note:"",request:request.current});
 }}>
 <div className="flex justify-between"><b>{product.label}{product.hours?" ad-free":""}</b><button type="button" aria-label="Close" disabled={busy} onClick={close}><X/></button></div>
 <Preview item={product}/>
 <label className="flex items-center gap-2"><input type="checkbox" checked={gift} onChange={e=>setGift(e.target.checked)}/> Send as a gift</label>
 {gift&&<><label className="block text-sm">Recipient<input className={field} value={to} placeholder="@username" required pattern="@?[a-zA-Z0-9._]{1,40}" onChange={e=>setTo(e.target.value)}/></label>
 <label className="block text-sm">Gift note (optional)<textarea className={field} maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label></>}
 <p className="text-sm text-white/60">{product.hours?"Starts immediately or extends an active pass.":"Permanent collectible."} {gift?"The recipient will see your username and note.":""}</p>
 {error&&<p role="alert">{error}</p>}
 <button className={primary+" w-full"} disabled={busy}>{busy?"Processing…":(gift?"Send":"Buy")+" for "+fmt(product.cost!)+" coins"}</button>
 </form></dialog>
}
function Board(){
 const [period,setPeriod]=useState("month"),[metric,setMetric]=useState("earned");
 const [rows,setRows]=useState<Row[]>(),[error,setError]=useState("");
 useEffect(()=>{
  let active=true;
  reward("board",{period,metric}).then(r=>{if(active)setRows(r)}).catch(e=>{if(active)setError(e.message)});
  return ()=>{active=false};
 },[period,metric]);
 const mine=rows?.find(r=>r.mine);
 return <section className={card+" space-y-5"}>
 <div className="flex flex-wrap gap-3">
 <select className={btn+" !bg-[#252a38]"} aria-label="Ranking" value={metric} onChange={e=>{setRows(undefined);setMetric(e.target.value)}}><option value="visitors">Top referrers</option><option value="earned">Top earners</option><option value="gifts">Top gifters</option></select>
 <select className={btn+" !bg-[#252a38]"} aria-label="Period" value={period} onChange={e=>{setRows(undefined);setPeriod(e.target.value)}}><option value="week">Weekly</option><option value="month">Monthly</option><option value="all">All time</option></select>
 </div>
 <p className="text-sm text-white/60">Ranked by {metric==="earned"?"referral coins earned, even after spending":metric==="visitors"?"qualified visitors":"gifts sent"}. Periods use UTC. Ties go to whoever reached the score first.</p>
 {!rows?<p>{error||"Loading standings…"}</p>:!rows.length?<p>No public scores for this period yet.</p>:<>
 <div className="grid grid-cols-3 items-end gap-2 pt-4">{rows.slice(0,3).map(r=><a key={r.rank} href={"/"+r.username} style={{order:[2,1,3][r.rank-1]}} className={"flex min-w-0 flex-col items-center gap-2 rounded-t-xl bg-gradient-to-b from-indigo-500/20 to-transparent px-1 py-4 "+(r.rank===1?"pb-10":"")}>
 <Medal className={["text-amber-300","text-slate-300","text-orange-400"][r.rank-1]}/>
 <img className="size-12 rounded-full object-cover" data-ring={["first","second","third"][r.rank-1]} alt="" src={r.avatar||"/avatar-placeholder.png"}/>
 <b className="max-w-full truncate text-sm">#{r.rank} {r.username}</b><span>{fmt(r.score)}</span></a>)}</div>
 {rows.slice(3,100).map(r=><a key={r.rank} className="flex items-center gap-4 border-t border-white/10 py-3" href={"/"+r.username}><span>#{r.rank}</span><span className="mr-auto truncate" data-plate={r.style.Nameplate}>{r.username}</span>{fmt(r.score)}</a>)}
 {mine&&<p className="fixed inset-x-4 bottom-3 z-30 mx-auto max-w-4xl rounded-xl bg-[#31499d] p-4">Your rank <b>#{mine.rank}</b> · {fmt(mine.score)}</p>}</>}
 <details className="text-sm leading-7 text-white/75"><summary className="cursor-pointer font-semibold">Monthly prizes for top earners</summary>
 First, second and third win 30, 14 and 7 ad-free days respectively, plus gold, silver and bronze avatar rings. Ranks 4–10 receive 3 days, 11–50 receive 500 coins and 51–100 receive 100 coins. Only public scores qualify. Prizes are issued after month-end.</details>
 </section>
}
export default function Hub({tab}:{tab:keyof typeof tabs}){
 const [w,set]=useState<Wallet>(),[error,fail]=useState(""),[busy,lock]=useState(false);
 const [selected,select]=useState<Product>(),[offset,page]=useState(0),[notice,say]=useState(""),[opened,open]=useState("");
 const [category,filter]=useState("Pass");
 useEffect(()=>{
  let active=true;
  reward("wallet",{offset}).then(r=>{if(active)set(r)}).catch(e=>{if(active)fail(e.message)});
  if(tab==="store"&&fromQuery())say("Choosing a gift for @"+fromQuery());
  if(tab==="inventory"&&location.search.includes("opened="))open(new URLSearchParams(location.search).get("opened")||"");
  return ()=>{active=false};
 },[offset,tab]);
 async function act(op:string,args:Record<string,unknown>){
  if(busy)return;
  lock(true);fail("");say("");
  try{
   await reward(op,args);
   try{localStorage.setItem("gg:session",String(Date.now()))}catch{}
   if(op==="open"){location.replace("/inventory?opened="+args.id);return}
   if(op==="buy"&&!args.to&&selected?.hours){location.replace("/rewards");return}
   if(op==="settings"){location.reload();return}
   select(undefined);
   say(op==="buy"?(args.to?"Gift delivered.":"Purchase complete. Equip it in Inventory."):"Inventory updated.");
   set(await reward("wallet",{offset}));
  }catch(e){fail((e as Error).message)}finally{lock(false)}
 }
 const link="https://www.goongram.com/?ref="+w?.code;
 const name=(sku:string)=>w?.catalog.find(i=>i.sku===sku)?.label||sku;
 const gift=w?.gifts.find(g=>g.id===opened);
 const toggle=(key:"listed"|"sharing",label:string)=>w&&<label className="flex items-center gap-3 py-2 text-sm"><input type="checkbox" className="size-4 accent-blue-500" checked={w[key]} disabled={busy} onChange={e=>act("settings",{[key]:e.target.checked})}/>{label}</label>;
 return <main className="min-h-dvh w-full overflow-x-hidden bg-[#090c12] px-4 pb-24 text-white">
 <div className="mx-auto max-w-4xl space-y-5">
 <header className="flex items-center justify-between gap-3 pt-5"><a href="/" className="flex items-center gap-2 text-sm text-white/70"><ArrowLeft size={18}/> Goongram</a>
 {w&&<span className="inline-flex items-center gap-2 rounded-full border border-yellow-300/20 bg-amber-300/10 px-4 py-2 text-sm font-semibold text-amber-200"><Coins size={17}/>{fmt(w.balance)} GC</span>}</header>
 <h1 className="text-3xl font-bold tracking-tight">{tabs[tab]}</h1>
 <nav className="flex justify-between gap-2 overflow-x-auto border-b border-white/10 text-xs sm:justify-start sm:gap-6 sm:text-sm">{Object.entries(tabs).map(([key,label])=><a key={key} aria-current={tab===key?"page":undefined} className={"border-b-2 pb-3 "+(tab===key?"border-blue-400":"border-transparent text-white/60")} href={key==="history"?"/rewards/history":"/"+key}>{label}</a>)}</nav>
 {!selected&&(notice||error)&&<p role="status" className="rounded-xl bg-indigo-500/15 p-3 text-sm">{error||notice} {!w&&error&&<a className="underline" href="/auth/login">Log in</a>}</p>}
 {!w&&!error&&<p>Loading rewards…</p>}
 {tab==="leaderboard"&&<>{toggle("listed","Show my username, avatar and scores publicly and enter monthly prizes")}<Board/></>}
 {w&&tab==="rewards"&&<>
 <section className={card+" bg-gradient-to-br from-[#223776] to-[#101526]"}>
 <div className="flex items-center gap-2 text-sm text-blue-100"><Coins size={20}/> GoonCoins</div>
 <p className="my-3 text-5xl font-semibold tracking-tight">{fmt(w.balance)}</p>
 <p className="mb-5 text-sm text-blue-100">{Date.parse(w.until)>Date.now()?"Ad-free until "+new Date(w.until).toLocaleString():w.balance<100?(100-w.balance)+" more coins for an hour ad-free":"You can redeem an ad-free pass."}</p>
 <a href="/store" className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#16265a]"><ShoppingBag size={16}/> Browse store</a></section>
 <div className="grid grid-cols-3 gap-2">{[["Visitors",w.visits],["Signups",w.signups],["Held coins",w.pending]].map(([label,n])=><div className="rounded-xl bg-white/5 p-3" key={label}><p className="text-xs text-white/60">{label}</p><b className="text-xl">{fmt(Number(n))}</b></div>)}</div>
 <section className={card+" space-y-4"}><h2 className="text-lg font-semibold">Invite friends</h2>
 <div className="flex gap-2"><input aria-label="Referral link" readOnly className="min-w-0 flex-1 rounded-xl bg-black/25 px-3 text-sm" value={link} onFocus={e=>e.target.select()}/><button className={primary} aria-label="Copy referral link" onClick={()=>navigator.clipboard.writeText(link).then(()=>say("Link copied.")).catch(()=>fail("Select and copy your link."))}><Copy size={18}/></button>
 <button className={btn} onClick={()=>navigator.share?navigator.share({url:link,title:"Goongram · 18+"}).catch(()=>{}):navigator.clipboard.writeText(link).then(()=>say("Link copied."))}>Share</button></div>
 {toggle("sharing","Include my code when sharing posts and profiles")}
 {toggle("listed","Join the public leaderboard and monthly prizes")}
 <h2 className="font-semibold">Earn up to 86 coins per invite</h2>
 {["New visitor browses for 30 seconds","Verifies a new account","Returns on three different days","Returns after 30 days"].map((s,i)=><p key={s} className="flex justify-between gap-3 border-t border-white/10 pt-3 text-sm text-white/80">{s}<b className="text-amber-200">+{[1,10,25,50][i]}</b></p>)}
 <p className="text-xs leading-5 text-white/55">Share only with adults who want an invitation. Visitors must allow referral credit. One new visitor per network per day. Duplicate and self-referrals are excluded. Unusual activity may be held for review. Coins have no cash value.</p>
 </section></>}
 {w&&tab==="store"&&<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{categories.map((c,i)=><button aria-pressed={category===c} className={category===c?primary:btn} key={c} onClick={()=>filter(c)}>{["Ad-free","Avatar rings","Nameplates","Effects"][i]}</button>)}</div>}
 {w&&tab==="inventory"&&<>
 {gift&&<div className={card+" gc-open text-center"}><Gift className="mx-auto mb-3 text-amber-300"/><b>{name(gift.sku)} from @{gift.username}</b><p className="break-words">{gift.note}</p></div>}
 <h2 className="font-semibold">Gifts</h2>
 {!w.gifts.length&&<p className="text-white/60">No gifts yet.</p>}
 {w.gifts.map(g=><div key={g.id} className="flex items-center gap-3 rounded-xl bg-white/5 p-3"><Gift size={18}/><span className="mr-auto truncate">{g.username||"Former member"}</span><button className={btn} disabled={busy} onClick={()=>g.opened?open(g.id):act("open",{id:g.id})}>{g.opened?name(g.sku):"Open gift"}</button></div>)}
 <h2 className="font-semibold">My collection</h2>
 {!w.owned.length&&<a href="/store" className="text-blue-300">Explore the store</a>}</>}
 {w&&(tab==="inventory"||tab==="store")&&<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{w.catalog.filter(p=>tab==="store"?p.category===category&&p.cost&&(!p.season||p.season===new Date().getUTCMonth()+1):w.owned.includes(p.sku)).map(p=>{
 const equipped=w.equipped[p.category as keyof Style]===p.sku;
 return <article key={p.sku} className="flex flex-col rounded-2xl border border-white/10 bg-[#131722] p-3"><Preview item={p}/>
 <h3 className="mb-1 text-sm font-semibold">{p.label}{p.hours?" ad-free":""}</h3>
 <p className="mb-3 text-xs text-white/60">{p.season?"Seasonal · ":""}{w.owned.includes(p.sku)?"Owned":p.hours?"Account-wide":"Permanent"}</p>
 <button className={(equipped?primary:btn)+" mt-auto flex items-center justify-center gap-2 !px-1"} disabled={busy} onClick={()=>{fail("");if(tab==="store")select(p);else act("equip",{sku:p.sku})}}>{tab==="store"?<><Coins size={16} className="text-amber-300"/>{fmt(p.cost!)}</>:equipped?<><Check size={15}/>Unequip</>:"Equip"}</button></article>
 })}</div>}
 {w&&tab==="history"&&<section className={card}>
 {!w.history.length&&<p>No transactions yet.</p>}
 {w.history.map(e=><div key={e.id} className="flex items-center justify-between gap-3 border-b border-white/10 py-4 text-sm"><div>{e.kind} {e.item&&" · "+name(e.item)}{e.username&&e.kind!=="Purchase"&&" · @"+e.username}<p className="text-xs text-white/50">{new Date(e.at_time).toLocaleString()} · {e.state}</p></div><b className={e.delta>0?"text-green-300":""}>{e.delta>0?"+":""}{e.delta}</b></div>)}
 <div className="mt-3 flex justify-between"><button disabled={!offset} className={btn} onClick={()=>page(offset-50)}>Newer</button><button disabled={w.history.length<50} className={btn} onClick={()=>page(offset+50)}>Older</button></div></section>}
 {selected&&<Checkout product={selected} error={error} busy={busy} close={()=>{select(undefined);fail("")}} buy={args=>act("buy",args)}/>}
 </div></main>
}
