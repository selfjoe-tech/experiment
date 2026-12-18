import PolicyPage from "@/app/components/PolicyPage";

export const metadata = {
  title: {absolute:"Privacy Policy | Goongram"},
  description: "How Goongram handles account information, Google sign-in, posts and private messages.",
  openGraph: {title:"Privacy Policy | Goongram",description:"How Goongram handles account information, Google sign-in, posts and private messages.",url:"https://www.goongram.com/privacy"},
  alternates: {canonical:"https://www.goongram.com/privacy"},
};

export default function Page() {
  return <PolicyPage name="privacy"/>;
}
