"use client";

import type { FFmpeg } from "@ffmpeg/ffmpeg-upload";
import { trySmartWatermark } from "./smartWatermark";

const ASSETS = "/upload-ffmpeg";
const LIMIT = 100 * 1024 * 1024;
type Wrapper = { FFmpeg: new () => FFmpeg };
let wrapperPromise: Promise<Wrapper> | undefined;

function loadWrapper(): Promise<Wrapper> {
  const browser = window as Window & { FFmpegWASM?: Wrapper };
  if (browser.FFmpegWASM) return Promise.resolve(browser.FFmpegWASM);
  if (!wrapperPromise) {
    wrapperPromise = new Promise<Wrapper>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = ASSETS + "/ffmpeg.js";
      script.async = true;
      script.onload = () => browser.FFmpegWASM
        ? resolve(browser.FFmpegWASM)
        : reject(new Error("Video encoder did not initialize."));
      script.onerror = () => {
        script.remove();
        reject(new Error("Could not download the video encoder. Please retry."));
      };
      document.head.appendChild(script);
    }).catch(error => { wrapperPromise = undefined; throw error; });
  }
  return wrapperPromise;
}

export function watermarkIntervals(duration: number): [number, number][] {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Invalid video duration.");
  const ranges: [number, number][] = [
    [0, Math.min(5, duration)],
    [Math.max(0, duration / 2 - 2.5), Math.min(duration, duration / 2 + 2.5)],
    [Math.max(0, duration - 5), duration],
  ];
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

async function png(text: string, width: number, height: number): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize the watermark.");
  const maxWidth = Math.max(16, Math.floor(width * 0.76));
  let fontSize = Math.max(8, Math.round(Math.min(width, height) * 0.045));
  ctx.font = "600 " + fontSize + "px Arial, sans-serif";
  const measured = ctx.measureText(text).width;
  if (measured + fontSize > maxWidth) {
    fontSize = Math.max(4, Math.floor(fontSize * maxWidth / (measured + fontSize)));
  }
  ctx.font = "600 " + fontSize + "px Arial, sans-serif";
  canvas.width = Math.min(maxWidth, Math.ceil(ctx.measureText(text).width + fontSize));
  canvas.height = Math.ceil(fontSize * 1.8);
  ctx.font = "600 " + fontSize + "px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1, fontSize * 0.08);
  ctx.strokeStyle = "rgba(0,0,0,0.50)";
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2, canvas.width - 2);
  ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 2);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error("Could not render watermark.")), "image/png");
  });
  return new Uint8Array(await blob.arrayBuffer());
}

type Metadata = { duration: number; width: number; height: number };
async function metadata(file: File): Promise<Metadata> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  try {
    return await new Promise<Metadata>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Could not read video metadata.")), 15000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        const result = { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
        if (!Number.isFinite(result.duration) || result.duration <= 0 || !result.width || !result.height) reject(new Error("Invalid video metadata."));
        else resolve(result);
      };
      video.onerror = () => { clearTimeout(timer); reject(new Error("Could not read video metadata.")); };
      video.src = url;
    });
  } finally {
    video.onloadedmetadata = null; video.onerror = null;
    video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url);
  }
}

