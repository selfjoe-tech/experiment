import { cpSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const target = resolve(root, "public/upload-ffmpeg");
const wrapper = resolve(root, "node_modules/@ffmpeg/ffmpeg-upload/dist/umd");
const core = resolve(root, "node_modules/@ffmpeg/core/dist/umd");
mkdirSync(target, { recursive: true });
cpSync(wrapper, target, { recursive: true });
for (const file of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) {
  if (!existsSync(resolve(core, file))) throw new Error("Missing FFmpeg core: " + file);
  cpSync(resolve(core, file), resolve(target, file));
}
