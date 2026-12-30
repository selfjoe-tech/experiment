import { redirect } from "next/navigation";
import { getUserIdFromCookies } from "@/lib/actions/auth";
import SettingsClient from "@/app/components/settings/SettingsClient";
import { getSettingsProfile } from "@/lib/actions/settings";
import DesktopShell from "@/app/components/feed/layout/DesktopShell";
import MobileChrome from "@/app/components/feed/layout/MobileChrome";
import { ArrowLeft, Settings } from "lucide-react";

export default async function SettingsPage(){
 const profile=await getSettingsProfile();
 if (!profile && !(await getUserIdFromCookies())) redirect("/auth/login?redirect=/edit-profile");
 return <div className="min-h-dvh bg-[#0b0d10] text-white">
  <DesktopShell/><MobileChrome/>
  <main className="min-h-dvh pb-[calc(90px+env(safe-area-inset-bottom,0px))] pt-[58px] lg:pl-[76px] lg:pt-0">
   <div className="mx-auto max-w-[760px] px-4 sm:px-7 lg:pt-8">
    <header className="flex items-center justify-between gap-3 border-b border-white/10 py-4">
     <a href="/" aria-label="Back to Home" className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/5"><ArrowLeft size={22}/></a>
     <h1 className="text-lg font-semibold">Edit profile & settings</h1>
     <Settings size={22} className="text-white/65"/>
    </header>
    <div className="social-account-panel py-6">
      {profile ? <SettingsClient initialProfile={profile}/> : (
        <p role="alert">We couldn’t load your profile. <a href="/edit-profile" className="underline">Try again</a></p>
      )}
    </div>
   </div>
  </main>
 </div>;
}
