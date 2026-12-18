import Image from "next/image";
import PolicyLinks from "@/app/components/PolicyLinks";

export const metadata = {
  title: { absolute: "About Goongram" },
  description: "What Goongram offers adults and creators, how sign-in works and how to contact us.",
  alternates: { canonical: "https://www.goongram.com/about" },
  openGraph: { title: "About Goongram", url: "https://www.goongram.com/about", description: "An adults-only community for photos, videos and private conversations." }
};

export default function AboutPage(){
  return <main className="min-h-dvh bg-[#0b0d10] text-white">
    <div className="mx-auto max-w-[760px] px-6 pb-16 sm:px-10">
      <header className="flex items-center justify-between border-b border-white/10 py-5">
        <Image unoptimized src="/icons/goon.png" width={135} height={57} alt="Goongram"/>
        <a href="/auth/login" className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Log in</a>
      </header>
      <article className="space-y-8 py-10 leading-7 text-white/75 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-white">
        <div>
          <h1 className="mb-4 text-4xl font-bold tracking-tight text-white">About Goongram</h1>
          <p className="text-lg leading-8">Goongram is a social platform for adults aged 18 and over. The community shares sexually explicit photos, videos and stories. Only enter if you meet the age requirement and can legally view this content where you live.</p>
        </div>
        <section><h2>What you can do</h2>
          <p>Browse the feed, watch short clips or full videos, and discover creators. With an account you can publish your own work, follow people, save posts and exchange end-to-end encrypted messages and photos. You can also install Goongram as a web app.</p>
        </section>
        <section><h2>How sign-in works</h2>
          <p>Use email and a password, or choose Continue with Google where available. We support Gmail and Google Workspace accounts. Google confirms your identity and Goongram uses your verified email and a coded Google account identifier to find or create your account. Supabase manages the signed-in session. We don’t request Gmail, contacts or Drive access.</p>
          <p className="mt-3">New members choose a public username. We don’t publish your Google name or photo. If your email already has a Goongram password, enter it once to link Google.</p>
          <p className="mt-3">Read our <a href="/privacy" className="text-[#a3b8ff] underline">Privacy Policy</a> for how we handle and delete data, and our <a href="/terms" className="text-[#a3b8ff] underline">Terms of Service</a> for community rules.</p>
        </section>
        <section><h2>Help and contact</h2>
          <p>For account, safety or privacy questions, email <a className="text-[#a3b8ff] underline" href="mailto:contact@goongram.com">contact@goongram.com</a>.</p>
        </section>
        <a href="/" className="inline-block rounded-full bg-[#4266d8] px-6 py-3 font-semibold text-white">Visit Goongram</a>
      </article>
      <footer className="border-t border-white/10 pt-6"><PolicyLinks/></footer>
    </div>
  </main>;
}
