import type { FFmpeg } from "@ffmpeg/ffmpeg-upload";

type Window = [number, number];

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

export type Segment = { start: number; end: number; encode: boolean };
type Stream = {
  codec_name?: string; pix_fmt?: string; profile?: string; width?: number; height?: number;
  has_b_frames?: number; time_base?: string; avg_frame_rate?: string; start_pts?: number;
  duration_ts?: number; sample_aspect_ratio?: string; field_order?: string;
  color_space?: string; color_transfer?: string; color_primaries?: string; color_range?: string;
  side_data_list?: unknown[];
};
type Packet = { pts?: number; dts?: number; duration?: number; flags?: string };
type Probe = { streams?: Stream[]; packets?: Packet[] };

/** Expand encoding work to complete GOPs, not watermark visibility. */
export function planSmartSegments(duration: number, keyframes: number[], windows: Window[]): Segment[] {
  const cuts = [...new Set([0, ...keyframes.filter(t => t > 0 && t < duration), duration])].sort((a,b) => a-b);
  const runs: Segment[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i], end = cuts[i+1];
    const encode = windows.some(([a,b]) => a < end && b > start);
    const previous = runs[runs.length - 1];
    if (previous && previous.encode === encode) previous.end = end;
    else runs.push({ start, end, encode });
  }
  return runs;
}

const text = new TextEncoder();
async function probe(ff: FFmpeg, input: string): Promise<Probe> {
  const output = "smart-probe.json";
  const status = await ff.ffprobe([
    "-v", "error", "-select_streams", "v:0", "-show_streams", "-show_packets",
    "-show_entries", "stream=codec_name,pix_fmt,profile,width,height,has_b_frames,time_base,avg_frame_rate,start_pts,duration_ts,sample_aspect_ratio,field_order,color_space,color_transfer,color_primaries,color_range:stream_side_data:packet=pts,dts,duration,flags",
    "-of", "json", "-o", output, input,
  ]);
  if (status !== 0) throw new Error("Video packet probe failed");
  const raw = await ff.readFile(output, "utf8");
  await ff.deleteFile(output);
  if (typeof raw !== "string") throw new Error("Invalid packet probe");
  return JSON.parse(raw) as Probe;
}
function fraction(value: string | undefined) {
  const [n,d] = (value ?? "").split("/").map(Number);
  return n / d;
}
function packetGrid(packets: Packet[], step: number, expected: number): boolean {
  return packets.length === expected && packets.every((p,i) =>
    p.pts === i * step && p.dts === p.pts && p.duration === step);
}
function sec(n: number) { return n.toFixed(9); }

/** Conservative fast path: only use streams with a provably uniform packet grid
 * and no reordered frames. avc3 carries parameter sets across encoder changes.
 * Other files, or any failed verification, go through the full encoder. */
