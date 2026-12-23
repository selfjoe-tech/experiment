import {Interactive} from "@/app/components/seo/PublicMode";
import Discovery from "@/app/components/seo/Discovery";
import {notFound} from "next/navigation";
import ExploreTabClient from "./ExploreTabClient";
export default async function Page({params}:{params:Promise<{tab:string}>}){
 const {tab}=await params;
 if(!["videos","images","niches","creators"].includes(tab))notFound();
 return <Interactive fallback={<Discovery tab={tab} heading={"Explore "+tab}/>}><ExploreTabClient/></Interactive>;
}
