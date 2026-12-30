import {ForgetReferral} from "./Rewards";
import Image from "next/image";
import PolicyLinks, { policies } from "./PolicyLinks";

const pages = {
  terms: {
    title: "Terms of Service",
    intro: "Goongram is a platform for adults to publish, discover and discuss photos and videos. These terms apply to the website, installed web app and Messages.",
    sections: [
      ["Who can use Goongram", "You must be at least 18 and legally permitted to access adult content where you live. Keep your sign-in details private. If you suspect someone else has accessed your account, change your password and contact us."],
      ["Accounts and sign-in", "Provide accurate account details and use an email address you control. You may use email and password or, where available, a supported Google account. Linking Google to an existing password account requires your Goongram password. Keep access to the email you used to register. Signing in with Google does not confirm your age, verify creator status or grant permission to upload someone else’s work."],
      ["What you can publish", "Only share material you own or have permission to publish. Everyone depicted in sexual content must be an adult who consented to its creation and distribution. Content involving minors, exploitation, hidden cameras, non-consensual intimate imagery or sexual impersonation is prohibited."],
      ["Your content", "You retain your rights to your work. By uploading it, you give Goongram permission to store, format, display and deliver it as needed to provide the features you use. Public posts can be shared or downloaded. Removing a post cannot recall copies others have already saved."],
      ["Respect other people", "Do not harass, threaten, impersonate or expose someone’s private information. Do not send spam, manipulate engagement or earnings, or interfere with the service. A download button does not give you permission to republish another person’s work."],
      ["Reports and enforcement", "Use the report option on a post or message, or email us with a link and a short explanation. We may restrict content or accounts that violate these terms. If you think we made a mistake, contact us with the relevant username and link."],
      ["Downloads and creator features", "Only use the downloader for public material you have a right to save. Do not use it to access private posts. If you use earning features, review the eligibility and payout information on the Earn page. Artificial views, automated traffic and misleading payout details are prohibited."],
      ["Leaving Goongram", "You can stop using the service at any time. For account closure, contact us from your account email. Removing a Google connection alone does not close your Goongram account. The Privacy Policy explains what information may remain after closure."],
      ["Changes to these terms", "We publish changes on this page with an updated date. If a change requires your agreement, we will request it before applying it to you. Nothing here limits rights that cannot be excluded by law."]
    ]
  },
  privacy: {
    title: "Privacy Policy",
    intro: "This page explains what information Goongram uses, what other people can see and how to contact us about your data.",
    sections: [
      ["Account and activity", "We use account details such as email and username for sign-in, account recovery and profiles. We use uploads, follows, likes, bookmarks, viewing activity and preferences to deliver posts, rank recommendations, show notifications and calculate eligible creator activity. Payout requests may include a payment address."],
      ["Search", "The search box can keep recent searches on your device. Full searches appear in the page URL and may be included in browser history and hosting logs. We use 30 days of daily search and no-match counts to improve discovery. These totals use existing public topics or a general category, without raw queries, account IDs or IP addresses. Repeated topic combinations may appear as public collections."],
      ["Google account information", "When you choose Google, Google sends a signed identity token to your browser and our sign-in service. It can include an account identifier, email address, verification status, name, profile photo and Workspace domain. We check the token, use the verified email and store a coded identifier to recognize that Google account. Supabase stores the email and coded identifier for Goongram and manages your session. We do not copy your Google name or photo into your public profile. We never ask for your Google password, Gmail messages, contacts, calendar or Drive files."],
      ["Limits on Google data use", "We use Google account information only to authenticate you, link or create your account and protect access. We do not sell it, share it with advertisers for targeting, use it to train AI models or use it to personalize the feed. We share it only with service providers needed to run these account features, at your direction or as required by law. Your chosen Goongram username and any photo you add yourself are public."],
      ["Google access and deletion", "You can remove Goongram from your Google Account’s third-party connections. This stops future access through that connection. It does not end an active Goongram session. Sign out on shared devices. It does not delete your Goongram account, previously saved details or public posts. Before disconnecting, make sure you have another way to sign in. To remove saved Google account information or close your account, email contact@goongram.com with your username and the subject Unlink Google or Account deletion. Never send a password or verification code."],
      ["Public information", "Your public profile, posts and comments may be visible to visitors and search engines. Other people may see interactions such as follows and likes. Do not include contact details or identifying information in public posts unless you want them shared."],
      ["Private messages", "Goongram manages encryption keys so you can access messages and photos across signed-in devices. This means Goongram can decrypt this content. Goongram processes account and device identifiers, conversation membership, timing and read status to deliver messages and calculate unread counts. When a browser can read older messages, it can save an encrypted copy for account access. If you choose to include an excerpt in a report, that excerpt is shared for review."],
      ["Hosting and advertising", "We use services including Supabase, Cloudflare and Vercel to operate Goongram. Requests can include an IP address, browser details and the resource requested. Advertising partners such as ExoClick may receive device and network information when ads load. Third-party sites have their own privacy practices."],
      ["Download links and external sites", "When you ask us to inspect a public image or video link, we send the post identifier to the relevant platform or a lookup service such as FxTwitter or VXTwitter to find available formats. Downloading a file may connect your browser directly to the media host. Do not submit private links or links containing login credentials."],
      ["Security and retention", "We use encrypted connections and account access controls. We keep linked Google identifiers and account details while you maintain the account. Following a verified deletion request, we remove data we no longer need from active systems. Limited records may remain for fraud prevention, payout reconciliation or legal obligations, and residual copies may remain until backups rotate. Recipients may have saved their own copies of content."],
      ["Your choices and requests", "You can remove posts, change notification preferences or manage browser storage. To request access, correction or deletion, or to object to a use of your information, contact Goongram from your account email. Tell us what you want changed. We may verify your identity before responding. If we cannot resolve your concern, you can contact your local data protection authority."],
      ["Changes to data use", "We will update this policy if our practices change. Before using Google data for an additional purpose, we will explain the change and request your consent."]
    ]
  },
  cookies: {
    title: "Cookies and browser storage",
    intro: "Goongram uses cookies and other storage on your device. A cookie can travel with a request to the site. Local storage and IndexedDB keep information in your browser.",
    sections: [
      ["Optional referral credit", "A 30-day gg_owner cookie prevents members from referring themselves after sign-out. When you allow referral credit, we store a 30-day gg_visit cookie and local visit progress. We use a keyed network hash for up to 31 days to limit duplicate credit. We record verified signups and return milestones against your account. Inviting users see counts only. The referral record stays linked to your account for return milestones. You can withdraw tracking below."],
      ["Authentication and preferences", "Supabase authentication cookies keep your session available across Goongram and messages.goongram.com. Their lifetime depends on session renewal and sign-out. A preferences cookie remembers your display choices. On supported sign-in pages, your browser loads Google’s sign-in button. Google receives connection information such as your IP address and browser type and may use cookies on its own domains. Goongram sets a temporary security cookie to match the Google response to this browser. It expires after ten minutes or is cleared on successful Google sign-in. Email sign-in remains available."],
      ["Age confirmation and alerts", "The local storage entry goongram:age-18-confirmed:v1 remembers adult confirmation. The dm-alerts setting stores the message notification choice for your account on this browser. These settings can remain until you clear site data or change them."],
      ["Feed recommendations", "The gg_home_rotation_v1 cookie stores recent post identifiers for 30 minutes after each update to reduce repeats. Session storage records viewing, search and interaction signals used to personalize your feed during the browsing session."],
      ["Messages", "New chats use account access. Older messages may still rely on keys stored in IndexedDB until they sync. Clearing browser storage can permanently remove access to those older messages."],
      ["Third-party advertising", "Ad providers may use their own cookies or similar technologies for ad delivery and measurement. Your browser settings determine which third-party cookies are allowed."],
      ["Managing storage", "Use your browser’s privacy or site settings to review, block or delete stored data for Goongram and its subdomains. Clearing it may sign you out, reset recommendations and require you to confirm your age again. Notification permissions are managed separately."]
    ]
  },
  copyright: {
    title: "Copyright",
    intro: "Creators retain rights in their original work. If you believe material on Goongram infringes your rights, use the steps below to identify it for review.",
    sections: [
      ["Using someone else’s work", "Check that you have permission or another valid basis before uploading or distributing a photo, video, recording or other work. Crediting a creator or using a download tool does not by itself grant permission."],
      ["Send a copyright notice", "Email contact@goongram.com with the subject Copyright notice. Include your name and contact information, a description of the original work, a link to it if available, and the exact Goongram URL for each item you are reporting."],
      ["Confirm your authority", "Explain whether you own the rights or represent the owner. Include a statement that you believe in good faith that the use is unauthorized, confirm that your information is accurate and sign with your name. Please send links instead of attaching intimate media."],
      ["If your post was removed", "Contact us with the affected post URL, your username and an explanation of why you believe the removal was mistaken. Include relevant permission or licensing information."],
      ["Consent and safety", "You do not need to own the copyright to report an intimate image shared without your consent. Report it from the post menu or email us with the URL and describe the safety issue."]
    ]
  }
};

