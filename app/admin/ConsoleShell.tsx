// app/admin/layout.tsx

"use client";
import React from "react";
import {logoutAction} from "./login/actions";
import { usePathname } from "next/navigation";



const links = [
  { href:"/admin/accounts", label:"Managed accounts" },
  { href:"/admin/growth",label:"SEO and rewards" },
  { href:"/admin/publish", label:"Publish" },
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/dm-reports", label: "DM reports" },
  { href: "/admin/verify", label: "Verify" },
  { href: "/admin/ads", label: "Ads" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/affiliate-requests", label: "Affiliate requests" },
  { href: "/admin/payout-requests", label: "Payout Requests" },



];

function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden lg:flex lg:flex-col w-60 border-r border-white/10 bg-black/90 text-sm">
      <div className="px-4 py-4 text-lg font-semibold">Admin</div>
      <nav className="flex-1 px-2 space-y-1">
        {links.map((link) => {
          const active = pathname?.startsWith(link.href);
          return (
            <a
              key={link.href}
              href={link.href}
              className={`block px-3 py-2 rounded-lg transition ${
                active
                  ? "bg-[#4266d8] text-white font-semibold"
                  : "text-white/70 hover:bg-white/10"
              }`}
            >
              {link.label}
            </a>
          );
        })}
      </nav>
      <form action={logoutAction} className="p-4"><button className="text-white/65 hover:text-white">Sign out</button></form>
    </aside>
  );
}

// Bottom nav for mobile
function AdminBottomNav() {
  const pathname = usePathname();

  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-50 border-t border-white/10 bg-black/90 backdrop-blur px-1 py-1">
      <div className="flex overflow-x-auto">
        {links.map((link) => {
          const active = pathname?.startsWith(link.href);
          return (
            <a
              key={link.href}
              href={link.href}
              className={`shrink-0 whitespace-nowrap px-3 text-center text-xs py-2 rounded-lg mx-0.5 ${
                active
                  ? "bg-[#4266d8] text-white font-semibold"
                  : "text-white/70"
              }`}
            >
              {link.label}
            </a>
          );
        })}
        <form action={logoutAction}><button className="whitespace-nowrap px-3 py-2 text-xs">Sign out</button></form>
      </div>
    </nav>
  );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const path=usePathname();
  if(path==="/admin/login"||path==="/admin/setup") return <>{children}</>;
  return (
    <div className="min-h-screen bg-black text-white flex flex-col lg:flex-row">
      <AdminSidebar />
      <main className="min-w-0 flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-20 lg:pb-6">
        {children}
      </main>
      <AdminBottomNav />
    </div>
  );
}