export async function watermarkUploadVideo(
  file: File, username: string,
  opts: { onProgress?: (ratio: number) => void; onStage?: (stage: string) => void } = {}
): Promise<{ file: File; duration: number }> {
  if (file.size > LIMIT) throw new Error("Videos must be 100 MB or smaller.");
  const info = await metadata(file);
  const { FFmpeg } = await loadWrapper();
  const ff = new FFmpeg();
  const report = opts.onProgress;
  let phase = 0;
  let last = 0;
  let smartActive = false;
  let fallbackStart = 0;
  const reportMonotonic = (ratio: number) => {
    if (Number.isFinite(ratio) && ratio > last) { last = ratio; report?.(ratio); }
  };
  ff.on("progress", ({ time }) => {
    if (smartActive) return;
    const fraction = Math.max(0, Math.min(0.99, time / 1000000 / info.duration));
    // Progress is based on encoded media time, not a timer.
    const ratio = phase ? 0.72 + fraction * 0.27 : fallbackStart + fraction * (0.72 - fallbackStart);
    reportMonotonic(ratio);
  });
  try {
    opts.onStage?.("Loading video encoder…");
    await ff.load({
      coreURL: location.origin + ASSETS + "/ffmpeg-core.js",
      wasmURL: location.origin + ASSETS + "/ffmpeg-core.wasm",
    });
    const input = "input";
    await ff.writeFile(input, new Uint8Array(await file.arrayBuffer()));
    await ff.writeFile("watermark.png", await png("goongram.com/" + username, info.width, info.height));
    let audio = "";
    try {
      const status = await ff.ffprobe(["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_name", "-of", "default=noprint_wrappers=1:nokey=1", "-o", "audio.txt", input]);
      if (status === 0) {
        const probe = await ff.readFile("audio.txt", "utf8");
        audio = typeof probe === "string" ? probe.trim() : "";
      }
    } catch { /* Unknown audio codec: encode compatible AAC instead. */ }
    const windows = watermarkIntervals(info.duration);
    smartActive = true;
    const smart = await trySmartWatermark(ff, input, info.duration, info.width, info.height, windows, audio, LIMIT, opts.onStage,
      ratio => reportMonotonic(ratio * 0.65));
    smartActive = false;
    if (smart) {
      const result = new File([new Uint8Array(smart)], file.name.replace(/\.[^.]+$/, "") + "-wm.mp4", { type: "video/mp4" });
      try {
        const verified = await metadata(result);
        if (Math.abs(verified.duration - info.duration) < 0.1 && verified.width === info.width && verified.height === info.height) {
          reportMonotonic(1);
          return { file: result, duration: verified.duration };
        }
      } catch { /* Browser rejected spliced MP4: use ordinary H.264 encode. */ }
    }
    fallbackStart = Math.min(last, 0.65);
    const enable = windows.map(([a,b]) => "between(t," + a.toFixed(6) + "," + b.toFixed(6) + ")").join("+");
    const filter = "[0:v:0]pad=ceil(iw/2)*2:ceil(ih/2)*2[base];[base][1:v]overlay=(W-w)/2:(H-h)/2:enable='" + enable + "'[v]";
    const common = ["-i", input, "-i", "watermark.png", "-filter_complex", filter, "-map", "[v]", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
    const encode = async (extra: string[], copyAudio: boolean) => {
      const result = await ff.exec([...common, ...extra, ...(copyAudio ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "96k"]), "output.mp4"]);
      if (result !== 0) throw new Error("Video encoding failed (code " + result + "). Try a different video or device.");
      const bytes = await ff.readFile("output.mp4");
      if (typeof bytes === "string" || bytes.byteLength === 0) throw new Error("Encoder returned no video.");
      return bytes;
    };
    opts.onStage?.("Adding watermark (compatible encoding)…");
    let bytes = await encode(["-crf", "24"], audio === "aac");
    if (bytes.byteLength > LIMIT) {
      // Reserve room for AAC and MP4 overhead. One bounded-size retry.
      phase = 1;
      opts.onStage?.("Compressing to fit 100 MB…");
      reportMonotonic(0.72);
      bytes = new Uint8Array(0);
      await ff.deleteFile("output.mp4");
      const bitsPerSecond = Math.floor(LIMIT * 8 * 0.92 / info.duration) - 96000;
      const kbps = Math.max(16, Math.floor(bitsPerSecond / 1000));
      bytes = await encode(["-preset", "veryfast", "-b:v", kbps + "k", "-maxrate", kbps + "k", "-bufsize", (kbps * 2) + "k"], false);
    }
    if (bytes.byteLength > LIMIT) throw new Error("The processed video still exceeds 100 MB. Please compress your original video and retry.");
    const output = new File([new Uint8Array(bytes)], file.name.replace(/\.[^.]+$/, "") + "-wm.mp4", { type: "video/mp4" });
    reportMonotonic(1);
    return { file: output, duration: info.duration };
  } finally {
    ff.terminate();
  }
}
