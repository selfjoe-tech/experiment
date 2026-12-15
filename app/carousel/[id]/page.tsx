import type {Metadata} from "next";
import CarouselPostClient from "./CarouselPostClient";
import {notFound} from "next/navigation";
export const metadata:Metadata={title:"Carousel post",robots:{index:false,follow:true}};
export default async function Page({params}:{params:Promise<{id:string}>}){
 const id=Number((await params).id);if(!Number.isSafeInteger(id)||id<=0)notFound();
 return <CarouselPostClient id={id}/>;
}
