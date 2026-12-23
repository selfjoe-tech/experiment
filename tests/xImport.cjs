const {chromium} = require("playwright-core");
const esbuild = require("esbuild");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const path = require("node:path");

(async () => {
  const filename = path.join(require("node:os").tmpdir(),"import-test.mp4");
  execFileSync("ffmpeg",["-loglevel","error","-f","lavfi","-i","color=blue:s=96x96:d=1","-c:v","libx264","-pix_fmt","yuv420p","-y",filename]);
  const bundle = await esbuild.build({
    bundle:true, write:false, jsx:"automatic", nodePaths:[process.env.NODE_PATH],
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:process.cwd(),loader:"jsx",contents:`
      import {createRoot} from "react-dom/client";
      import LinkImporter from "./app/upload/import/x/LinkImporter";
      window.posts=[];
      window.user="account";
      createRoot(document.querySelector("#root")).render(<LinkImporter viewerId="account"/>);
    `},
    plugins:[{name:"test-doubles",setup(build){
      build.onResolve({filter:/^lucide-react$|^@\/lib\/(supabase\/client|client\/r2Upload)$/},({path})=>({path,namespace:"fake"}));
      build.onResolve({filter:/^@\/lib\//},args=>({path:path.resolve(args.path.slice(2)+".ts")}));
      build.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:`
        export const Check=()=>null,ArrowLeft=Check,Film=Check,ExternalLink=Check,Loader2=Check;
        export function createClient(){
          return {
            auth:{getUser:async()=>({data:{user:{id:window.user}}})},
            from:()=>({insert:post=>({select:()=>({single:async()=>{
              window.posts.push(post);
              return {data:{id:window.posts.length}};
            }})})}),
          };
        }
        export async function uploadFileToR2(file,onProgress){
          if (file.type!=="video/mp4" || !file.size) throw Error("Expected MP4");
          onProgress(50);
          return "https://media.invalid/test.mp4";
        }
      `}));
    }}],
  });
  const browser = await chromium.launch({channel:"chrome"});
  try {
    const page = await browser.newPage({viewport:{width:375,height:800}});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    const transfers=[];
    let failOnce=true;
    await page.route("**/*",route=>{
      const request=route.request(),u=new URL(request.url());
      if(u.href==="https://test.invalid/") return route.fulfill({contentType:"text/html",body:'<div id="root"></div>'});
      if(u.pathname==="/api/seo/thumbnails")return route.fulfill({json:{}});
      if(u.pathname==="/api/external-download/inspect"){
        const id=request.postDataJSON().url.split("/").pop();
        if(id==="21")return route.fulfill({status:422,json:{error:"Unavailable post"}});
        const video={platform:"x",title:"Post "+id,itemId:id,qualityOptions:[{quality:"best"}]};
        const items=id==="1"?[video,{...video,kind:"image"},{...video,itemId:"extra"}]:[video];
        return route.fulfill({json:{items}});
      }
      if(u.pathname==="/api/external-download/link"){
        const id=request.postDataJSON().itemId;
        transfers.push(id);
        if(id==="extra" && failOnce){
          failOnce=false;
          return route.fulfill({status:422,json:{error:"Try this video again"}});
        }
        return route.fulfill({json:{downloadUrl:"https://video.twimg.com/"+id+".mp4"}});
      }
      if(u.hostname==="video.twimg.com") return route.fulfill({contentType:"video/mp4",path:filename,headers:{"Access-Control-Allow-Origin":"*"}});
      return route.abort();
    });
    await page.goto("https://test.invalid/");
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const links=page.locator("#links"), find=page.getByRole("button",{name:"Find videos"});
    const urls=Array.from({length:21},(_,i)=>"https://x.com/example/status/"+(i+1));
    await links.fill(urls.join("\n"));
    assert.ok(await find.isDisabled());
    await links.fill([...urls.slice(0,19),urls[20],urls[0]+"?s=20"].join("\n"));
    await find.click();
    await page.getByText("20 videos found.",{exact:true}).waitFor();
    await page.getByText(/Unavailable post/).waitFor();
    const publish=page.getByRole("button",{name:"Publish 20 videos",exact:true});
    assert.ok(await publish.isDisabled());
    await page.locator("select").selectOption("animated");
    await page.getByPlaceholder("Separate tags with commas").fill("#One, two, three");
    await page.getByLabel("Caption for video 1",{exact:true}).fill("My video");
    const permission=page.getByLabel(/I have permission/);
    await permission.check();
    await page.getByLabel("Tags for video 1",{exact:true}).fill("one, Four");
    await page.getByLabel("Use shared tags for video 2",{exact:true}).uncheck();
    assert.ok(await publish.isDisabled());
    await page.getByLabel("Tags for video 2",{exact:true}).fill("cat dog bird");
    assert.equal(transfers.length,0);
    await publish.click();
    await page.getByText(/19 of 20 published/).waitFor();
    assert.equal(transfers.length,20);
    assert.equal(await page.getByText("Published",{exact:true}).count(),19);
    await permission.check();
    await page.getByRole("button",{name:"Publish 1 video",exact:true}).click();
    await page.getByText("1 of 1 published.",{exact:true}).waitFor();
    const posts=await page.evaluate(()=>window.posts);
    assert.equal(posts.length,20);
    assert.equal(transfers.at(-1),"extra");
    assert.equal(posts[0].description,"My video");
    assert.ok(posts.slice(1).every(post=>!post.description));
    assert.deepEqual(posts[0].tags,["one","two","three","four"]);
    assert.deepEqual(posts[1].tags,["one","two","three"]);
    assert.deepEqual(posts.at(-1).tags,["cat","dog","bird"]);
    assert.ok(posts.every(p=>p.duration_seconds>0 && p.owner_id==="account" && p.audience==="animated"));
    await links.fill(urls[0]);
    await find.click();
    await page.getByText("2 videos found.",{exact:true}).waitFor();
    assert.equal(await page.getByText("Published",{exact:true}).count(),2);
    await page.evaluate(()=>{window.user="another-account";});
    await links.fill(urls[19]);
    await find.click();
    await page.getByText("1 video found.",{exact:true}).waitFor();
    await permission.check();
    await page.getByRole("button",{name:"Publish 1 video",exact:true}).click();
    await page.getByText(/Your account changed/).waitFor();
    assert.equal(await page.evaluate(()=>window.posts.length),20);
    assert.deepEqual(errors,[]);
    console.log("Passed X link review, 20-video limit, media transfer, retry, deduplication and account guard");
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
