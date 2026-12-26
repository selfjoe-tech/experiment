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
          if(requests>2) return route.fulfill({status:204,headers});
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
      await page.waitForSelector(tile(1));
      await page.waitForTimeout(210);
      assert.equal(requests,0);
      // Count only video tiles, excluding banners and overscan rows.
      const visibleIds=()=>page.evaluate(()=>[...document.querySelectorAll("[data-explore-stream]")]
        .filter(el=>{
          const r=el.getBoundingClientRect();
          return Math.min(innerHeight,r.bottom)-Math.max(0,r.top)>=r.height/2;
        }).map(t=>t.dataset.exploreStream));
      const firstBatch=await visibleIds();
      assert.ok(firstBatch.length>2);
      await page.evaluate(()=>document.querySelector("#root").setAttribute("data-age-confirmed","true"));
      const ad="[data-explore-stream] [role=group] video";
      const checked=new Set();
      for(const ordinal of [1,2]){
        await page.waitForFunction(({ad,prior})=>[...document.querySelectorAll(ad)].some(v=>
          v.currentTime>0&&!prior.includes(v.closest("[data-explore-stream]").dataset.exploreStream)),
          {ad,prior:[...checked]});
        assert.equal(await page.locator(ad).count(),1);
        assert.equal(requests,ordinal);
        const id=await page.locator(ad).evaluate(v=>v.closest("[data-explore-stream]").dataset.exploreStream);
        checked.add(id);
        assert.ok(await page.locator(tile(id)+" button video").evaluate(v=>v.muted&&v.paused&&v.currentTime===0));
        assert.ok(await page.locator(ad).evaluate(v=>v.muted));
      }
      const waitForPreviews=ids=>page.waitForFunction(ids=>ids.every(id=>{
        const v=document.querySelector('[data-explore-stream="'+id+'"] button video');
        return v&&v.muted&&!v.paused&&v.currentTime>0;
      }),ids);
      await waitForPreviews(firstBatch);
      assert.equal(requests,firstBatch.length);
      await page.locator(tile(1)+" button video").click();
      assert.deepEqual(await page.evaluate(()=>window.clicked),["1",0]);
      await page.evaluate(()=>window.grid(true));
      await page.waitForSelector("[data-explore-stream]",{state:"detached"});
      await page.evaluate(()=>window.grid());
      await waitForPreviews(firstBatch);
      assert.equal(requests,firstBatch.length,"no duplicate breaks after closing fullscreen");

      // Cross both 12-video page boundaries, including remounts and revisits.
      for(let i=0;i<12;i++){
        await page.evaluate(()=>window.scrollBy(0,window.innerHeight*0.7));
        await page.waitForTimeout(240);
        const ids=await visibleIds();
        assert.ok(ids.length);
        await waitForPreviews(ids);
        if(ids.includes("36"))break;
      }
      assert.equal(requests,36,"one opportunity for every video across three pages");
      await page.evaluate(()=>window.scrollTo(0,0));
      await waitForPreviews(firstBatch);
      assert.equal(requests,36);
      await page.evaluate(()=>window.grid(false,true));
      await page.waitForSelector("[data-explore-stream]",{state:"detached"});
      await page.waitForTimeout(200);
      assert.equal(requests,36);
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
