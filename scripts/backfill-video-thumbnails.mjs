// Run after deployment, using CRON_SECRET from your existing secure environment.
const secret=process.env.CRON_SECRET;
if(!secret||secret.length<20)throw new Error("Set CRON_SECRET in your local environment.");
const max=Number(process.argv[2]||10);
if(!Number.isSafeInteger(max)||max<1||max>100)throw new Error("Choose 1–100 batches.");
let cursor=0,created=0,failed=0;
for(let i=0;i<max;i++){
 const response=await fetch("https://www.goongram.com/api/seo/thumbnails?after="+cursor,{headers:{Authorization:"Bearer "+secret},redirect:"error",signal:AbortSignal.timeout(65000)});
 if(!response.ok)throw new Error("Backfill request failed: "+response.status);
 const result=await response.json();created+=result.created||0;failed+=result.failed||0;
 console.log({batch:i+1,created:result.created,failed:result.failed,failedIds:result.failedIds,nextCursor:result.nextCursor});
 if(result.nextCursor===null)break;
 if(result.nextCursor<=cursor)throw new Error("Cursor did not advance");
 cursor=result.nextCursor;
}
console.log({created,failed,lastCursor:cursor});
