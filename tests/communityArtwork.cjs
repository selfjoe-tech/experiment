// Run with node tests/communityArtwork.cjs. No network requests or live writes.
const assert = require("node:assert/strict");
const sharp = require("sharp");
const esbuild = require("esbuild");
(async () => {
  const output = await esbuild.build({
    entryPoints: ["app/api/communities/settings/route.ts"],
    platform: "node",
    format: "cjs",
    external: ["sharp"],
    write: false,
    bundle: true,
    plugins: [
      {
        name: "storage-fixtures",
        setup(build) {
          build.onResolve({ filter: /^@\/lib\/(supabase\/server|server\/r2)$/ }, (args) => ({
            namespace: "mock",
            path: args.path,
          }));
          build.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents: `
 export const createClient=()=>test.db;
 export const putR2Object=(key,data,type)=>test.writes.push({key,data,type});
 export const deleteR2Object=key=>test.deletes.push(key);`,
          }));
        },
      },
    ],
  });
  const test = {
    writes: [],
    deletes: [],
    role: "member",
    saved: null,
    db: {
      auth: { getUser: async () => ({ data: { user: test.user } }) },
      from: () => ({
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle: () => ({ data: { role: test.role } }),
      }),
      rpc: (name, args) => {
        assert.equal(name, "save_community_settings");
        test.saved = args;
        return test.reject
          ? { status: 409, error: { code: "23505" } }
          : { data: { icon: "old-id", banner: "keep-id" } };
      },
    },
  };
  const loaded = { exports: {} };
  new Function("module", "require", "test", output.outputFiles[0].text)(loaded, require, test);
  const submit = (image, action = "settings") => {
    const body = new FormData();
    body.set("name", "Test Group");
    body.set("slug", "test_group");
    body.set("action", action);
    if (image) body.set("icon", image);
    return loaded.exports.POST(
      new Request("https://example.org/api/communities/settings", { method: "POST", body }),
    );
  };
  const image = new Blob(
    [
      await sharp({ create: { width: 384, height: 384, channels: 3, background: "#445555" } })
        .png()
        .toBuffer(),
    ],
    { type: "image/png" },
  );
  assert.equal((await submit(image)).status, 401);
  test.user = { id: "account" };
  assert.equal((await submit(image)).status, 403);
  test.role = "moderator";
  assert.equal((await submit(new Blob(["not an image"]))).status, 400);
  assert.equal(test.writes.length, 0);
  assert.equal((await submit(image)).status, 200);
  assert.equal(test.writes[0].type, "image/webp");
  assert.equal((await sharp(test.writes[0].data).metadata()).format, "webp");
  assert.equal(test.writes[0].key, "communities/test_group/icon/" + test.saved.artwork.icon + ".webp");
  assert.deepEqual(test.deletes, ["communities/test_group/icon/old-id.webp"]);
  assert.equal((await submit("remove")).status, 200);
  assert.equal(test.saved.artwork.icon, null);
  assert.equal(test.writes.length, 1);
  test.reject = true;
  assert.equal((await submit(image, "create")).status, 409);
  assert.equal(test.deletes.at(-1), test.writes[1].key);
  console.log("Passed community image authorization, processing, replacement, removal and rollback checks");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