export default function PolicyPage({name}:{name:keyof typeof policies}){
  const page=pages[name];
  return <main className="min-h-dvh bg-[#0b0d10] text-white">
    <div className="mx-auto max-w-[760px] px-6 pb-16 sm:px-10">
      <header className="flex items-center justify-between border-b border-white/10 py-5">
        <a href="/" data-skip-ad-break="true"><Image unoptimized src="/icons/goon.png" width={119} height={50} alt="Goongram home"/></a>
        <a href="/" data-skip-ad-break="true" className="text-sm text-white/70 hover:text-white">Back to home</a>
      </header>
      <article className="py-10">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{page.title}</h1>
        <p className="mt-2 text-xs text-white/55">Last updated {name==="privacy"?"30":"18"} December 2026</p>
        <p className="mt-5 text-lg leading-8 text-white/80">{page.intro}</p>
        {page.sections.map(([heading,body])=><section key={heading} className="mt-8">
          <h2 className="text-xl font-semibold">{heading}</h2>
          <p className="mt-2 leading-7 text-white/70">{body}</p>
        </section>)}
        {name==="privacy"&&<p className="mt-6"><a href="https://myaccount.google.com/connections" rel="noreferrer" className="text-[#9db4ff] underline">Manage Google Account connections</a></p>}
        <a className="mt-8 inline-block text-[#9db4ff] hover:underline" href={"mailto:contact@goongram.com?subject="+encodeURIComponent(name==="copyright"?"Copyright notice":policies[name])}>contact@goongram.com</a>
      {name==="cookies"&&<ForgetReferral/>}</article>
      <footer className="border-t border-white/10 pt-6"><a href="/about" className="mb-3 inline-block text-sm text-white/80 hover:underline">About Goongram</a><PolicyLinks current={name}/></footer>
    </div>
  </main>;
}
