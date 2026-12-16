import type {Metadata} from "next";
import CarouselPostClient from "./CarouselPostClient";
import {carouselPlaybackParams} from "@/lib/carouselDownloads";
import {notFound} from "next/navigation";
export const metadata:Metadata={title:"Carousel post",robots:{index:false,follow:true}};
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{item?:string|string[];s?:string|string[]}>}){
 const id=Number((await params).id);if(!Number.isSafeInteger(id)||id<=0)notFound();
 const query=await searchParams;const playback=carouselPlaybackParams(query.item,query.s);
 return <CarouselPostClient id={id} initialIndex={playback.index} initialSeconds={playback.seconds}/>;
}
