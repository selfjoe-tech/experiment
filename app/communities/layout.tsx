import { DesktopNavigation, MobileNavigation } from "@/app/components/feed/layout/AppNavigation";
import "./communities.css";

export const metadata = {
  title: "Communities",
  description: "Discover Goongram communities, browse public posts and join members in chat.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#090b0e] text-white">
      <DesktopNavigation />
      <MobileNavigation />
      <main className="groups-page mx-auto max-w-[1120px] px-3 pb-28 pt-[74px] sm:px-6 lg:pl-28 lg:pt-9">
        {children}
      </main>
    </div>
  );
}
