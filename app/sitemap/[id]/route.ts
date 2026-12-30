import {getCatalog} from "@/lib/seo/search";
import { STATIC_SITEMAP_PATHS } from "@/lib/seo/staticPaths";
import { sitemapChunk, SITEMAP_KINDS, urlset, xmlResponse, xmlError } from "@/lib/seo/sitemaps";
import { SITE } from "@/lib/seo/public";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};
export async function GET(_:Request,{params}:Context){
 const {id}=await params;
 if(id==="static.xml")return xmlResponse(urlset(STATIC_SITEMAP_PATHS.map(path=>({loc:SITE+path}))));
 if(id==="searches.xml"){
  try{
   const {pairs}=await getCatalog();
   return xmlResponse(urlset(pairs.slice(0,50000).map(p=>({loc:SITE+p.path}))));
  }catch{return xmlError();}
 }
 const match=/^(profiles|videos|images|niches)-(0|[1-9][0-9]*)\.xml$/.exec(id);
 if(!match || !SITEMAP_KINDS.includes(match[1] as typeof SITEMAP_KINDS[number]))return new Response("Not found",{status:404});
 const page=Number(match[2]);
 if(!Number.isSafeInteger(page)||page>100000)return new Response("Not found",{status:404});
 try{
  return xmlResponse(await sitemapChunk(match[1] as typeof SITEMAP_KINDS[number],page));
 }catch(error){console.error("SEO sitemap chunk failed",match[1],page,error);return xmlError();}
}
