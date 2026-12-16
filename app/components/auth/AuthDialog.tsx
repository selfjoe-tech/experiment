"use client";
import type {ReactNode} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LongLogo } from "../icons/LongLogo";

export default function AuthDialog({title,children}:{title:string;children:ReactNode}){
 const router=useRouter(),sp=useSearchParams();
 const raw=sp.get("redirect")||"/";
 const redirect=raw.startsWith("/")&&!raw.startsWith("//")&&!raw.includes("\\")?raw:"/";
 const onClose=()=>{if(window.history.length>1)router.back();else router.replace(redirect);};
 return <div className="min-h-dvh bg-[#0b0d10] text-white">
  <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
   <DialogContent className="social-auth-panel dark z-[60] w-[calc(100%-1.5rem)] max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-2xl border-white/15 bg-[#14161a] p-0 text-white sm:max-w-[440px]" aria-describedby={undefined}>
    <DialogHeader className="items-center px-7 pb-2 pt-9"><DialogTitle className="sr-only">{title}</DialogTitle><LongLogo/></DialogHeader>
    <div className="px-5 pb-7 pt-4 sm:px-8 sm:pb-9">{children}</div>
   </DialogContent>
  </Dialog>
 </div>;
}
