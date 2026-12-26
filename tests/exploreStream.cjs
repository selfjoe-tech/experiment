// Use a local synthetic video and intercept every network request.
const assert = require("node:assert/strict");
const {chromium} = require("playwright-core");
const {execFileSync} = require("node:child_process");
const esbuild = require("esbuild");
const fs = require("node:fs");

(async () => {
  const video = execFileSync("ffmpeg", ["-loglevel","error","-f","lavfi","-i","color=blue:s=160x120:d=1.5","-c:v","libvpx","-f","webm","pipe:1"]);
  const css = await require("postcss")([require("@tailwindcss/postcss")()]).process(
    fs.readFileSync("app/globals.css","utf8"),{from:"app/globals.css"});
  const {outputFiles} = await esbuild.build({
    bundle:true,write:false,jsx:"automatic",define:{"process.env":"{}","process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:process.cwd(), loader:"jsx", contents:`
      import {createRoot} from "react-dom/client";
      import ExploreGrid from "./app/components/explore/ExploreGrid";
      import {Context} from "./app/components/RewardSession";
      import UploadPage from "./app/upload/UploadPage";
      const root=createRoot(document.querySelector("#root"));
      const fetcher=async ({page,limit})=>page>2?[]:Array.from({length:limit},(_,i)=>{
        const id=String(page*limit+i+1);
        return {id,type:"gif",src:"https://mock.invalid/"+id+".webm",views:Number(id)};
      });
      window.upload=()=>root.render(<UploadPage/>);
      window.grid=(suspended=false,free=false)=>root.render(
        <Context.Provider value={free?{until:"active"}:{}}>
          <ExploreGrid tab="gifs" sortBy="newest" fetcher={fetcher} suspended={suspended}
            onVideoClick={(item,index)=>window.clicked=[item.id,index]}/>
        </Context.Provider>);
      window.grid();
    `},
    plugins:[{name:"fixtures",setup(build){
      build.onResolve({filter:/explore\/data$|ExoDisplayAd$|FullscreenImageOverlay$|^next\/navigation$|^@\/app\/components\/(stories|upload)\/|^@\/lib\//},({path})=>({namespace:"fixture",path}));
      build.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`
        export default function Stub(){return null}
        export const cn=(...args)=>args.join(" "),FullscreenImageOverlay=Stub,getItemsForTab=Stub,useRouter=Stub,
          useSearchParams=()=>new URLSearchParams(),validateSelection=Stub,
          uploadTrimmedVideo=Stub,uploadSingleImage=Stub,uploadCarousel=Stub;
      `}));
    }}],
  });
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:"chrome"});
  try {
    for (const width of [390,1200]) {
      const page=await browser.newPage({viewport:{width,height:width===390?710:940}});
      page.setDefaultTimeout(6500);
      const errors=[];
      page.on("pageerror", e=>errors.push(e.message));
      let requests=0;
      const headers={"Access-Control-Allow-Origin":"*"};
      await page.route("**/*",route=>{
        const url=route.request().url();
        if(url.includes("vast.php")){
          requests++;
          if(requests!==1) return route.fulfill({status:204,headers});
          return route.fulfill({headers,contentType:"application/xml",body:`
            <VAST version="3.0"><Ad><InLine><Creatives><Creative><Linear>
              <MediaFiles><MediaFile type="video/webm">https://mock.invalid/ad.webm</MediaFile></MediaFiles>
            </Linear></Creative></Creatives></InLine></Ad></VAST>`});
        }
        if(url.endsWith(".webm"))return route.fulfill({headers,body:video,contentType:"video/webm"});
        return route.abort();
      });
      await page.setContent('<div id="root" data-age-confirmed="false"></div>');
      await page.addStyleTag({content:css.css});
      await page.addScriptTag({content:outputFiles[0].text});
      const tile=id=>'[data-explore-stream="'+id+'"]';
      await page.waitForSelector(tile(5));
      await page.waitForTimeout(210);
      assert.equal(requests,0);
      await page.evaluate(()=>document.querySelector("#root").setAttribute("data-age-confirmed","true"));
      await page.waitForFunction(selector=>document.querySelector(selector+" [role=group] video")?.currentTime>0,tile(5));
      const creator=tile(5)+" button video";
      assert.ok(await page.locator(creator).evaluate(v=>v.muted&&v.paused&&v.currentTime===0));
      assert.ok(await page.locator(tile(5)+" [role=group] video").evaluate(v=>v.muted));
      await page.waitForFunction(selector=>document.querySelector(selector)?.currentTime>0,creator);
      assert.ok(await page.locator(creator).evaluate(v=>v.muted&&!v.paused));
      await page.locator(creator).click();
      assert.deepEqual(await page.evaluate(()=>window.clicked),["5",4]);
      await page.evaluate(()=>window.grid(true));
      await page.waitForSelector(tile(5),{state:"detached"});
      await page.evaluate(()=>window.grid());
      await page.waitForFunction(selector=>document.querySelector(selector)?.currentTime>0,creator);
      await page.locator(tile(10)).scrollIntoViewIfNeeded();
      await page.waitForFunction(selector=>document.querySelector(selector+" button video")?.currentTime>0,tile(10));
      assert.equal(requests,2);
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
      await page.waitForSelector(tile(15),{state:"attached"});
      assert.ok(await page.locator("[data-explore-stream]").evaluateAll(tiles=>tiles.every(t=>Number(t.dataset.exploreStream)%5===0)));
      await page.evaluate(()=>window.grid(false,true));
      await page.waitForSelector("[data-explore-stream]",{state:"detached"});
      await page.evaluate(()=>window.upload());
      const link=page.getByRole("link",{name:"Import videos from X links"});
      await link.locator("svg").waitFor();
      assert.equal(await link.getAttribute("href"),"/upload/import/x");
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(width,"px Explore autoplay, no-fill, fullscreen suspension, pagination, ad-free and Upload icon passed");
    }
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
