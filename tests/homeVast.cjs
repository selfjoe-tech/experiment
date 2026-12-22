const assert = require("node:assert/strict");
const esbuild = require("esbuild");

// Exercise the real cards, hook and VAST player in the same intercepted Chrome
// session as the other players. Stub unrelated UI and server actions.
module.exports = async function homeVast(page, requests, scenario) {
  const bundle = await esbuild.build({
    bundle:true, write:false, jsx:"automatic", nodePaths:[process.env.NODE_PATH],
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:process.cwd(), loader:"jsx", contents:`
      import {createRoot} from "react-dom/client";
      import PostCard from "./app/components/feed/PostCard";
      import {createHomeAdSession,HomeAdContext} from "./app/components/ads/useHomeVideoAds";
      const root=createRoot(document.querySelector("#root"));
      const session=createHomeAdSession();
      window.views=[];
      window.render=(ids,home=true)=>{
        const items=[{type:"image",src:"/photo.png"},{type:"video",src:"/creator1.webm"},{type:"video",src:"/creator2.webm"}];
        root.render(<HomeAdContext.Provider value={home?session:null}>
          {ids.map(id=><PostCard key={id} viewerId={null} post={{id,username:"test",likes:0,views:0,hashtags:[],
            src:"/creator"+id+".webm",type:id===3?"carousel":"video",carouselItems:id===3?items:undefined}}/>)}
        </HomeAdContext.Provider>);
      };
    `},
    plugins:[{name:"stubs",setup(build){
      build.onResolve({filter:/^(@\/|next\/|lucide-react)/},({path})=>{
        if (/\/(useHomeVideoAds|HomeCarousel|carouselDownloads)$/.test(path)) return;
        return {namespace:"mock",path};
      });
      build.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
        const blank=()=>null;
        module.exports=Object.assign(blank,{
          useNearVideoPoster:()=>({nearby:true}), useRouter:()=>({}),
          registerView:async id=>window.views.push(id),
          useRecommendationWatchTime:blank, relativePostTime:blank, StoryAvatar:blank,
          Dialog:blank, DialogContent:blank, DialogTitle:blank,
          ArrowUpRight:blank, Bookmark:blank, Check:blank, Download:blank, Ellipsis:blank,
          Eye:blank, Heart:blank, Loader2:blank, MessageCircle:blank, Pause:blank, Play:blank,
          Send:blank, Volume2:blank, VolumeX:blank, X:blank, ChevronLeft:blank,
          ChevronRight:blank, Maximize:blank
        });
      `}));
    }}],
  });
  page.on("pageerror",error=>console.error(error.message));
  await page.setContent('<div id="root" data-age-confirmed="true"></div>');
  await page.addStyleTag({content:`
    article {height:360px; position:relative}
    article > div.relative {height:270px; width:340px; position:relative}
    .absolute.inset-0 {position:absolute; inset:0}
    video {width:150px; height:100px}
    button {position:relative}
  `});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const preroll="https://s.magsrv.com/v1/vast.php?idz=6145498&ex-av=name";
  const pause="https://s.magsrv.com/v1/vast.php?idz=6145560&ex-av=name";
  const count=tag=>requests.filter(url=>url===tag).length;
  const render=(ids,home=true)=>page.evaluate(([ids,home])=>window.render(ids,home),[ids,home]);
  const click=name=>page.getByRole("button",{name,exact:true}).first().evaluate(button=>button.click());
  const playing=id=>page.waitForFunction(id=>[...document.querySelectorAll("video")].some(
    v=>v.src.endsWith("creator"+id+".webm")&&!v.paused&&v.currentTime>0),id);
  requests.length=0;
  scenario("linear");
  await render([4,5]);
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(preroll),1);
  assert.deepEqual(await page.evaluate(()=>window.views),[]);
  assert.equal(requests.some(r=>r.includes("/creator")),false);
  await click("Skip ad");
  await playing(4);
  await page.waitForFunction(()=>window.views.includes(4));
  await playing(5);
  assert.equal(count(preroll),2);
  await click("Pause video");
  await click("Resume video");
  await playing(4);
  await click("Pause video");
  await click("Close ad");
  await click("Play video");
  await playing(4);
  assert.equal(count(pause),2);
  await render([]);
  await page.waitForSelector("article",{state:"detached"});
  await render([4]);
  await playing(4);
  assert.equal(count(preroll),2);
  await render([3]);
  await page.waitForSelector('img[alt^="Photo"]');
  await page.waitForTimeout(350);
  assert.equal(count(preroll),2);
  scenario("empty");
  await click("Next item");
  await playing(1);
  assert.equal(count(pause),2);
  scenario("linear");
  await click("Pause");
  await click("Resume video");
  await playing(1);
  assert.equal(count(pause),3);
  await click("Next item");
  await page.getByText(/Skip in/).waitFor();
  await click("Previous item");
  await playing(1);
  assert.equal(count(preroll),4);
  await render([6],false);
  await playing(6);
  await page.waitForTimeout(350);
  assert.equal(count(preroll),4);
  console.log("Home queued pre-roll, skip, view attribution, pause, replay, carousel and opt-in passed");
};
