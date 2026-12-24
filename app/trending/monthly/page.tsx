import Trends,{latest} from "@/app/components/seo/Trends";
import {absolute} from "@/lib/seo/public";
export async function generateMetadata(){
 const rows=await latest("monthly");
 return {title:"Trending videos · monthly",description:"Explore Goongram’s monthly ranking of new videos by views.",robots:{index:rows.length>=3,follow:true},alternates:{canonical:absolute("/trending/monthly")}};
}
export default function Page(){return <Trends range="monthly"/>}
