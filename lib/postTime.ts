const MINUTE=60_000,HOUR=60*MINUTE,DAY=24*HOUR;
export function relativePostTime(value:string|null|undefined,now=Date.now()):string{
  if(!value)return "";
  const date=Date.parse(value);if(!Number.isFinite(date))return "";
  const elapsed=Math.max(0,now-date);
  if(elapsed<MINUTE)return "now";
  if(elapsed<HOUR)return Math.floor(elapsed/MINUTE)+"m";
  if(elapsed<DAY)return Math.floor(elapsed/HOUR)+"h";
  if(elapsed<7*DAY)return Math.floor(elapsed/DAY)+"d";
  if(elapsed<30*DAY)return Math.floor(elapsed/(7*DAY))+"w";
  if(elapsed<365*DAY)return Math.min(11,Math.floor(elapsed/(30*DAY)))+"mo";
  return Math.floor(elapsed/(365*DAY))+"y";
}
export function exactPostDate(value:string|null|undefined):string{
  if(!value||!Number.isFinite(Date.parse(value)))return "";
  return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(value));
}
