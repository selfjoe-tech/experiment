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
      import VideoCard from "./app/components/feed/VideoCard";
      import {createFeedAdSchedule} from "./app/components/ads/feedAdSchedule";
      import {ReelAdContext} from "./app/components/ads/useReelAds";
      import PostCard from "./app/components/feed/PostCard";
      import {createHomeAdSession,HomeAdContext} from "./app/components/ads/useHomeVideoAds";
      const root=createRoot(document.querySelector("#root"));
      const session=createHomeAdSession();
      window.views=[];
      window.homeSession=session;
      window.reelSchedule=createFeedAdSchedule();
      window.reel=id=>root.render(<ReelAdContext.Provider value={window.reelSchedule}>
        <VideoCard key={id} loadLevel="active" isMuted fillContainer video={{id,mediaId:id,username:"test",likes:0,likedByMe:false,src:"/creator"+id+".webm"}}/>
      </ReelAdContext.Provider>);
      window.render=(ids,home=true)=>{
        const items=[{type:"image",src:"/photo.png"},{type:"video",src:"/creator1.webm"},{type:"video",src:"/creator2.webm"}];
        root.render(<HomeAdContext.Provider value={home?session:null}>
          {ids.map(id=><PostCard key={id} viewerId={null} post={{id,username:"test",likes:0,views:0,hashtags:[],
            src:"/creator"+id+".webm",type:id===3?"carousel":"video",carouselItems:id===3?items:undefined}}/>)}
        </HomeAdContext.Provider>);
      };
    `},
    plugins:[{name:"stubs",setup(build){
      build.onResolve({filter:/^(@\/|next\/|lucide-react|\.\.\/(icons|skeletons)\/)/},({path})=>{
        if (/\/(useReelAds|useHomeVideoAds|HomeCarousel|carouselDownloads)$/.test(path)) return;
        return {namespace:"mock",path};
      });
      build.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
        const blank=()=>null;
        module.exports=Object.assign(blank,{
          getUserIdFromCookies:async()=>"", Drawer:blank, DrawerContent:blank, DrawerTitle:blank,
          DrawerHeader:blank, Input:blank, Button:blank, SendHorizonal:blank, EllipsisIcon:blank,
          Maximize2:blank, Minimize2:blank, ArrowUpRightFromSquare:blank, MoveLeft:blank,
          Loader:blank, LoaderCircle:blank, LoaderPinwheel:blank, ChevronLeftIcon:blank,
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
    .reels-card {width:340px; height:540px; position:relative}
    article {height:360px; position:relative}
    article > div.relative {height:270px; width:340px; position:relative}
    .absolute.inset-0 {position:absolute; inset:0}
    video {width:150px; height:100px}
    button {position:relative}
  `});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const preroll="https://s.magsrv.com/v1/vast.php?idz=6145498&ex-av=name";
  const pause="https://s.magsrv.com/v1/vast.php?idz=6145560&ex-av=name";
  const count=tag=>requests.filter(url=>url===tag||url.startsWith(tag+"&cb=")).length;
  const render=(ids,home=true)=>page.evaluate(([ids,home])=>window.render(ids,home),[ids,home]);
  const click=name=>page.getByRole("button",{name,exact:true}).first().evaluate(button=>button.click());
  const playing=id=>page.waitForFunction(id=>[...document.querySelectorAll("video")].some(
    v=>v.src.endsWith("creator"+id+".webm")&&!v.paused&&v.currentTime>0),id);
  requests.length=0;
  scenario("linear");
  await render([4,5]);
  await playing(4);
  await playing(5);
  assert.equal(count(preroll),0);
  await render([4]);
  await playing(4);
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
  assert.equal(count(preroll),0);

  await render([6]); // third unique Home video
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(preroll),1);
  assert.equal(await page.evaluate(()=>window.views.includes(6)),false);
  assert.equal(requests.some(r=>r.includes("/creator6.")),false);
  await click("Skip ad");
  await playing(6);
  await page.waitForFunction(()=>window.views.includes(6));
  await render([3]);
  await page.waitForSelector('img[alt^="Photo"]');
  await page.waitForTimeout(300);
  await click("Next item");
  await playing(1);
  await click("Pause");
  await click("Resume video");
  await playing(1);
  assert.equal(count(pause),3);
  await click("Next item");
  await playing(2);
  await click("Previous item");
  await playing(1);
  assert.equal(count(preroll),1);
  scenario("empty");
  await render([10]); // sixth, no fill
  await playing(10);
  assert.equal(count(preroll),2);
  scenario("linear");
  for (const id of [11,10,12]) {
    await render([id]);
    await playing(id);
    assert.equal(count(preroll),2);
  }
  await render([13],false);
  await playing(13);
  assert.equal(count(preroll),2);
  await render([14]); // ninth
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(preroll),3);
  await playing(14); // ad completes normally
  assert.equal(new Set(requests.filter(url=>url.startsWith(preroll+"&cb="))).size,3);
  console.log("Home 3/6/9, skip, attribution, pause, replay, carousel, opt-in, no fill and completion passed");

  const reelTag="https://s.magsrv.com/v1/vast.php?idz=6145470&ex-av=name";
  const reelPause="https://s.magsrv.com/v1/vast.php?idz=6145472&ex-av=name";
  const reel=id=>page.evaluate(id=>window.reel(id),id);
  await page.evaluate(()=>document.querySelector("#root").dataset.ageConfirmed="false");
  await reel(100);
  await page.waitForSelector(".reels-card");
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(()=>window.reelSchedule.has("100")),false);
  await page.evaluate(()=>document.querySelector("#root").dataset.ageConfirmed="true");
  await playing(100);
  await click("Pause video");
  await click("Resume video");
  await playing(100);
  assert.equal(count(reelPause),1);
  await reel(101);
  await playing(101);
  await reel(100);
  await playing(100);
  assert.equal(count(reelTag),0);
  await reel(102); // third Reel
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(reelTag),1);
  assert.equal(await page.evaluate(()=>document.querySelector('video[src$="creator102.webm"]').paused),true);
  await click("Skip ad");
  await playing(102);
  for (const id of [103,102,104]) {
    await reel(id);
    await playing(id);
    assert.equal(count(reelTag),1);
  }
  scenario("empty");
  await reel(105); // sixth
  await playing(105);
  assert.equal(count(reelTag),2);
  scenario("linear");
  for (const id of [106,107]) {
    await reel(id);
    await playing(id);
    assert.equal(count(reelTag),2);
  }
  await reel(108); // ninth
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(reelTag),3);
  await playing(108);
  assert.equal(count(reelPause),1);
  assert.equal(count(preroll),3);
  console.log("Reels 3/6/9, age gate, viewer pause, skip, replay, no fill and playback resume passed");
};
