import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { captureInstallOffer, canInstall, requestInstallation } from "../lib/pwaInstall.ts";

function setup(t) {
  const win = new EventTarget();
  Object.defineProperty(globalThis, "window", { configurable: true, value: win });
  t.after(() => { delete globalThis.window; delete navigator.install; });
  runInNewContext(captureInstallOffer, { window: win, location: { pathname: "/app" }, Event });
  return win;
}

function offer(win, prompt, userChoice) {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  win.dispatchEvent(Object.assign(event, { prompt, userChoice }));
  assert.ok(event.defaultPrevented);
}

test("early offer is available before React mounts and only opens once", async t => {
  const win = setup(t);
  let calls = 0;
  let resolve;
  const choice = new Promise(done => { resolve = done; });
  offer(win, () => { calls++; }, choice);
  assert.equal(canInstall(), true);
  const first = requestInstallation();
  assert.equal(calls, 1);
  assert.equal(await requestInstallation(), "unavailable");
  resolve({ outcome: "dismissed" });
  assert.equal(await first, "dismissed");
  assert.equal(canInstall(), false);
  offer(win, () => { calls++; }, Promise.resolve({ outcome: "accepted" }));
  assert.equal(await requestInstallation(), "accepted");
  assert.equal(calls, 2);
});

test("the Web Install API runs in the click and cancellation never opens a second prompt", async t => {
  const win = setup(t);
  let calls = 0;
  navigator.install = () => { calls++; return Promise.reject(new DOMException("Cancelled", "AbortError")); };
  let fallback = 0;
  offer(win, () => { fallback++; }, new Promise(() => {}));
  const result = requestInstallation();
  assert.equal(calls, 1);
  assert.equal(await result, "dismissed");
  assert.equal(fallback, 0);
  navigator.install = async () => {};
  assert.equal(await requestInstallation(), "accepted");
});

test("expired and installed offers cannot be reused", async t => {
  const win = setup(t);
  assert.equal(await requestInstallation(), "unavailable");
  offer(win, () => {}, Promise.resolve({ outcome: "dismissed" }));
  await Promise.resolve();
  assert.equal(canInstall(), false);
  offer(win, () => {}, new Promise(() => {}));
  win.dispatchEvent(new Event("appinstalled"));
  assert.equal(canInstall(), false);
});

test("the app page never turns the download action into an expander", () => {
  assert.match(readFileSync("app/layout.tsx", "utf8"), /__html: captureInstallOffer/);
  const page = readFileSync("app/app/InstallApp.tsx", "utf8");
  assert.doesNotMatch(page, /aria-expanded|install-steps|showSteps|<details/);
  assert.match(page, /onClick=\{requestInstall\}/);
});
