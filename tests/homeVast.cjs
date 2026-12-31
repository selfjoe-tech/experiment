const assert = require("node:assert/strict");
const esbuild = require("esbuild");

// Exercise the real cards, hook and VAST player in the same intercepted Chrome
// session as the other players. Stub unrelated UI and server actions.
module.exports = async function homeVast(page, requests, scenario) {
  const bundle = await esbuild.build({
    bundle:true, write:false, jsx:"automatic", nodePaths:[process.env.NODE_PATH],
    define:{"process.env.NEXT_PUBLIC_EXO_OUTSTREAM_ZONE":"undefined","process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:process.cwd(), loader:"jsx", contents:`
      import {createRoot} from "react-dom/client";
      import VideoFeed from "./app/components/feed/VideoFeed";
      import {createReelAdSchedule,ReelAdContext} from "./app/components/ads/useReelAds";
      import AdBreakClient from "./app/ad-break/AdBreakClient";
      import HomeFeedRows from "./app/components/feed/HomeFeedRows";
      import PostCard from "./app/components/feed/PostCard";
      import {createHomeAdSession,HomeAdContext} from "./app/components/ads/useHomeVideoAds";
      const root=createRoot(document.querySelector("#root"));
      const session=createHomeAdSession();
      window.views=[];
      window.homeSession=session;
      const mixedSession=createHomeAdSession();
      window.mixed=(size,free=false)=>{
        const posts=Array.from({length:size},(_,i)=>({
          id:101+i,username:"test",hashtags:[],likes:0,views:0,src:"/creator"+(101+i)+".webm",
          type:i===2?"image":i===4?"carousel":"video",
          carouselItems:i===4?[{type:"image",src:"/photo.png"},{type:"video",src:"/creator105.webm"}]:undefined
        }));
        root.render(<HomeAdContext.Provider value={free?null:mixedSession}>
          <HomeFeedRows posts={posts} viewerId={null}/>
        </HomeAdContext.Provider>);
      };
      window.breakPreview=()=>root.render(<AdBreakClient destination="/reels#finished"
        preview={{src:"/creator802.webm",poster:null,seconds:2}}/>);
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
        if (/\/(useReelAds|useHomeVideoAds|HomeCarousel|carouselDownloads|homeRotation)$/.test(path)) return;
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
          postStats:async()=>null, Repeat2:blank, registerView:async id=>window.views.push(id),
          isReelsShortcut:key=>["f","m","ArrowDown","ArrowUp","Escape"].includes(key),
          fetchRandomReels:async(limit,excludeIds)=>Array.from({length:window.feedSize},(_,i)=>({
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
  // A real long clip checks both the playback deadline and the resume links.
  const clip = require("node:child_process").execFileSync("ffmpeg",[
    "-v","error","-f","lavfi","-i","color=c=blue:s=160x90:r=10:d=45",
    "-c:v","libvpx","-b:v","40k","-f","webm","pipe:1"
  ]);
  const longVideo = route => route.fulfill({contentType:"video/webm",body:clip});
  await page.route("**/creator*.webm",longVideo);
  const preview = page.locator("article video").first();
  const watch = page.locator("article > a").filter({hasText:"Watch full video"});
  await render([30], false);
  await playing(30);
  assert.match(await watch.getAttribute("href"), /^\/watch\/video-30(?:\?s=\d+)?$/);
  await preview.evaluate(v=>{v.currentTime=29.5;});
  await page.getByText("Keep watching").waitFor();
  assert.equal(await watch.getAttribute("href"),"/watch/video-30?s=30");
  assert.ok(await preview.evaluate(v=>v.paused&&Math.abs(v.currentTime-30)<.05));
  await preview.evaluate(v=>{v.currentTime=35;void v.play().catch(()=>{});});
  await page.waitForFunction(()=>{const v=document.querySelector("article video");return v.paused&&Math.abs(v.currentTime-30)<.05});
  await render([3],false);
  await page.waitForSelector('img[alt^="Photo"]');
  assert.equal(await watch.count(),0);
  await click("Next item");
  await playing(1);
  await preview.evaluate(v=>{v.currentTime=31;});
  await page.getByText("Keep watching").waitFor();
  await page.waitForFunction(()=>document.querySelector("article > a")?.getAttribute("href")==="/carousel/3?item=1&s=30");
  assert.ok(await preview.evaluate(v=>v.paused&&Math.abs(v.currentTime-30)<.05));
  await click("Next item");
  await playing(2);
  assert.equal(await page.getByText("Keep watching").count(),0);
  await render([]);
  await page.waitForSelector("article",{state:"detached"});
  await page.unroute("**/creator*.webm",longVideo);
  console.log("Home button, 30-second limit, seek guard and carousel resume links passed");
  requests.length=0;
  scenario("linear");
  await render([4]);
  await playing(4);
  assert.equal(count(preroll),0);
  await render([4]);
  await playing(4);
  await click("Pause video");
  await click("Play video");
  await playing(4);
  assert.equal(count(pause),0);
  await render([]);
  await page.waitForSelector("article",{state:"detached"});
  await render([4]);
  await playing(4);
  assert.equal(count(preroll),0);

  await render([5]);
  await playing(5);
  assert.equal(count(preroll),0);
  await render([7]);
  await playing(7);
  assert.equal(count(preroll),0);
  await render([6]); // fourth video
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
  await click("Next item");
  await playing(2);
  await click("Previous item");
  await playing(1);
  assert.equal(count(preroll),1); // the carousel is video post five
  await render([9]);
  await playing(9);
  scenario("empty");
  await render([10]);
  await playing(10);
  assert.equal(count(preroll),2); // empty VAST on seventh, no replacement
  assert.equal(await page.locator("[data-display-zone]").count(),0);
  scenario("linear");
  for(const id of [11,10,12]) { await render([id]); await playing(id); }
  await render([13],false);
  await playing(13);
  assert.equal(count(preroll),2);
  await render([14]);
  await page.getByText(/Skip in/).waitFor();
  await click("Skip ad");
  await playing(14);
  assert.equal(new Set(requests.filter(url=>url.startsWith(preroll+"&cb="))).size,3);
  console.log("Home recovery after no fill, replay, carousel, ad-free and skip passed");
  requests.length=0;

  // A photo and an unopened carousel are interleaved between clips.
  const mixed=(size,free=false)=>page.evaluate(([size,free])=>window.mixed(size,free),[size,free]);
  const seePost=async i=>{
    const media=page.locator("article").nth(i-1).locator(":scope > div.relative").first();
    await media.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
  };
  await page.addStyleTag({content:"article{height:750px} article > div.relative{height:600px}"});
  await mixed(7);
  await playing(101);
  // Swipe past the second video without activating it.
  await seePost(3);
  await page.waitForTimeout(220);
  assert.equal(count(preroll),0);
  await seePost(4);
  await playing(104);
  await seePost(5);
  await page.waitForTimeout(220);
  await seePost(6);
  await playing(106);
  assert.equal(count(preroll),0);
  await seePost(7);
  await page.getByText(/Skip in/).waitFor();
  await click("Skip ad");
  await playing(107);
  await mixed(10);
  await seePost(8);
  await playing(108);
  await seePost(9);
  await playing(109);
  assert.equal(count(preroll),1);
  await seePost(10);
  await page.getByText(/Skip in/).waitFor();
  await click("Skip ad");
  await playing(110);
  assert.equal(count(preroll),2);
  assert.equal(await page.locator("[data-display-zone]").count(),2);
  await mixed(10,true);
  await page.waitForFunction(()=>!document.querySelector("[data-display-zone]"));
  await page.evaluate(()=>scrollTo(0,0));
  await render([]);
  console.log("Video-only Home schedule ignores photos and survives pagination");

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
  await creator(2,3);
  assert.equal(count(reelTag),0);
  await click("Enter fullscreen");
  await page.waitForSelector(".reels-fullscreen");
  await row(3);
  await page.getByText(/Skip in/).waitFor();
  const before=impressions();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Advertisement"] video')?.currentTime>0.3);
  await creator(4,5);
  await row(3);
  await page.waitForFunction(()=>document.querySelector('[aria-label="Advertisement"] video')?.currentTime>0.25);
  await click("Exit fullscreen");
  await click("Skip ad");
  await playing(4);
  assert.equal(count(reelTag),1);
  assert.equal(count(vertical),0);
  assert.equal(impressions(),before);
  await creator(4,5);
  await creator(3,4);
  assert.equal(count(reelTag),1);
  console.log("Short feed in-stream, fullscreen, interrupted playback, return and skip passed");

  await feed(36);
  await playing(1);
  await creator(1,2);
  await click("Enter fullscreen");
  await page.waitForSelector(".reels-fullscreen");
  scenario("empty");
  for(let i=3;i<=12;i++) {
    if(i===6 || i===11) {
      await page.keyboard.press("ArrowDown");
      await page.locator("[data-feed-card]").nth(i===6?0:1).getByText("Test feed card").waitFor();
      await page.waitForTimeout(300);
      assert.equal(count(reelTag),1+Math.floor((i-2)/3));
    }
    await creator(i-1,i);
    assert.equal(count(reelTag),1+Math.floor((i-1)/3));
  }
  assert.equal(count(vertical),0);
  assert.deepEqual(await page.evaluate(()=>window.views),Array.from({length:12},(_,i)=>i+1));
  await click("Pause video");
  await page.waitForTimeout(300);
  assert.equal(count(reelPause),0);
  await click("Play video");
  await playing(12);
  scenario("linear");
  await row(12);
  await page.getByText(/Skip in/).waitFor();
  await click("Skip ad");
  await playing(13);
  assert.equal(count(reelTag),5);
  console.log("Reels in-stream after three videos, banners after 5 and 10, no-fill, pause and pagination passed");

  const breakTag="https://s.magsrv.com/v1/vast.php?idz=6145456";
  const beforeBreak=count(breakTag);
  await page.addStyleTag({content:'main{scroll-snap-type:none;height:auto;overflow:visible} section[aria-label="Short video preview"]{position:relative;width:320px;height:240px}'});
  await page.evaluate(()=>{
    window.views=[];
    document.querySelector("#root").dataset.ageConfirmed="false";
    window.breakPreview();
  });
  await page.waitForTimeout(250);
  assert.equal(count(breakTag),beforeBreak);
  assert.equal(requests.some(url=>url.endsWith("creator802.webm")),false);
  await page.evaluate(()=>document.querySelector("#root").dataset.ageConfirmed="true");
  await page.getByText(/Skip in/).waitFor();
  assert.equal(count(breakTag),beforeBreak+1);
  assert.ok(requests.some(url=>url.endsWith("creator802.webm")));
  assert.equal(await page.locator("video[aria-label='Short preview']").evaluate(v=>v.paused),true);
  assert.equal(await page.locator("section[aria-label='Short video preview'] video").evaluateAll(v=>v.length===2 && v.every(x=>x.muted)),true);
  assert.equal(await page.getByRole("button",{name:"Unmute ad"}).count(),0);
  await playing(802);
  await page.waitForURL("**/reels#finished");
  assert.deepEqual(await page.evaluate(()=>window.views),[]);
  console.log("Automatic muted ad-break pre-roll, real preview playback, redirect and no creator view passed");
};
