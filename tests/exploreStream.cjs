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
      build.onResolve({filter:/explore\/data$|FullscreenImageOverlay$|^next\/navigation$|^@\/app\/components\/(stories|upload)\/|^@\/lib\//},({path})=>({namespace:"fixture",path}));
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
      let scripts=0;
      const headers={"Access-Control-Allow-Origin":"*"};
      // Simulate independent, provider-managed muted players. Do not send any
      // real ad requests, impressions or clicks.
      await page.route("**/*",route=>{
        const url=route.request().url();
        if(url==="https://a.magsrv.com/ad-provider.js"){
          scripts++;
          return route.fulfill({contentType:"application/javascript",body:`
            window.outstreamRequests=0;
            window.AdProvider={push(){
              document.querySelectorAll("ins[data-zoneid]:not([data-served])").forEach(slot=>{
                slot.dataset.served="1";
                if(slot.dataset.zoneid!=="6152858"){
                  slot.innerHTML='<div style="height:65px">Banner</div>';
                  return;
                }
                if(++window.outstreamRequests===4)return; // no fill
                const v=document.createElement("video");
                v.muted=true; v.playsInline=true; v.loop=true;
                v.style.cssText="display:block;width:100%;aspect-ratio:16/9";
                v.src="https://mock.invalid/outstream.webm";
                slot.appendChild(v);
                new IntersectionObserver(([entry])=>{
                  if(entry.isIntersecting && entry.intersectionRatio>=0.5) v.play().catch(()=>{});
                  else v.pause();
                },{threshold:0.5}).observe(v);
              });
            }};
          `});
        }
        if(url.endsWith(".webm"))return route.fulfill({headers,body:video,contentType:"video/webm"});
        if(url.includes("vast.php"))errors.push("unexpected pre-roll");
        return route.abort();
      });
      await page.setContent('<div id="root" data-age-confirmed="false"></div>');
      await page.addStyleTag({content:css.css});
      await page.addScriptTag({content:outputFiles[0].text});
      const slot='[data-outstream-zone="6152858"]';
      const button='button[aria-label^="Play video,"]';
      await page.waitForSelector(slot);
      await page.waitForTimeout(210);
      assert.equal(scripts,0);
      assert.equal(await page.locator(slot).count(),await page.locator(button).count());
      await page.evaluate(()=>document.querySelector("#root").setAttribute("data-age-confirmed","true"));
      const simultaneous=()=>page.waitForFunction(selector=>Array.from(document.querySelectorAll(selector+" video"))
        .filter(v=>v.muted&&!v.paused&&v.currentTime>0).length>=2,slot);
      await simultaneous();
      assert.equal(scripts,1);
      assert.ok(await page.locator(slot+" ins").evaluateAll(nodes=>nodes.every(el=>
        el.matches("ins.eas6a97888e37")&&el.dataset.zoneid==="6152858"&&
        el.dataset.keywords==="keywords"&&el.dataset.sub==="123450000"&&
        el.dataset.blockAdTypes==="0"&&el.dataset.exAv==="name")));
      assert.equal(await page.locator(slot+" ins").count(),await page.evaluate(()=>window.outstreamRequests));
      assert.ok(await page.locator(slot).count()>await page.locator(slot+" ins").count(),"offscreen slots stay idle");
      assert.ok(await page.locator(slot).evaluateAll(nodes=>nodes.every(el=>{
        const b=el.parentElement.querySelector("button").getBoundingClientRect();
        return el.getBoundingClientRect().top>=b.bottom-1;
      })));
      await page.locator(button).first().click();
      assert.deepEqual(await page.evaluate(()=>window.clicked),["1",0]);
      const first=await page.locator(slot+" video").first().elementHandle();
      await page.evaluate(()=>window.grid(true));
      await page.waitForFunction(v=>v.paused,first);
      await page.evaluate(()=>window.grid());
      await simultaneous();
      assert.ok(await first.evaluate(v=>v.isConnected));
      await page.waitForFunction(()=>window.outstreamRequests>=4);
      await page.waitForFunction(sel=>document.querySelectorAll(sel).length===
        document.querySelectorAll('button[aria-label^="Play video,"]').length-1,slot);
      assert.equal(await page.locator(slot+" ins:empty").count(),0,"unfilled ad collapses");
      for(let i=0;i<22;i++){
        await page.evaluate(()=>window.scrollBy(0,window.innerHeight*0.65));
        await page.waitForTimeout(200);
        if(await page.evaluate(()=>window.outstreamRequests===36))break;
      }
      await page.waitForFunction(()=>window.outstreamRequests===36);
      assert.equal(await page.locator(button).count(),36);
      assert.ok(await first.evaluate(v=>v.paused));
      await page.evaluate(()=>window.scrollTo(0,0));
      await simultaneous();
      assert.equal(await page.evaluate(()=>window.outstreamRequests),36);
      assert.equal(scripts,1);
      await page.evaluate(()=>window.grid(false,true));
      await page.waitForSelector(slot,{state:"detached"});
      assert.equal(await page.locator("ins").count(),0);
      await page.evaluate(()=>window.upload());
      const link=page.getByRole("link",{name:"Import videos from X links"});
      await link.locator("svg").waitFor();
      assert.equal(await link.getAttribute("href"),"/upload/import/x");
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(width,"px simultaneous Explore outstream, no-fill, fullscreen suspension, pagination, ad-free and Upload icon passed");
    }
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
