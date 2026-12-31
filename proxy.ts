import { authCookieOptions } from "./lib/supabase/authCookieOptions";
import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE,onAdminHost,verifyAdminJwt } from "./lib/adminJwt";
import { isAdAccessExempt, isUnsupportedBrowser } from "./lib/browserAccess";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const privateHost = onAdminHost(request.headers.get("host"));
  const isConsole = /^\/(?:api\/)?admin(?:\/|$)/i.test(path);
  const deny = () => new NextResponse(null,{status:404,headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex"}});
  if (isConsole && !privateHost) return deny();
  if (path==="/manifest.webmanifest" && ["GET","HEAD"].includes(request.method)) return NextResponse.next();
  if (privateHost) {
    if (path==="/") return NextResponse.redirect(new URL("/admin/dashboard",request.url));
    // Only the X importer endpoints may share the authenticated console host.
    const importRequest = (request.method==="POST" &&
      ["/api/external-download/inspect","/api/external-download/link"].includes(path)) ||
      (request.method==="GET" && path==="/api/external-download/file");
    if (!isConsole && !importRequest) return deny();
    if (!["GET","HEAD"].includes(request.method) &&
        request.headers.get("origin")!=="https://"+process.env.ADMIN_HOST) return deny();
    if(!["/admin/login","/admin/setup"].includes(path)) {
      try { await verifyAdminJwt(request.cookies.get(ADMIN_COOKIE)?.value || ""); }
      catch {
        if (importRequest || (path==="/api/admin/publish" && request.method==="POST"))
          return NextResponse.json({error:"Session expired"},{status:401,headers:{"Cache-Control":"no-store"}});
        if (path.startsWith("/api/") || request.method!=="GET") return deny();
        return NextResponse.redirect(new URL("/admin/login",request.url));
      }
    }
    const response=NextResponse.next();
    response.headers.set("X-Robots-Tag","noindex, nofollow, noarchive");
    response.headers.set("Cache-Control","private, no-store");
    response.headers.set("Referrer-Policy","same-origin");
    response.headers.set("Content-Security-Policy","frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'");
    return response;
  }
  // Reject identified unsupported browsers before authentication or rendering.
  // Do not cache a browser-specific denial in a shared CDN cache.
  if (process.env.NEXT_PUBLIC_ADBLOCK_GATE_DISABLED !== "true" &&
      !isAdAccessExempt(request.nextUrl.pathname) &&
      isUnsupportedBrowser(request.headers.get("user-agent") || "", request.headers.get("sec-ch-ua") || "")) {
    return new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Unsupported browser</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#08080b;color:white;font:16px system-ui,sans-serif"><main style="max-width:400px;margin:24px;padding:32px;border:1px solid #333;border-radius:20px;background:#14151a;text-align:center"><h1>Unsupported browser</h1><p>This browser is not supported by Goongram.</p></main></body></html>`, {
      status: 403, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Vary": "User-Agent, Sec-CH-UA", "X-Robots-Tag": "noindex" },
    });
  }
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error("Missing Supabase URL or publishable key.");
  }

  const supabase = createServerClient(
    supabaseUrl,
    supabasePublishableKey,
    {
      cookieOptions: authCookieOptions(request.nextUrl.hostname),
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          supabaseResponse = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Send old human and crawler links straight to the public watch page before
  // React streams a response. Cloning preserves timestamps and referral parameters.
  const legacy=/^\/watch\/([1-9][0-9]*)\/?$/.exec(path);
  if(legacy && Number.isSafeInteger(Number(legacy[1])) && ["GET","HEAD"].includes(request.method)){
    const {data}=await supabase.from("public_seo_media").select("public_video_id")
      .eq("media_type","video").eq("id",Number(legacy[1])).maybeSingle();
    if(data?.public_video_id){
      const to=request.nextUrl.clone();
      to.pathname="/watch/"+data.public_video_id;
      const result=NextResponse.redirect(to,308);
      result.headers.set("Cache-Control","private, no-store");
      for(const cookie of supabaseResponse.cookies.getAll())result.cookies.set(cookie);
      return result;
    }
  }

  // Refresh expired Auth tokens before Server Components and Server Actions run.
  // getClaims() validates the JWT without an additional Auth user lookup.
  await supabase.auth.getClaims();

  return supabaseResponse;
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)",
  ],
};

