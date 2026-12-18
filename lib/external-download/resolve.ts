import "server-only";
import { createHash } from "node:crypto";
import { parseExternalVideoUrl, type ExternalPlatform, type ExternalVideoInfo, type VideoQuality } from "@/lib/external-download";

export type DownloadSource = { url: string; quality: VideoQuality; label: string; size?: number | null; bitrate?: number };
export type ResolvedExternalVideo = ExternalVideoInfo & { sources: DownloadSource[] };

export class ExtractorError extends Error {
  constructor(message: string, public status = 422, public code = "EXTRACTION_FAILED", public upstreamStatus?: number) { super(message); this.name = "ExtractorError"; }
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const txt = (v: unknown, max = 180): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
const number = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

function usableMediaUrl(input: unknown, context = ""): string | null {
  if (typeof input !== "string" || input.length > 4096) return null;
  let url: URL;
  try { url = new URL(input); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (/^[0-9.]+$/.test(host) || host.includes(":") || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (/\.(?:m3u8|mpd|m3u|jpe?g|png|webp|gif|avif|svg)(?:[?#]|$)/i.test(url.href)) return null;
  if (/thumbnail|poster|cover|avatar|image|photo|preview/i.test(context)) return null;
  const extension = /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(url.href);
  const stream = /(?:mime|content_type|format)=video(?:%2[fF]|\/|_)(?:mp4|webm)/i.test(url.search);
  const knownHost = host === "video.twimg.com" || /\.(?:redgifs\.com)$/.test(host) || /(?:cdn|video|media|files|stream)/i.test(host);
  return extension || stream || (knownHost && /\b(video|play|download|hd|sd|media|source|file)\b/i.test(context)) ? url.href : null;
}

function makeResult(
  platform: ExternalPlatform,
  details: { title?: unknown; uploader?: unknown; duration?: unknown; thumbnail?: unknown },
  input: DownloadSource[],
): ResolvedExternalVideo {
  const seen = new Set<string>();
  const sources = input.filter(item => {
    if (!isSafeProxySource(item.url, platform) || seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  }).sort((a, b) =>
    (b.quality === "best" ? 0 : b.quality) - (a.quality === "best" ? 0 : a.quality)
    || (b.bitrate || 0) - (a.bitrate || 0)
  ).slice(0, 24);
  if (!sources.length) throw new ExtractorError("No downloadable MP4 file was found in this post.", 422, "NO_VIDEO");
  const unique = sources.filter((item, i) => item.quality !== "best" && sources.findIndex(x => x.quality === item.quality) === i);
  const qualityOptions: ExternalVideoInfo["qualityOptions"] = [
    { quality: "best", label: "Highest quality" + (sources[0].quality !== "best" ? " · " + sources[0].label : ""), size: sources[0].size ?? null },
    ...unique.map(item => ({ quality: item.quality, label: item.label, size: item.size ?? null })),
  ];
  const thumb = txt(details.thumbnail, 4096);
  return {
    title: txt(details.title) || "Video from " + platform,
    uploader: txt(details.uploader, 100),
    duration: number(details.duration),
    thumbnail: thumb && /^https:\/\//.test(thumb) ? thumb : null,
    platform,
    qualities: qualityOptions.map(option => option.quality),
    qualityOptions,
    sources,
  };
}

function providerError(status: number, body: Record<string, unknown>): ExtractorError {
  // Do not retry a confirmed unavailable/restricted post (including tombstones).
  const tombstone = obj(body.status);
  const reason = [body.message, tombstone.type, tombstone.reason, tombstone.text].filter(x => typeof x === "string").join(" ");
  if (/private|protected|restricted|withheld|suspended|deleted|login|age.restrict|not.authorized|forbidden|blocked|removed/i.test(reason)) {
    return new ExtractorError("This post is private, deleted, or otherwise unavailable. Only accessible public videos can be downloaded.", 403, "POST_UNAVAILABLE", status);
  }
  if (tombstone.type === "tombstone") return new ExtractorError("The video provider could not retrieve this post. Confirm the original public post is still available.", 422, "UPSTREAM_UNAVAILABLE", status);
  // A bare HTTP denial can be a provider/API failure, not proof that the post is private.
  // Do not retry around access denials or use authenticated/private endpoints.
  if (status === 401 || status === 403) return new ExtractorError("The video provider refused this request. If the original post is publicly accessible, try again later or use its authorized download link.", 502, "PROVIDER_ACCESS_DENIED", status);
  if (status === 404) return new ExtractorError("The video provider could not find this post. Confirm that the original public post still opens, then try again.", 422, "UPSTREAM_NOT_FOUND", status);
  if (status === 429) return new ExtractorError("The video provider is busy. Please try again later.", 429, "PROVIDER_BUSY", status);
  return new ExtractorError("The video provider is temporarily unavailable. Try again shortly.", 502, "PROVIDER_ERROR", status);
}

async function getJson(url: string, moreHeaders: Record<string, string> = {}): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json", ...moreHeaders },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new ExtractorError("The video provider could not be reached. Please try again.", 502, "PROVIDER_NETWORK");
  }
  const body = obj(await response.json().catch(() => null));
  if (!response.ok) throw providerError(response.status, body);
  const code = number(body.code);
  if (code !== null && code >= 400) throw providerError(code, body);
  if (!Object.keys(body).length) throw new ExtractorError("The video provider returned an invalid response.", 502, "PROVIDER_RESPONSE", response.status);
  return body;
}

async function fetchPublicXPost(id: string): Promise<Record<string, unknown>> {
  try {
    const response = await getJson("https://api.fxtwitter.com/2/status/" + id);
    const tweet = obj(response.status);
    if (tweet.type === "tombstone") throw providerError(404, response);
    if (response.code !== 200 || tweet.type !== "status") {
      throw new ExtractorError("The video provider returned an invalid post response.", 502, "PROVIDER_RESPONSE");
    }
    return tweet;
  } catch (error) {
    // A single bounded compatibility fallback to the same provider's documented
    // legacy public endpoint. Never retry access denials, tombstones or rate limits.
    if (!(error instanceof ExtractorError) ||
        !["UPSTREAM_NOT_FOUND", "PROVIDER_NETWORK", "PROVIDER_ERROR", "PROVIDER_RESPONSE"].includes(error.code)) throw error;
    console.warn("[external-download] X v2 lookup failed; trying public compatibility endpoint", {
      code: error.code, upstreamStatus: error.upstreamStatus ?? null,
    });
    const response = await getJson("https://api.fxtwitter.com/status/" + id);
    const tweet = obj(response.tweet);
    if (response.code !== 200 || !Object.keys(tweet).length) {
      throw new ExtractorError("The video provider could not retrieve this public post. Check the link and try again.", 422, "UPSTREAM_NOT_FOUND");
    }
    return tweet;
  }
}

// Use the provider's documented public post endpoints and exact MP4 variants.
async function fetchOfficialPublicXPost(id: string): Promise<Record<string, unknown>> {
  const token = process.env.X_PUBLIC_API_BEARER_TOKEN;
  if (!token) throw new ExtractorError("Official public lookup is not configured.", 502, "PROVIDER_ERROR");
  const query = new URLSearchParams({
    expansions:"attachments.media_keys,author_id",
    "tweet.fields":"attachments,author_id,withheld",
    "media.fields":"media_key,type,url,width,height,duration_ms,preview_image_url,variants",
    "user.fields":"username,protected,withheld",
  });
  const payload = await getJson("https://api.x.com/2/tweets/" + id + "?" + query, {Authorization:"Bearer "+token});
  const post = obj(payload.data), includes = obj(payload.includes);
  const author = (Array.isArray(includes.users)?includes.users:[]).map(obj).find(u=>u.id===post.author_id);
  if (post.id!==id || !author || author.protected!==false || post.withheld || author.withheld) {
    throw new ExtractorError("This post could not be verified as public.", 403, "POST_UNAVAILABLE");
  }
  const keys = obj(post.attachments).media_keys;
  const media = (Array.isArray(includes.media) ? includes.media : []).map(obj);
  const all = (Array.isArray(keys) ? keys : []).map(key => media.find(m => m.media_key === key));
  return {text:post.text,author:{screen_name:author.username},media:{all}};
}

// Public X embed player data. Use the exact requested post, never quoted or related posts.
async function fetchEmbeddedXPost(id: string): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({
    id, lang: "en",
    token: (Math.PI * (Number(id) / 1e15)).toString(36).replace(/[0.]/g, ""),
  });
  const post = await getJson("https://cdn.syndication.twimg.com/tweet-result?" + query);
  const user = obj(post.user);
  if (user.protected || user.withheld || post.withheld || (Array.isArray(post.withheld_in_countries) && post.withheld_in_countries.length) ||
      post.__typename === "TweetTombstone" || post.__typename === "TweetUnavailable" || post.tombstone) {
    throw new ExtractorError("The original post is unavailable for public playback.", 403, "POST_UNAVAILABLE");
  }
  if (post.__typename !== "Tweet" || post.id_str !== id || !user.screen_name) {
    throw new ExtractorError("X did not return a public video for this link.", 422, "UPSTREAM_UNAVAILABLE");
  }
  const all = Array.isArray(post.mediaDetails) && post.mediaDetails.length
    ? post.mediaDetails : [{type:"video",video_info:post.video}];
  return {text:post.text,author:user,media:{all}};
}

async function fetchPublicMirror(id: string): Promise<Record<string, unknown>> {
  const post = await getJson("https://api.vxtwitter.com/i/status/" + id);
  if (post.protected || post.withheld || post.private) {
    throw new ExtractorError("This post is unavailable for public playback.", 403, "POST_UNAVAILABLE");
  }
  if (post.tweetID !== id) throw new ExtractorError("Post unavailable.",422,"NO_VIDEO");
  return {text:post.text,author:{screen_name:post.user_screen_name},media:{all:post.media_extended}};
}

async function viaFxTwitter(url: string): Promise<ResolvedExternalVideo[]> {
  const id = new URL(url).pathname.match(/\/status\/(\d{1,20})(?:\/|$)/i)?.[1];
  if (!id) throw new ExtractorError("Invalid X post.", 400, "INVALID_URL");
  const lookups = [fetchPublicXPost];
  if (process.env.X_PUBLIC_API_BEARER_TOKEN) lookups.push(fetchOfficialPublicXPost);
  lookups.push(fetchPublicMirror, fetchEmbeddedXPost);
  for (const lookup of lookups) {
    try {
      return resolveXMedia(await lookup(id));
    } catch (error) {
      if (!(error instanceof ExtractorError)) throw error;
      if (error.code === "PROVIDER_ACCESS_DENIED" && lookup === fetchPublicXPost &&
          process.env.X_PUBLIC_API_BEARER_TOKEN) continue;
      if (!["UPSTREAM_NOT_FOUND","UPSTREAM_UNAVAILABLE","PROVIDER_NETWORK","PROVIDER_ERROR","PROVIDER_RESPONSE","NO_VIDEO"].includes(error.code)) throw error;
      if (lookup === fetchEmbeddedXPost) {
        if (error.status !== 422) throw error;
        throw new ExtractorError("No public images or videos were available. Check whether the post opens without signing in.", 422, "NO_VIDEO");
      }
    }
  }
  throw new ExtractorError("No public media found.",422,"NO_VIDEO");
}

function xPhoto(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== "https://pbs.twimg.com" || url.username || url.password) return null;
    const match = url.pathname.match(/^\/media\/([a-zA-Z0-9_-]+)(?:\.(jpe?g|png|webp|gif))?$/i);
    const format = (match?.[2] || url.searchParams.get("format") || "").toLowerCase();
    if (!match || !/^(jpe?g|png|webp|gif)$/.test(format)) return null;
    const base = "https://pbs.twimg.com/media/" + match[1] + "?format=" + format;
    return {url:base+"&name=orig", preview:base+"&name=small",format};
  } catch { return null; }
}

function resolveXMedia(tweet: Record<string, unknown>): ResolvedExternalVideo[] {
  const media = obj(tweet.media);
  const list = (v: unknown) => Array.isArray(v) ? v.map(obj) : [];
  const ordered = list(media.all);
  const entries: Record<string, unknown>[] = ordered.length ? ordered : [...list(media.videos), ...list(media.photos).map(p=>({...p,type:"photo"}))];
  const results: ResolvedExternalVideo[] = [];
  const author = obj(tweet.author);
  const uploader = txt(author.screen_name || author.name,100);
  for (const item of entries.slice(0, 8)) {
    let result: ResolvedExternalVideo;
    if (item.type === "photo" || item.type === "image") {
      const photo = xPhoto(item.media_url_https ?? item.url);
      if (!photo) continue;
      result = {
        kind:"image", platform:"x", title:txt(tweet.text) || "Image from X", uploader,
        duration:null, thumbnail:photo.preview, qualities:["best"],
        qualityOptions:[{quality:"best",label:"Original image",size:null}],
        sources:[{url:photo.url,quality:"best",label:"Original image"}],
      };
    } else {
      try { result = resolveXVideo(tweet, item); }
      catch (error) {
        if (error instanceof ExtractorError && error.code === "NO_VIDEO") continue;
        throw error;
      }
    }
    const itemId = createHash("sha256").update(new URL(result.sources[0].url).pathname).digest("hex").slice(0,24);
    if (results.some(other => other.itemId === itemId)) continue;
    results.push({...result, itemId, position:results.length+1});
  }
  if (!results.length) throw new ExtractorError("No public media available.",422,"NO_VIDEO");
  return results;
}

function resolveXVideo(tweet: Record<string, unknown>, first: Record<string, unknown>): ResolvedExternalVideo {
  const sources: DownloadSource[] = [];
  const video = obj(first.video_info);
  const variants = video.variants ?? first.variants;
  const formats = Array.isArray(first.formats) ? first.formats :
    (Array.isArray(variants) ? variants : []).map(obj)
      .filter(v => (v.content_type ?? v.type) === "video/mp4")
      .map(v => ({url:v.url ?? v.src, bitrate:v.bitrate ?? v.bit_rate, container:"mp4"}));
  const add = (entry: Record<string, unknown>, isPrimary = false) => {
    const raw = typeof entry.url === "string" ? entry.url : "";
    if (entry.container && entry.container !== "mp4") return;
    if (xPhoto(raw) || !/\.mp4(?:[?#]|$)/i.test(raw) || !isSafeProxySource(raw, "x")) return;
    const mediaUrl = usableMediaUrl(raw, "video");
    if (!mediaUrl) return;
    // X CDN paths usually carry exact dimensions when metadata omits them.
    const dimensions = new URL(mediaUrl).pathname.match(/\/(\d{2,4})x(\d{2,4})\//);
    const valid = (v: unknown) => {
      const n = number(v);
      return n !== null && Number.isInteger(n) && n > 0 && n <= 8192 ? n : null;
    };
    const width = valid(entry.width) ?? valid(dimensions?.[1]);
    const height = valid(entry.height) ?? valid(dimensions?.[2]);
    const quality = width && height ? Math.min(width, height) : "best";
    const label = width && height ? width + " × " + height + " · " + quality + "p" : "Original MP4";
    const bitrate = number(entry.bitrate) ?? 0;
    const size = number(entry.size ?? (isPrimary ? entry.filesize : null));
    sources.push({ url: mediaUrl, quality, label, size: size && size > 0 ? size : null, bitrate });
  };
  // Variants belong to the same video, never mix qualities from other videos.
  for (const item of formats.slice(0, 32)) add(obj(item));
  if (!sources.length || !sources.some(item => item.url === first.url)) add(first, true);
  const ms = number(first.duration_ms ?? first.duration_millis ?? video.duration_millis ?? video.durationMs);
  const author = obj(tweet.author);
  return makeResult("x", {
    title: tweet.text, uploader: author.screen_name || author.name,
    duration: first.duration ?? (ms === null ? null : ms/1000), thumbnail: first.thumbnail_url ?? first.preview_image_url ?? first.media_url_https ?? video.poster,
  }, sources);
}

async function viaRedgifs(url: string): Promise<ResolvedExternalVideo> {
  const id = new URL(url).pathname.match(/^\/watch\/([a-zA-Z0-9_-]+)/)?.[1];
  if (!id) throw new ExtractorError("Invalid Redgifs URL.");
  const referer = { Referer: "https://www.redgifs.com/" };
  const tokenResult = await getJson("https://api.redgifs.com/v2/auth/temporary", referer);
  const token = txt(tokenResult.token, 4096);
  if (!token) throw new ExtractorError("Redgifs did not provide a temporary access token.");
  const response = await getJson("https://api.redgifs.com/v2/gifs/" + encodeURIComponent(id), { ...referer, Authorization: "Bearer " + token });
  const gif = obj(response.gif);
  const urls = obj(gif.urls);
  const sources: DownloadSource[] = [];
  const hd = usableMediaUrl(urls.hd, "video hd");
  const sd = usableMediaUrl(urls.sd, "video sd");
  if (hd) sources.push({ url: hd, quality: 720, label: "HD" });
  if (sd) sources.push({ url: sd, quality: 480, label: "SD" });
  return makeResult("redgifs", {
    title: gif.title || ("Redgifs " + id),
    uploader: gif.userName, duration: gif.duration,
    thumbnail: urls.poster || urls.thumbnail,
  }, sources);
}

export async function resolveExternalMedia(raw: unknown): Promise<ResolvedExternalVideo[]> {
  const parsed = parseExternalVideoUrl(raw);
  if (!parsed) throw new ExtractorError("Paste a valid public post link.", 400);
  try {
    if (parsed.platform === "redgifs") return [await viaRedgifs(parsed.url)];
    return await viaFxTwitter(parsed.url);
  } catch (error) {
    if (error instanceof ExtractorError) throw error;
    throw new ExtractorError("Media could not be extracted from this public post. Try another link.");
  }
}

export async function resolveExternalVideo(raw: unknown, itemId?: string): Promise<ResolvedExternalVideo> {
  const items = await resolveExternalMedia(raw);
  const item = itemId ? items.find(entry => entry.itemId === itemId) : items[0];
  if (!item) throw new ExtractorError("This item changed. Check the post again.",422);
  return item;
}

export function selectSource(resolved: ResolvedExternalVideo, quality: VideoQuality): DownloadSource {
  if (quality === "best") return resolved.sources[0];
  const exact = resolved.sources.find(x => x.quality === quality);
  if (!exact) throw new ExtractorError("That resolution is no longer available. Check the video again.", 422);
  return exact;
}

export function isSafeProxySource(input: string, platform: ExternalPlatform) {
  if (platform === "x" && xPhoto(input)) return true;
  const url = usableMediaUrl(input, "video");
  if (!url) return false;
  const host = new URL(url).hostname.toLowerCase();
  const suffix = (domain: string) => host === domain || host.endsWith("." + domain);
  return platform === "x" ? suffix("twimg.com") : suffix("redgifs.com");
}

export function downloadFilename(platform: ExternalPlatform, input: string) {
  const parsed = parseExternalVideoUrl(input);
  if (!parsed) return "goongram-video.mp4";
  const path = new URL(parsed.url).pathname;
  const id = (platform === "x" ? path.match(/\/status\/(\d+)/)?.[1] :
    path.split("/").filter(Boolean).pop()) || "video";
  return "goongram-" + platform + "-" + id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0,64) + ".mp4";
}

export function mediaFilename(input: string, item: ResolvedExternalVideo, source: DownloadSource) {
  const base = downloadFilename(item.platform,input).replace(/\.mp4$/, "");
  const suffix = item.position ? "-" + item.position : "";
  const photo = xPhoto(source.url);
  if (photo) return base + suffix + "." + photo.format;
  return base + suffix + (source.quality === "best" ? "" : "-" + source.quality + "p") + ".mp4";
}

export const EXTRACTOR_USER_AGENT = UA;
