import {runRewards} from "@/lib/server/rewards";
// Only cosmetic selections may cross to the messaging origin.
export async function POST(req:Request){
 const origin="https://messages.goongram.com";
 if(req.headers.get("origin")!==origin || !req.headers.get("content-type")?.startsWith("text/plain"))return new Response(null,{status:403});
 const input=await req.json().catch(()=>null);
 if(!Array.isArray(input)||input.length>60||!input.every(s=>typeof s==="string"&&/^[a-z0-9._]{1,40}$/i.test(s)))return new Response(null,{status:400});
 const data=await runRewards("styles",null,{users:input});
 return Response.json(data,{headers:{"Access-Control-Allow-Origin":origin,"Cache-Control":"no-store"}});
}
