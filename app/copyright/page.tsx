import PolicyPage from "@/app/components/PolicyPage";

export const metadata = {
  title: {absolute:"Copyright | Goongram"},
  description: "How to report copyright infringement or respond to a removal on Goongram.",
  openGraph: {title:"Copyright | Goongram",description:"How to report copyright infringement or respond to a removal on Goongram.",url:"https://www.goongram.com/copyright"},
  alternates: {canonical:"https://www.goongram.com/copyright"},
};

export default function Page() {
  return <PolicyPage name="copyright"/>;
}
