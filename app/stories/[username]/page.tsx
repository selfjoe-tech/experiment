import type {Metadata} from "next";
import StoriesViewer from "@/app/components/stories/StoriesViewer";
export const metadata:Metadata={title:"Stories",robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{username:string}>}){return <StoriesViewer username={(await params).username}/>;}
