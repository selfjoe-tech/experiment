// Run with playwright-core, Chromium and the repository dependencies installed.
// Only the admin server actions and network are stubbed.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const esbuild = require("esbuild");
(async () => {
  const bundle = await esbuild.build({
    bundle: true,
    write: false,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx",
      resolveDir: process.cwd(),
      contents: `
     import {createRoot} from 'react-dom/client';
     import Accounts from './app/admin/accounts/Accounts';
     import Editor from './app/edit-profile/VerifiedLinksEditor';
     import {ProfileWebsite} from './app/components/ProfileWebsite';
     import Composer from './app/admin/publish/Composer';
     const root=createRoot(document.getElementById("root"));
     const profiles=["alpha","bravo"].map(username=>({id:username,username,links:{},enabled:true}));
     window.edit=()=>root.render(<Editor initialLinks={{website:"https://example.com",instagram:"@creator"}}/>);
     window.show=()=>root.render(<ProfileWebsite value={window.savedLinks.website}/>);
     window.publish=()=>root.render(<Composer owners={profiles} defaultOwner="bravo"/>);
     root.render(<Accounts profiles={profiles}/>);
   `,
    },
    plugins: [
      {
        name: "stub",
        setup(build) {
          build.onResolve({filter:/^@\/lib\/actions\/settingsLinks$/},()=>({path:"settingsLinks",namespace:"stub"}));
          build.onResolve({ filter: /^\.\/actions$/ }, () => ({ path: "actions", namespace: "stub" }));
          build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: `
       export async function updateProfileLinks(links){window.savedLinks=links;return {ok:true,links}}
       export async function publishTextStory(){return {ok:true}}
       export async function createAccount(name){return {id:name}}
       export async function saveAccount(id,form){window.saved=[id,form.get("bio"),form.get("instagram"),form.get("website"),form.get("avatar")?.type];return {ok:true}}
       export async function inbox(){return ["alpha","bravo"].map(owner_id=>({owner_id,id:owner_id,username:"reader",status:"pending",unread:true}))}
       export async function messages(owner){return [{seq:1,text:"Hello "+owner,photos:0,time:new Date()}]}
       export async function reply(...args){window.sent=args;return {ok:true}}
     `,
          }));
        },
      },
    ],
  });
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: "chrome" },
  );
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) =>
      route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' }),
    );
    await page.goto("https://console.example/");
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const click = (text) => page.getByText(text, { exact: true }).first().click();
    await click("@bravo");
    assert.equal(await page.locator("a").getAttribute("href"), "/admin/publish?owner=bravo");
    await page.locator("textarea").fill("My profile");
    await page.locator("summary").click();
    await page.getByLabel("Website").fill("example.com/admin");
    await page.locator("[name=instagram]").fill("@bravo");
    const file = {
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]),
        "base64",
      ),
    };
    await page.locator("[type=file]").setInputFiles(file);
    await click("Save profile");
    await page.getByText("Profile saved.").waitFor();
    assert.deepEqual(await page.evaluate(() => window.saved), ["bravo", "My profile", "@bravo", "example.com/admin", "image/jpeg"]);
    await click("inbox");
    await page.getByText(/to @alpha/).click();
    await page.getByText("Hello alpha").waitFor();
    await page.locator("input").fill("private draft");
    await page.getByText(/to @bravo/).click();
    await page.getByText("Hello bravo").waitFor();
    assert.equal(await page.locator("input").inputValue(), "");
    await page.locator("input").fill("thanks");
    await click("Accept & send");
    assert.deepEqual(await page.evaluate(() => window.sent), ["bravo", "bravo", "thanks"]);
    await page.evaluate(() => window.publish());
    await click("Stories");
    await page.locator("[type=file]").setInputFiles([file, { ...file, name: "second.png" }]);
    assert.equal(await page.locator("article").count(), 2);
    assert.equal(await page.locator("article select").first().inputValue(), "bravo");
    assert.equal(await page.getByText("Publish all").isEnabled(), true);
    assert.equal(await page.getByText("One carousel").isDisabled(), true);
    page.on("dialog", (dialog) => dialog.accept());
    await click("Clear");
    await click("One carousel");
    await page.locator("[type=file]").setInputFiles([file, { ...file, name: "second.png" }]);
    await page.getByText(/Carousel \(2\)/).waitFor();
    assert.equal(await page.getByText("Publish all").isDisabled(), true);
    await page.locator("article input[placeholder='Separate with commas']").fill("one,two,three");
    assert.equal(await page.getByText("Publish all").isEnabled(), true);
    await page.evaluate(() => window.edit());
    const website = page.getByLabel("Website");
    assert.equal(await website.inputValue(), "https://example.com");
    await website.fill("javascript:alert(1)");
    await click("Save links");
    await page.getByText(/Enter a valid website/).waitFor();
    assert.equal(await page.evaluate(() => window.savedLinks), undefined);
    await website.fill("");
    await click("Save links");
    await page.getByText("Links saved!").waitFor();
    assert.equal(await page.evaluate(() => window.savedLinks.website), "");
    await website.fill("example.com/shop?ref=profile");
    await click("Save links");
    await page.getByText("Links saved!").waitFor();
    assert.equal(await page.evaluate(() => window.savedLinks.instagram), "@creator");
    await page.evaluate(() => window.show());
    const link = page.getByRole("link", { name: "example.com" });
    assert.equal(await link.getAttribute("href"), "https://example.com/shop?ref=profile");
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.deepEqual(errors, []);
    console.log("Managed accounts, DM switching, stories, carousels and website links passed");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
