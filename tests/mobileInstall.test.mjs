import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
import { installBootstrap, hasInstaller, promptInstall } from "../lib/installOffer.ts";

test("first render includes the install button without a browser event", () => {
  const bundle = buildSync({
    stdin: {
      contents: `
        import { renderToStaticMarkup } from 'react-dom/server';
        import PwaProvider from './app/components/pwa/PwaProvider';
        import InstallApp from './app/app/InstallApp';
        module.exports = renderToStaticMarkup(<PwaProvider><InstallApp /></PwaProvider>);
      `,
      resolveDir: process.cwd(), loader: "tsx",
    },
    platform: "node", bundle: true, packages: "external", jsx: "automatic", write: false,
  });
  const module = {};
  runInNewContext(bundle.outputFiles[0].text, {module, require: createRequire(import.meta.url)});
  assert.match(module.exports, /<button [^>]*data-testid="install-goongram"[^>]*>.*Install Goongram<\/button>/s);
  assert.doesNotMatch(module.exports, /aria-expanded|install-steps|Installation unavailable here/);
  const head = readFileSync("app/layout.tsx", "utf8").split("</head>")[0];
  assert.match(head, /__html: installBootstrap/);
  assert.match(head, /rel="manifest" href="\/manifest.webmanifest"/);
  assert.equal(JSON.parse(readFileSync("public/manifest.webmanifest","utf8")).start_url, "/");
});

function setup(t) {
  globalThis.window = new EventTarget();
  window.onbeforeinstallprompt = null;
  globalThis.document = {hidden: false};
  Object.defineProperty(navigator, "userActivation", {configurable:true, value:{isActive:true}});
  t.after(() => { delete globalThis.window; delete globalThis.document; delete navigator.userActivation; });
  runInNewContext(installBootstrap, {window, Event});
  return () => {
    let calls = 0;
    const event = new Event("beforeinstallprompt", {cancelable: true});
    event.userChoice = new Promise(resolve => {
      event.prompt = async () => { calls++; resolve({outcome: "dismissed"}); };
    });
    window.dispatchEvent(event);
    assert.ok(event.defaultPrevented);
    return () => calls;
  };
}

test("a pre-hydration offer is used exactly once on tap", async t => {
  const calls = setup(t)();
  assert.ok(hasInstaller());
  const install = promptInstall(new AbortController().signal);
  assert.equal(calls(), 1);
  assert.equal(await install, "dismissed");
  assert.equal(hasInstaller(), false);
});

test("a tap can activate an offer that arrives just afterwards", async t => {
  const offer = setup(t);
  const install = promptInstall(new AbortController().signal);
  const calls = offer();
  assert.equal(await install, "dismissed");
  assert.equal(calls(), 1);
});

test("leaving the page stops delayed prompting", async t => {
  const offer = setup(t);
  const install = promptInstall(new AbortController().signal);
  window.dispatchEvent(new Event("pagehide"));
  const calls = offer();
  assert.equal(await install, "unavailable");
  assert.equal(calls(), 0);
});
