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
      import VideoFeed from "./app/components/feed/VideoFeed";
      import {createReelAdSchedule,ReelAdContext} from "./app/components/ads/useReelAds";
      import PostCard from "./app/components/feed/PostCard";
      import {createHomeAdSession,HomeAdContext} from "./app/components/ads/useHomeVideoAds";
      const root=createRoot(document.querySelector("#root"));
      const session=createHomeAdSession();
      window.views=[];
      window.homeSession=session;
      window.feed=(size)=>{
        window.reelSchedule=createReelAdSchedule();
        window.feedSize=size;
        window.views=[];
        root.render(<ReelAdContext.Provider value={window.reelSchedule}>
          <VideoFeed key={size} activeTab="forYou" withAds onTabChange={()=>{}}/>
        </ReelAdContext.Provider>);
      };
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
          isReelsShortcut:key=>["f","m","ArrowDown","ArrowUp","Escape"].includes(key),
          fetchForYouVideosBatch:async({limit,excludeIds})=>Array.from({length:window.feedSize},(_,i)=>({
            id:String(i+1),mediaId:i+1,username:"test",likes:0,likedByMe:false,src:"/creator"+(i+1)+".webm"
          })).filter(v=>!excludeIds.includes(v.mediaId)).slice(0,limit),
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
  await page.route("https://a.magsrv.com/ad-provider.js",route=>route.fulfill({
    contentType:"application/javascript",body:`
      window.AdProvider={push(){
        document.querySelectorAll('ins.eas6a97888e2[data-zoneid="6147676"]:empty').forEach(slot=>{
          slot.innerHTML='<div style="height:100px">Test feed card</div>';
        });
      }};
    `
  }));
  await page.setContent('<div id="root" data-age-confirmed="true"></div>');
  await page.addStyleTag({content:`
    .reels-card {width:340px; height:540px; position:relative}
    article {height:360px; position:relative}
    article > div.relative {height:270px; width:340px; position:relative}
    .absolute.inset-0 {position:absolute; inset:0}
    video {width:150px; height:100px}
    button {position:relative}
    body {margin:0}
    main {overflow-y:scroll;height:510px;scroll-snap-type:y mandatory}
    .reels-fullscreen main {height:100dvh}
    main>section {height:100%;scroll-snap-align:center;position:relative;overflow:hidden}
    section .reels-card, section .relative {height:100%;width:100%;position:relative}
    section .absolute {position:absolute}
    section video {width:100%;height:100%}
    section button.top-3.left-3 {top:12px; left:12px; z-index:30; width:44px; height:44px}
    ${require("node:fs").readFileSync("app/globals.css","utf8").match(/\.gg-rotated-frame[^}]+}\s*\.gg-rotated-frame > video[^}]+}/)[0]}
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
  await render([4]);
  await playing(4);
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

  await render([6]); // second unique Home video
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(preroll),1);
  assert.equal(await page.evaluate(()=>window.views.includes(6)),false);
  assert.equal(requests.some(r=>r.includes("/creator6.")),false);
  await render([4]);
  await playing(4);
  await render([6]);
  await click("Skip ad");
  assert.equal(count(preroll),1);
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
  scenario("empty"); // fourth, no fill
  await click("Next item");
  await playing(2);
  await click("Previous item");
  await playing(1);
  assert.equal(count(preroll),2);
  scenario("linear");
  await render([10]); // fifth, an additional pre-roll before the creator video
  await page.getByText(/Skip in/).waitFor();
  await click("Skip ad");
  await playing(10);
  assert.equal(count(preroll),3);
  for (const id of [11,10]) { // sixth and a replay
    await render([id]);
    await playing(id);
    assert.equal(count(preroll),3);
  }
  await render([13],false);
  await playing(13);
  assert.equal(count(preroll),3);
  await render([14]); // seventh
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(preroll),4);
  await playing(14); // ad completes normally
  assert.equal(new Set(requests.filter(url=>url.startsWith(preroll+"&cb="))).size,4);
  console.log("Home 2/4/5/7, skip, attribution, pause, replay, carousel, opt-in, no fill and completion passed");

  const reelTag="https://s.magsrv.com/v1/vast.php?idz=6145470&ex-av=name";
  const reelPause="https://s.magsrv.com/v1/vast.php?idz=6145472&ex-av=name";
  const vertical="https://s.magsrv.com/v1/vast.php?idzone=6147052";
  const impressions=()=>requests.filter(url=>url.endsWith("/impression")).length;
  const feed=size=>page.evaluate(size=>window.feed(size),size);
  const row=async index=>{
    const selector="main>section:not([data-feed-card])";
    await page.locator(selector).nth(index).waitFor({state:"attached"});
    await page.locator(selector).nth(index).evaluate(el=>{
      const main=el.parentElement;
      main.scrollTop=Array.from(main.children).indexOf(el)*main.clientHeight;
    });
  };
  const creator=async (index,id)=>{await row(index);await playing(id);};
  const adPlaying=()=>page.waitForFunction(()=>{
    const video=document.querySelector('[aria-label="Sponsored Reel"] video');
    return video && !video.paused && video.currentTime>0;
  });
  await page.evaluate(()=>{history.replaceState(null,"","/reels");document.querySelector("#root").dataset.ageConfirmed="false";});
  await feed(19);
  await page.waitForSelector(".reels-card");
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(()=>window.reelSchedule.has("1")),false);
  await page.evaluate(()=>document.querySelector("#root").dataset.ageConfirmed="true");
  await playing(1);
  const first=page.locator(".reels-card").first();
  const media=await first.locator("video").first().elementHandle();
  await first.getByRole("button",{name:"Rotate video",exact:true}).click();
  assert.equal(await media.evaluate(v=>v.parentElement.classList.contains("gg-rotated-frame")&&!v.paused&&getComputedStyle(v).objectFit==="contain"&&Math.abs(v.clientWidth-v.parentElement.clientHeight)<2),true);
  await first.getByRole("button",{name:"Restore video orientation"}).click();
  assert.equal(await media.evaluate(v=>v.isConnected&&!v.parentElement.classList.contains("gg-rotated-frame")),true);
  await creator(1,2);
  assert.equal(count(reelTag),0);
  await click("Enter fullscreen");
  await page.waitForSelector(".reels-fullscreen");
  await row(2);
  await page.getByText(/Skip in/).waitFor();
  const before=impressions();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Advertisement"] video')?.currentTime>0.3);
  await creator(3,4);
  await row(2);
  await page.waitForFunction(()=>document.querySelector('[aria-label="Advertisement"] video')?.currentTime>0.25);
  await click("Exit fullscreen");
  await click("Skip ad");
  await playing(3);
  assert.equal(count(reelTag),1);
  assert.equal(count(vertical),0);
  assert.equal(impressions(),before);
  await creator(3,4);
  await creator(2,3);
  assert.equal(count(reelTag),1);
  console.log("Short feed in-stream, fullscreen, interrupted playback, return and skip passed");

  await feed(36);
  await playing(1);
  await creator(1,2);
  await click("Enter fullscreen");
  await page.waitForSelector(".reels-fullscreen");
  await creator(2,3);
  await page.waitForFunction(()=>document.querySelectorAll("main>section:not([data-feed-card])").length===21);
  assert.equal(count(vertical),1);
  assert.equal(count(reelTag),1);
  const initial=impressions();
  await page.keyboard.press("ArrowDown");
  await adPlaying();
  assert.equal(await page.locator(".reels-fullscreen [aria-label='Sponsored Reel']").count(),1);
  assert.equal(await page.getByRole("button",{name:/Skip/}).count(),0);
  assert.equal(await page.evaluate(()=>window.views.length),3);
  await click("Exit fullscreen");
  await adPlaying();
  await creator(4,4);
  await row(3);
  await adPlaying();
  await click("Enter fullscreen");
  await adPlaying();
  await page.keyboard.press("ArrowDown");
  await playing(4);
  assert.equal(count(vertical),1);
  assert.equal(impressions(),initial+1);
  assert.deepEqual(await page.evaluate(()=>window.views),[1,2,3,4]);
  await creator(5,5);
  await page.keyboard.press("ArrowDown");
  await page.locator(".reels-fullscreen [data-feed-card]").first().getByText("Test feed card").waitFor();
  await page.waitForFunction(()=>Math.round(document.querySelector("main").scrollTop/document.querySelector("main").clientHeight)===6);
  assert.deepEqual(await page.evaluate(()=>window.views),[1,2,3,4,5]);
  await page.keyboard.press("ArrowDown");
  await playing(6);
  await creator(7,7);
  await row(8);
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(vertical),1);
  assert.equal(count(reelTag),2); // one short-feed break plus Reel 8
  await click("Skip ad");
  await playing(8);
  console.log("Vertical swipe, fullscreen, keyboard, scroll back and one impression passed");

  // A missed vertical break at 13 must not create a blank row, request an
  // extra pre-roll, or change the next scheduled format.
  scenario("empty");
  for(let i=9;i<=14;i++)await creator(i,i);
  assert.equal(count(vertical),2);
  assert.equal(count(reelTag),2);
  scenario("linear");
  for(let i=15;i<=17;i++)await creator(i,i);
  await row(18);
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(vertical),2);
  assert.equal(count(reelTag),3);
  await click("Skip ad");
  await playing(18);
  console.log("Alternating breaks at 3, 8, 13 and 18 with display cards and empty VAST passed");

  scenario("linear");
  await feed(10);
  await playing(1);
  await click("Enter fullscreen");
  await click("Pause video");
  await click("Resume video");
  await playing(1);
  await click("Pause video");
  await page.waitForTimeout(400);
  assert.equal(count(reelPause),1);
  await click("Play video");
  await playing(1);
  console.log("Fullscreen viewer pause, resume and cooldown passed");
};
