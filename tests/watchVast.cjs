const {chromium}=require('playwright-core');
const {stripTypeScriptTypes}=require("node:module");
const fs=require("node:fs");
const assert=require("node:assert/strict");
// Use a synthetic 2s clip. Requests are intercepted before the first navigation.
require("node:child_process").execFileSync("ffmpeg",[
  "-v","error","-f","lavfi","-i","color=c=blue:s=240x160:d=2","-c:v","libvpx",
  "-b:v","120k","-y",require("node:path").join(require("node:os").tmpdir(),"watch-test.webm")
]);
const js=stripTypeScriptTypes(["watchVast","watchAdSlot"].map(k=>fs.readFileSync("app/components/ads/"+k+".ts","utf8").replace(/^import .*$/gm,'').replace(/export /g,'')).join("\n"));
(async()=>{
const browser=await chromium.launch({channel:'chrome'});
try {
const page=await browser.newPage({viewport:{width:390,height:800}});
page.setDefaultTimeout(10000);
const requests=[],failures=[];
page.on('pageerror',err=>failures.push(err.message));
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+W7S0AAAAASUVORK5CYII=','base64');
const headers={'Access-Control-Allow-Origin':'*'};
const base='https://mock.invalid/';
let scenario="linear";
const linear='<Linear skipoffset="00:00:01"><TrackingEvents>'+['start','firstQuartile','midpoint','thirdQuartile','complete','skip','mute','unmute'].map(k=>'<Tracking event="'+k+'">'+base+k+'</Tracking>').join('')+'</TrackingEvents><VideoClicks><ClickThrough>https://site.invalid/</ClickThrough></VideoClicks><MediaFiles><MediaFile type="video/webm"><![CDATA['+base+'video.webm]]></MediaFile></MediaFiles></Linear>';
const banner='<NonLinearAds><NonLinear width="300" height="250"><StaticResource creativeType="image/png">'+base+'banner.png</StaticResource><NonLinearClickThrough>https://site.invalid/promo</NonLinearClickThrough></NonLinear></NonLinearAds>';
const xml=part=>'<VAST version="3.0"><Ad><InLine><Impression>'+base+'impression</Impression><Creatives><Creative>'+part+'</Creative></Creatives></InLine></Ad></VAST>';
await page.route('**/*',async route=>{
 const path=route.request().url();
 requests.push(path);
 if(path===base)return route.fulfill({contentType:'text/html',body:'<div data-age-confirmed="false"><div id="slot" style="width:330px;height:530px"></div></div>'});
 if(path.startsWith('https://s.magsrv.com/')||path===base+'wrapper'){
   if(scenario==='timeout')return;
   if(scenario==='cancel')await new Promise(r=>setTimeout(r,400));
   let body=xml(path.includes('6145468')||path.includes('6145472')||path.includes('6145560')||scenario==='reel-banner'?banner:linear);
   if(scenario==='empty')body='<VAST/>';
   if(scenario==='mixed')body=xml(banner+linear.replace('video/webm','Video/WebM; codecs=vp8'));
   if(scenario==='files')body=xml(linear.replace('<MediaFiles>','<MediaFiles><MediaFile type="video/mp4">'+base+'bad.mp4</MediaFile>'));
   if(scenario==='multiple')body=xml(linear).replace('<Ad>', '<Ad><InLine><Impression>'+base+'unused</Impression></InLine></Ad><Ad>');
   if(scenario==='broken')body='<VAST><Error>';
   if(scenario==='unsafe')body=body.replace(base+'banner.png','javascript:alert(1)');
   if(scenario==='unsupported')body=body.replace('video/webm','application/javascript');
   if(scenario==='wrapper'&&path!==base+'wrapper')body='<VAST><Ad><Wrapper><Impression>'+base+'wrapperImp</Impression><VASTAdTagURI>'+base+'wrapper</VASTAdTagURI></Wrapper></Ad></VAST>';
   if(scenario==='blocked')return route.abort();
   return route.fulfill({headers,contentType:'application/xml',body}).catch(()=>{});
 }
 if(path===base+'video.webm'||path.startsWith(base+'creator'))return route.fulfill({headers,contentType:'video/webm',body:scenario==='videoerror'?Buffer.from('oops'):fs.readFileSync(require("node:path").join(require("node:os").tmpdir(),"watch-test.webm"))});
 return route.fulfill({headers,contentType:'image/png',body:pixel});
});
await page.goto(base);
await page.addScriptTag({content:js+'\nwindow.mount=mountWatchAd;'});
const begin=async (mode,scene)=>{
 requests.length=0;
 scenario=scene;
 await page.evaluate(mode=>{window.stopSlot?.();window.results=[];window.stopSlot=window.mount(document.querySelector("#slot"),mode,resume=>window.results.push(resume));},mode);
};
const done=async(resume=false)=>{
 await page.waitForFunction(()=>window.results.length>0);
 await page.waitForTimeout(80);
 assert.deepEqual(await page.evaluate(()=>window.results),[resume]);
 assert.equal(await page.locator('#slot > *').count(),0);
};
const count=p=>requests.filter(r=>r===base+p).length;
await begin('preroll','wrapper');
await page.waitForTimeout(220);
assert.equal(requests.length,0);
await page.evaluate(()=>document.querySelector('[data-age-confirmed]').dataset.ageConfirmed="true");
await page.waitForSelector('video');
await page.getByText('Unmute ad').click();
await page.getByText('Mute ad',{exact:true}).click();
await done();
assert.equal(requests.filter(s=>s==='https://s.magsrv.com/v1/vast.php?idz=6145456').length,1);
for(const k of ['start','firstQuartile','midpoint','thirdQuartile','complete','impression','wrapperImp','mute','unmute'])assert.equal(count(k),1,k);
console.log('age gate, wrapper, full playback, audio and impression/trackers passed');
await begin('preroll','linear');
await page.getByText('Skip ad',{exact:true}).click();
await done();assert.equal(count('impression'),1);assert.equal(count('skip'),1);assert.equal(count('complete'),0);
console.log('skip passed');
for(const resume of [false,true]){
 await begin('pause','banner');
 await page.waitForSelector('img');
 assert.ok(requests.includes('https://s.magsrv.com/v1/vast.php?idz=6145468&ex-av=name'));
 assert.equal(await page.locator('a').getAttribute('href'),'https://site.invalid/promo');
 await page.getByText(resume?'Resume video':'Close ad').click();
 await done(resume);assert.equal(count('impression'),1,JSON.stringify(requests));
}
console.log('pause, close, resume and click target passed');
const reelUrl='https://s.magsrv.com/v1/vast.php?idz=6145470&ex-av=name';
await begin('reelPreroll','reel-banner');
await done();
assert.equal(count('impression'),0);
assert.equal(count('banner.png'),0);
await begin('reelPreroll','linear');
assert.equal(await page.getByText(/Skip in/).isDisabled(),true);
await page.getByText('Skip ad',{exact:true}).click();
await done();
assert.equal(requests.filter(url=>url.startsWith(reelUrl+"&cb=")).length,1);
assert.equal(count('skip'),1);
await begin('reelPause','banner');
await page.getByText('Resume video').click();
await done(true);
assert.ok(requests.includes('https://s.magsrv.com/v1/vast.php?idz=6145472&ex-av=name'));
assert.equal(count('impression'),1);
await begin('reelPreroll','empty');
await done();assert.equal(count('impression'),0);
console.log('Reel pre-roll, banner rejection, no fill and pause passed');
await begin('pause','cancel');
await page.waitForTimeout(130);
await page.evaluate(()=>window.stopSlot());await page.waitForTimeout(500);
assert.equal(count('impression'),0);assert.equal(await page.locator('img').count(),0);
for(const k of ['empty','blocked','broken','unsupported','unsafe','videoerror','timeout']){
 await begin(k==='unsafe'?'pause':'preroll',k);await done();
 assert.equal(count('impression'),0,k);
 console.log(k,'passed');
}
for(const scene of ['mixed','files','multiple']){
  await begin('reelPreroll',scene);
  await page.getByText('Skip ad',{exact:true}).click();
  await done();
  assert.equal(count('impression'),1);
  assert.equal(count('unused'),0);
  assert.equal(count('start'),1);
  assert.equal(count('banner.png'),0);
  console.log('Reels video selection',scene,'passed');
}
await begin('reelVertical','linear');
await page.getByText("Sponsored",{exact:true}).waitFor();
await page.waitForFunction(()=>document.querySelector("#slot video")?.currentTime>0);
assert.ok(requests.includes("https://s.magsrv.com/v1/vast.php?idzone=6147052"));
assert.equal(await page.getByRole("button",{name:/Skip/}).count(),0);
await page.waitForResponse(r=>r.url()===base+'complete');
await page.waitForFunction(()=>{const v=document.querySelector("#slot video");return v && !v.paused && v.currentTime>0 && v.currentTime<1.5;});
assert.equal(count('complete'),1);
assert.equal(count('impression'),1);
assert.equal(count('start'),1);
assert.ok(await page.evaluate(()=>!document.querySelector("#slot video")?.paused && !window.results.length));
await page.evaluate(()=>window.stopSlot());
console.log("vertical autoplay, free swiping and loop with a single impression passed");
await require('./homeVast.cjs')(page,requests,scene=>{scenario=scene;});
assert.deepEqual(failures,[]);
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});