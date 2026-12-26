const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const esbuild = require("esbuild");

(async () => {
  const {outputFiles} = await esbuild.build({
    bundle:true, write:false, jsx:"automatic", nodePaths:[process.env.NODE_PATH],
    define:{"process.env.NEXT_PUBLIC_EXO_OUTSTREAM_ZONE":"undefined","process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:process.cwd(), loader:"jsx", contents:`
      import {createRoot} from "react-dom/client";
      import {Context} from "./app/components/RewardSession";
      import ExoDisplayAd from "./app/components/ads/ExoDisplayAd";
      import Widget from "./app/components/ads/WatchRecommendationWidget";
      import AdBreak from "./app/ad-break/AdBreakClient";
      import Spinner from "./app/components/ui/LoadingSpinner";
      const root = createRoot(document.querySelector("#root"));
      window.render = id => root.render(id ? <Widget key={id}/> : null);
      window.checkPlacements = () => root.render(<><Spinner/><AdBreak destination="/" /></>);
      window.pass=()=>root.render(<Context.Provider value={{until:"active"}}><Widget/><span id="pass"/></Context.Provider>);
      window.landscape=()=>root.render(<ExoDisplayAd zone="6149582"/>);
      window.render(1);
    `},
    plugins:[{name:"icons",setup(build){
      build.onResolve({filter:/^lucide-react$/},()=>({namespace:"stub",path:"icons"}));
      build.onLoad({filter:/.*/,namespace:"stub"},()=>({contents:"export const X=()=>null;"}));
    }}],
  });
  const browser = await chromium.launch({channel:"chrome"});
  try {
    for (const width of [375,768,1440]) {
      const page = await browser.newPage({viewport:{width,height:800}});
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      let loads = 0;
      // Intercept all traffic. No live advertising or tracking requests.
      await page.route("**/*",route=>{
        if (route.request().url() !== "https://a.magsrv.com/ad-provider.js") return route.abort();
        loads++;
        return route.fulfill({contentType:"application/javascript",body:`
          window.AdProvider = {push(command){
            if (!command.serve) throw Error("Missing serve command");
            window.calls = (window.calls || 0)+1;
            const slot = document.querySelector("ins[data-zoneid]:empty");
            if (!slot) throw Error("Duplicate serve command");
            if (!window.empty) {
              const tile = document.createElement("div");
              tile.style.cssText = "height:160px;width:100%";
              tile.textContent = "Test recommendation";
              slot.append(tile);
            }
          }};
        `});
      });
      await page.setContent('<div style="height:2200px"></div><div id="root" data-age-confirmed="false"></div>');
      await page.addScriptTag({content:outputFiles[0].text});
      const slot = page.locator('ins[data-zoneid="6147054"]');
      await page.locator('[data-display-zone="6147054"]').waitFor({state:"attached"});
      assert.equal(await slot.count(),0);
      const confirm = allowed=>page.evaluate(allowed=>document.querySelector("#root").dataset.ageConfirmed=String(allowed),allowed);
      const scroll = async y=>{
        await page.evaluate(y=>window.scrollTo(0,y),y);
        await page.waitForTimeout(150);
      };
      await scroll(9999);
      assert.equal(loads,0);
      await scroll(0);
      await confirm(true);
      await page.waitForTimeout(150);
      assert.equal(loads,0);
      await page.evaluate(()=>window.pass());
      await page.locator("#pass").waitFor({state:"attached"});
      await scroll(9999);
      assert.equal(await page.locator("[data-display-zone]").count(),0);
      assert.equal(loads,0);
      await page.evaluate(()=>window.render(1));
      await scroll(9999);
      const dismiss = page.getByRole("button",{name:"Close sponsored recommendations"});
      await dismiss.waitFor();
      assert.equal(await slot.count(),1);
      assert.deepEqual(await slot.evaluate(el=>({...el.dataset})),{
        zoneid:"6147054",keywords:"keywords",sub:"123450000",blockAdTypes:"0",exAv:"name",
      });
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.evaluate(()=>window.render(1));
      await scroll(0);
      await scroll(9999);
      assert.equal(await page.evaluate(()=>window.calls),1);
      await dismiss.click();
      await slot.waitFor({state:"detached"});
      await page.evaluate(()=>{window.empty=true;window.render(2);});
      await page.waitForFunction(()=>window.calls===2);
      await page.waitForTimeout(100);
      assert.equal(await dismiss.count(),0);
      assert.equal(loads,1);
      await page.evaluate(()=>{
        window.empty=false;
        document.querySelector("#root").previousElementSibling.remove();
        window.checkPlacements();
      });
      const spinner = page.getByRole("status",{name:"Loading"});
      await spinner.waitFor();
      assert.equal(await spinner.locator("path").count(),12);
      assert.equal(await spinner.getAttribute("width"),"56");
      assert.match(await spinner.getAttribute("class"),/text-white/);
      await page.waitForFunction(()=>window.calls===7);
      const ads = await page.locator("ins").evaluateAll(nodes=>nodes.map(n=>[n.dataset.zoneid,n.className]));
      assert.deepEqual(ads,[
        ["6147670","eas6a97888e2"],["6147672","eas6a97888e2"],
        ["6147674","eas6a97888e2"],["6147676","eas6a97888e2"],
        ["6147054","eas6a97888e20"],
      ]);
      await page.evaluate(()=>window.landscape());
      const landscape=page.locator('ins[data-zoneid="6149582"]');
      await landscape.waitFor({state:"attached"});
      assert.equal(await landscape.getAttribute("class"),"eas6a97888e2");
      assert.deepEqual(await landscape.evaluate(el=>({...el.dataset})),{
        zoneid:"6149582",keywords:"keywords",sub:"123450000",blockAdTypes:"0",exAv:"name",
      });
      assert.equal(loads,1);
      assert.deepEqual(errors,[]);
      console.log("Ad break",width,"all display zones, shared loader and spinner passed");
      console.log("Watch footer",width,"age, lazy loading, dismiss, navigation, no fill and deduplication passed");
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
