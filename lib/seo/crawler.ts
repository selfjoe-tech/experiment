import { BlockList, isIP } from "node:net";

function matches(ip:string, ranges:string[]) {
  const version=isIP(ip);
  if(!version)return false;
  const list=new BlockList();
  for(const range of ranges){
    const [network,bits]=range.split("/");
    if(isIP(network)===version)list.addSubnet(network,Number(bits),version===6?"ipv6":"ipv4");
  }
  return list.check(ip,version===6?"ipv6":"ipv4");
}

// Vercel overwrites the connection IP. Never accept CF-Connecting-IP from
// a direct request, or grant access based on a crawler user agent alone.
export async function googleCrawler(headers:Pick<Headers,"get">,request=fetch){
  if(!/\b(?:Googlebot(?:-Image|-Video)?|Google-InspectionTool)\b/i.test(headers.get("user-agent")||""))return false;
  const remote=headers.get("x-vercel-forwarded-for")?.trim();
  if(!remote||!isIP(remote))return false;
  const download=async(url:string)=>{
    const response=await request(url,{next:{revalidate:21600},signal:AbortSignal.timeout(2500),redirect:"error"});
    if(!response.ok)throw Error("IP ranges unavailable");
    return response.json();
  };
  try{
    let visitor=remote;
    const forwarded=headers.get("cf-connecting-ip");
    if(forwarded){
      const {result}=await download("https://api.cloudflare.com/client/v4/ips");
      if(matches(remote,[...result.ipv4_cidrs,...result.ipv6_cidrs]))visitor=forwarded;
    }
    const {prefixes}=await download("https://developers.google.com/static/crawling/ipranges/common-crawlers.json");
    return matches(visitor,prefixes.map((p:{ipv4Prefix?:string;ipv6Prefix?:string})=>p.ipv4Prefix||p.ipv6Prefix));
  }catch{return false;}
}
