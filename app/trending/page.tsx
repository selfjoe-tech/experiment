import Trends,{latest} from "@/app/components/seo/Trends";
import {absolute} from "@/lib/seo/public";
export async function generateMetadata(){
 const rows=await latest("daily");
 return {title:"Trending videos · daily",description:"Explore Goongram’s daily ranking of new videos by views.",robots:{index:rows.length>=3,follow:true},alternates:{canonical:absolute("/trending")}};
}
export default function Page(){return <Trends range="daily"/>}
