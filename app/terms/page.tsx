import PolicyPage from "@/app/components/PolicyPage";

export const metadata = {
  title: {absolute:"Terms of Service | Goongram"},
  description: "Account rules, consent, acceptable content and reporting on Goongram.",
  openGraph: {title:"Terms of Service | Goongram",description:"Account rules, consent, acceptable content and reporting on Goongram.",url:"https://www.goongram.com/terms"},
  alternates: {canonical:"https://www.goongram.com/terms"},
};

export default function Page() {
  return <PolicyPage name="terms"/>;
}