export async function trySmartWatermark(
  ff: FFmpeg, input: string, duration: number, width: number, height: number,
  windows: Window[], audioCodec: string, limit: number,
  status?: (label: string) => void, progress?: (fraction: number) => void,
): Promise<Uint8Array | null> {
  if (duration <= 20 || width % 2 || height % 2) return null;
  const temp = new Set<string>(["smart-probe.json", "smart-list.txt", "smart-output.mp4"]);
  try {
    status?.("Checking video for fast watermarking…");
    const { streams, packets = [] } = await probe(ff, input);
    const s = streams?.[0];
    if (!s || s.codec_name !== "h264" || s.pix_fmt !== "yuv420p" ||
        s.has_b_frames !== 0 || s.width !== width || s.height !== height ||
        s.start_pts !== 0 || s.sample_aspect_ratio !== "1:1" ||
        s.field_order !== "progressive" || s.side_data_list?.length ||
        !/^1\/[0-9]+$/.test(s.time_base ?? "") ||
        packets.length < 2 || packets.length > 200000 ||
        !["Constrained Baseline", "Baseline", "Main", "High"].includes(s.profile ?? "")) return null;
    // Avoid mixing HDR or explicit nonstandard color metadata with a new encode.
    if (s.color_transfer && !["bt709","smpte170m","unknown"].includes(s.color_transfer)) return null;
    if (s.color_range && s.color_range !== "tv" && s.color_range !== "unknown") return null;
    const tb = fraction(s.time_base), fps = fraction(s.avg_frame_rate);
    const step = packets[0].duration ?? 0;
    if (!Number.isFinite(fps) || fps <= 0 || !Number.isSafeInteger(step) || step <= 0 ||
        !packetGrid(packets, step, packets.length) ||
        s.duration_ts !== packets.length * step ||
        Math.abs(step * tb * fps - 1) > 0.00001 ||
        Math.abs(s.duration_ts * tb - duration) > step * tb) return null;
    // avc3 is required for in-band SPS/PPS changes. Do not create output that
    // this browser explicitly reports as unsupported.
    if (!document.createElement("video").canPlayType('video/mp4; codecs="avc3.640028"')) return null;
    const total = s.duration_ts * tb;
    const keyframes = packets.filter(p => p.flags?.includes("K")).map(p => p.pts! * tb);
    if (keyframes[0] !== 0) return null;
    const segments = planSmartSegments(total, keyframes, windows);
    const encoded = segments.filter(p => p.encode).reduce((sum,p) => sum + p.end - p.start, 0);
    if (encoded >= total * 0.75 || segments.length > 7) return null;
    const timescale = s.time_base!.split("/")[1];
    const profile = s.profile === "Main" ? "main" : s.profile === "High" ? "high" : "baseline";
    const color: string[] = [];
    for (const [option,value] of [["-colorspace",s.color_space],["-color_trc",s.color_transfer],["-color_primaries",s.color_primaries],["-color_range",s.color_range]]) {
      if (value && value !== "unknown") color.push(option!, value);
    }
    const manifest = ["ffconcat version 1.0"];
    let completed = 0;
    for (const [i,part] of segments.entries()) {
      const name = "smart-part-" + i + ".mp4";
      temp.add(name);
      const frames = Math.round((part.end-part.start) * fps);
      if (frames <= 0) return null;
      const args = ["-ss", sec(part.start), "-i", input];
      if (part.encode) {
        const enable = windows.filter(([a,b]) => a < part.end && b > part.start)
          .map(([a,b]) => "between(t," + sec(Math.max(0,a-part.start)) + "," + sec(Math.min(part.end,b)-part.start) + ")").join("+");
        args.push("-i", "watermark.png", "-filter_complex",
          "[0:v:0][1:v]overlay=(W-w)/2:(H-h)/2:enable='" + enable + "'[v]",
          "-map", "[v]", "-an", "-frames:v", String(frames), "-c:v", "libx264",
          "-preset", "ultrafast", "-crf", "24", "-bf", "0", "-profile:v", profile,
          "-pix_fmt", "yuv420p", "-fps_mode", "passthrough", ...color);
        status?.("Watermarking section " + (i+1) + " of " + segments.length + "…");
      } else {
        args.push("-t", sec(part.end-part.start), "-map", "0:v:0", "-an", "-c:v", "copy");
        status?.("Copying original video section " + (i+1) + " of " + segments.length + "…");
      }
      const result = await ff.exec([...args, "-video_track_timescale", timescale, name]);
      if (result !== 0) return null;
      const partProbe = await probe(ff, name);
      if (!packetGrid(partProbe.packets ?? [], step, frames) || !partProbe.packets?.[0]?.flags?.includes("K")) return null;
      manifest.push("file " + name, "duration " + sec(part.end-part.start));
      completed += part.encode ? part.end-part.start : 0;
      progress?.(Math.min(0.8, completed/encoded * 0.8));
    }
    status?.("Joining video and checking playback…");
    await ff.writeFile("smart-list.txt", text.encode(manifest.join("\n") + "\n"));
    const joined = await ff.exec(["-f", "concat", "-safe", "1", "-i", "smart-list.txt", "-i", input,
      "-map", "0:v:0", "-map", "1:a:0?", "-c:v", "copy", "-tag:v", "avc3",
      "-video_track_timescale", timescale,
      ...(audioCodec === "aac" ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "96k"]),
      "-movflags", "+faststart", "smart-output.mp4"]);
    if (joined !== 0) return null;
    const final = await probe(ff, "smart-output.mp4");
    if (!packetGrid(final.packets ?? [], step, packets.length)) return null;
    // Validate decoding across all splice points without re-encoding.
    const valid = await ff.exec(["-v", "error", "-xerror", "-i", "smart-output.mp4", "-map", "0:v:0", "-f", "null", "-"]);
    if (valid !== 0) return null;
    const bytes = await ff.readFile("smart-output.mp4");
    if (typeof bytes === "string" || bytes.byteLength === 0 || bytes.byteLength > limit) return null;
    progress?.(1);
    return bytes;
  } catch {
    return null;
  } finally {
    for (const name of temp) { try { await ff.deleteFile(name); } catch { /* optional temp file */ } }
  }
}
