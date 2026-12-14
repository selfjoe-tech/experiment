import { ImageResponse } from "next/og";
import { createElement } from "react";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const sizes = { "180.png": 180, "192.png": 192, "512.png": 512 } as const;
export const runtime = "nodejs";
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(sizes).map(size => ({ size }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: name } = await params;
  if (!Object.prototype.hasOwnProperty.call(sizes, name)) {
    return new Response("Not found", { status: 404 });
  }
  const size = sizes[name as keyof typeof sizes];
  const logo = await readFile(join(process.cwd(), "public", "favicon.png"));
  const src = "data:image/png;base64," + logo.toString("base64");
  const inner = Math.round(size * 0.88);
  return new ImageResponse(
    createElement("div", { style: {
      display: "flex", width: "100%", height: "100%", alignItems: "center",
      justifyContent: "center", backgroundColor: "#0b0d10",
    } }, createElement("img", { src, width: inner, height: inner, alt: "" })),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
