import type { ExternalVideoInfo, VideoQuality } from "./external-download";

export const BATCH_LIMIT = 20;
const MAX_BYTES = 100 * 1024 * 1024;

export function parsePostLinks(input: string) {
  const posts = new Map<string, string>();
  let duplicates = 0;
  const invalid: number[] = [];
  const tokens = input.trim().split(/[\s,]+/).filter(Boolean);
  tokens.forEach((token, index) => {
    // Keep IDs as strings. Strip tracking parameters before any request.
    const match = token.match(/^https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15}|i\/web)\/status\/([1-9]\d{0,19})(?:\/(?:video|photo)\/\d+)?\/?(?:[?#].*)?$/i);
    if (!match || token.length > 2048) {
      invalid.push(index + 1);
      return;
    }
    const [, handle, id] = match;
    if (posts.has(id)) duplicates++;
    else posts.set(id, "https://x.com/" + (handle.includes("/") ? "i" : handle) + "/status/" + id);
  });
  return { urls: [...posts.values()], invalid, duplicates };
}

export type Clip = ExternalVideoInfo & { itemId: string; url: string };

async function request<T>(endpoint: "inspect" | "link", body: object, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/external-download/" + endpoint, {
    method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(65000)]), cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Error(data?.error || "Could not retrieve this X post. Try again.");
  return data;
}

export async function inspectPost(url: string, signal: AbortSignal): Promise<Clip[]> {
  const data = await request<{items: ExternalVideoInfo[]}>("inspect", {url}, signal);
  const videos: Clip[] = [];
  for (const info of data.items ?? []) {
    // The existing resolver leaves kind undefined on some MP4 results.
    if (info.platform !== "x" || info.kind === "image" || !info.itemId) continue;
    const thumbnail = info.thumbnail && /^https:\/\/pbs\.twimg\.com\//i.test(info.thumbnail) ? info.thumbnail : null;
    videos.push({...info, itemId: info.itemId, url, thumbnail});
  }
  if (!videos.length) throw Error("No video found. Choose a public X post with a video.");
  return videos;
}

class TooLarge extends Error {
  constructor() { super("This video exceeds 100 MB at every available resolution."); }
}

export async function readMp4(response: Response): Promise<File> {
  if (!response.ok || !response.body) throw Error("Could not retrieve the video from X.");
  const size = Number(response.headers.get("content-length"));
  const reader = response.body.getReader();
  const parts: ArrayBuffer[] = [];
  let received = 0;
  try {
    if (size > MAX_BYTES) throw new TooLarge();
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_BYTES) throw new TooLarge();
      parts.push(value.slice().buffer);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const file = new File(parts, "x-video.mp4", {type:"video/mp4"});
  if (size > 0 && !response.headers.get("content-encoding") && received !== size) {
    throw Error("The video transfer was interrupted. Try again.");
  }
  if (await file.slice(4, 8).text() !== "ftyp") throw Error("X did not return an MP4 video.");
  return file;
}

async function transfer(clip: Clip, quality: VideoQuality, signal: AbortSignal) {
  const {downloadUrl, fallbackUrl} = await request<{downloadUrl:string; fallbackUrl?:string}>(
    "link", {url:clip.url, ticket:clip.ticket, itemId:clip.itemId, quality}, signal,
  );
  if (!/^https:\/\/(?:[a-z0-9-]+\.)*twimg\.com\//i.test(downloadUrl)) {
    throw Error("The post did not return an X media link.");
  }
  const options = {
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
  } as const;
  try {
    return await readMp4(await fetch(downloadUrl, options));
  } catch (error) {
    // Use only the existing signed same-origin relay when direct access fails.
    if (error instanceof TooLarge || options.signal.aborted ||
        !fallbackUrl?.startsWith("/api/external-download/file?")) throw error;
    const response = await fetch(fallbackUrl, options);
    if (response.status === 413) throw new TooLarge();
    return readMp4(response);
  }
}

export async function fetchClip(clip: Clip, signal: AbortSignal) {
  // The resolver orders numeric resolutions from highest to lowest.
  const known = clip.qualityOptions.filter(o => typeof o.quality === "number");
  const choices = known.length ? known : [{quality:"best" as const, size:clip.qualityOptions[0]?.size}];
  for (const option of choices) {
    if (option.size && option.size > MAX_BYTES) continue;
    try {
      return await transfer(clip, option.quality, signal);
    } catch (error) {
      if (!(error instanceof TooLarge)) throw error;
    }
  }
  throw new TooLarge();
}

export function videoTags(shared: string, individual = "") {
  const values = (shared + "," + individual).split(/[,\s]+/)
    .map(value => value.replace(/^#+/, "").toLowerCase())
    .filter(Boolean);
  return [...new Set(values)];
}

export function validTags(labels: string[]) {
  return labels.length >= 3 && labels.length <= 10;
}
