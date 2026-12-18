"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type GoogleApi = {
  initialize(options:{client_id:string; nonce:string; callback:(value:{credential:string})=>void; use_fedcm_for_button:boolean; auto_select:boolean}):void;
  renderButton(element:HTMLElement,options:Record<string,string|number>):void;
};
type Step = "choose" | "create" | "link";

export function localDestination(path:string) {
  if (!path.startsWith("/") || path.startsWith("//") || /[\\\x00-\x1f]/.test(path)) return "/";
  return path;
}

export default function GoogleSignIn({redirect}:{redirect:string}) {
  const host = useRef<HTMLDivElement>(null);
  const token = useRef("");
  const waiting = useRef(false);
  const [busy,setBusy] = useState(false);
  const [config,setConfig] = useState<{clientId:string;nonce:string}>();
  const [ready,setReady] = useState(false);
  const [step,setStep] = useState<Step>("choose");
  const [error,setError] = useState("");

  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/auth/google",{cache:"no-store",signal:controller.signal})
      .then(r=>r.json()).then(data=>{
        if (data.clientId && data.nonce && !controller.signal.aborted) setConfig(data);
      }).catch(()=>{ /* Email remains available. */ });
    return ()=>controller.abort();
  },[]);

  async function submit(fields:Record<string,unknown>) {
    if (waiting.current) return;
    waiting.current=true;
    setBusy(true);
    setError("");
    try {
      const response=await fetch("/api/auth/google",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...fields,credential:token.current}),
      });
      const result=await response.json();
      if (!response.ok) setError(result.error || "Google sign-in failed. Try again.");
      else if (result.step==="done") {
        token.current="";
        window.location.replace(localDestination(redirect));
      } else if (result.step==="link" || result.step==="create") setStep(result.step);
      else setError("Please try again.");
    } catch { setError("Check your connection and try again."); }
    finally { waiting.current=false; setBusy(false); }
  }

  const latest = useRef(submit);
  useEffect(()=>{latest.current=submit;});
  useEffect(()=>{
    if (!ready || !config || !host.current || step!=="choose") return;
    const api=(window as Window & {google?:{accounts?:{id?:GoogleApi}}}).google?.accounts?.id;
    if (!api) return;
    const element=host.current;
    let active=true;
    api.initialize({client_id:config.clientId, nonce:config.nonce,use_fedcm_for_button:true,auto_select:false,
      callback:({credential})=>{
        if (!active || waiting.current) return;
        token.current=credential;
        void latest.current({step:"choose"});
      },
    });
    api.renderButton(element,{theme:"outline",size:"large",text:"continue_with",shape:"pill",
      width:Math.min(375,element.clientWidth || 260)});
    return ()=>{active=false; element.replaceChildren();};
  },[config,ready,step]);

  if (!config) return null;
  return <div className="mb-5 space-y-3">
    <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
      onReady={()=>setReady(true)} onError={()=>setError("Google sign-in is unavailable. Use email below.")}/>
    {step==="choose" ? <>
      <div ref={host} className="flex min-h-10 w-full justify-center" />
      {busy && <p role="status" className="text-center text-xs text-white/70">Checking your Google account…</p>}
    </> : <form className="space-y-3" onSubmit={event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      void submit(step==="link" ? {step,password:data.get("password")} :
        {step,username:data.get("username"),adult:data.has("adult")});
    }}>
      {step==="create" ? <>
        <label className="block text-sm">Choose your public username
          <input required name="username" autoComplete="username" autoCapitalize="none" maxLength={30}
            pattern="[a-zA-Z0-9._]{1,30}" className="mt-2 block h-11 w-full rounded-lg border border-white/20 bg-black/30 px-3 text-base"/>
        </label>
        <p className="text-xs text-white/65">Your Google name and photo will stay private.</p>
        <label className="flex items-start gap-2 text-xs leading-5 text-white/80">
          <input type="checkbox" name="adult" required className="mt-1"/>
          <span>I’m at least 18 and agree to the <a className="underline" href="/terms" target="_blank" rel="noreferrer">Terms</a>. I’ve read the <a className="underline" href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span>
        </label>
      </> : <>
        <p className="text-sm text-white/80">This email already has a Goongram account. Confirm your Goongram password once to link Google.</p>
        <label className="block text-sm">Goongram password
          <input required name="password" type="password" autoComplete="current-password"
            className="mt-2 block h-11 w-full rounded-lg border border-white/20 bg-black/30 px-3 text-base"/>
        </label>
      </>}
      <button type="submit" disabled={busy} className="h-11 w-full rounded-lg bg-[#4266d8] text-sm font-semibold disabled:opacity-60">
        {busy ? "Please wait…" : step==="create" ? "Create account" : "Link Google and log in"}
      </button>
      <button type="button" disabled={busy} onClick={()=>{token.current="";setStep("choose");setError("");}}
        className="block w-full text-center text-xs text-white/70">Use a different account</button>
    </form>}
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    <div className="flex items-center gap-3 text-xs text-white/55"><hr className="flex-1 border-white/15"/>or use email<hr className="flex-1 border-white/15"/></div>
  </div>;
}
