import type { Metadata } from "next";
import InstallApp from "./InstallApp";

export const metadata: Metadata = {
  title: "Download the app",
  description: "Install the Goongram web app on your device.",
  alternates: { canonical: "https://www.goongram.com/app" },
};

export default function AppDownloadPage() {
  return <InstallApp/>;
}
