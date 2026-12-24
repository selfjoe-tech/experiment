import Trends,{latest} from "@/app/components/seo/Trends";
import {absolute} from "@/lib/seo/public";
export async function generateMetadata(){
 const rows=await latest("weekly");
 return {title:"Trending videos · weekly",description:"Explore Goongram’s weekly ranking of new videos by views.",robots:{index:rows.length>=3,follow:true},alternates:{canonical:absolute("/trending/weekly")}};
}
export default function Page(){return <Trends range="weekly"/>}
