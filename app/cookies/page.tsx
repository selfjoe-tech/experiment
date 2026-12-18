import PolicyPage from "@/app/components/PolicyPage";

export const metadata = {
  title: {absolute:"Cookie Policy | Goongram"},
  description: "Cookies, browser storage and how to manage your preferences on Goongram.",
  openGraph: {title:"Cookie Policy | Goongram",description:"Cookies, browser storage and how to manage your preferences on Goongram.",url:"https://www.goongram.com/cookies"},
  alternates: {canonical:"https://www.goongram.com/cookies"},
};

export default function Page() {
  return <PolicyPage name="cookies"/>;
}
