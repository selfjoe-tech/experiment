import { authCookieOptions } from "./lib/supabase/authCookieOptions";
import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminJwt } from "./lib/adminJwt";
import { isAdAccessExempt, isUnsupportedBrowser } from "./lib/browserAccess";

function copyResponseCookies(
  source: NextResponse,
  destination: NextResponse
) {
  for (const cookie of source.cookies.getAll()) {
    destination.cookies.set(cookie);
  }
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/manifest.webmanifest") return NextResponse.next();
  // Reject identified unsupported browsers before authentication or rendering.
  // Do not cache a browser-specific denial in a shared CDN cache.
  if (process.env.NEXT_PUBLIC_ADBLOCK_GATE_DISABLED !== "true" &&
      !isAdAccessExempt(request.nextUrl.pathname) &&
      isUnsupportedBrowser(request.headers.get("user-agent") || "", request.headers.get("sec-ch-ua") || "")) {
    return new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Unsupported browser</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#08080b;color:white;font:16px system-ui,sans-serif"><main style="max-width:400px;margin:24px;padding:32px;border:1px solid #333;border-radius:20px;background:#14151a;text-align:center"><h1>Unsupported browser</h1><p>This browser is not supported by Goongram. Please open goongram.com in a different browser with advertising enabled.</p><p style="color:#aaa;font-size:14px">Account and legal pages remain available.</p></main></body></html>`, {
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

  // Refresh expired Auth tokens before Server Components and Server Actions run.
  // getClaims() validates the JWT without an additional Auth user lookup.
  await supabase.auth.getClaims();

  const { pathname } = request.nextUrl;

  if (
    pathname === "/sitemap.xml" ||
    pathname.startsWith("/sitemap/") ||
    pathname === "/robots.txt"
  ) {
    return supabaseResponse;
  }

  // Keep the separate admin JWT system intact during this migration.
  if (!pathname.startsWith("/admin") || pathname === "/admin/login") {
    return supabaseResponse;
  }

  const token = request.cookies.get("admin_token")?.value;

  if (!token) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("error", "Please log in");

    const redirect = NextResponse.redirect(loginUrl);
    copyResponseCookies(supabaseResponse, redirect);
    return redirect;
  }

  try {
    await verifyAdminJwt(token);
    return supabaseResponse;
  } catch (error) {
    console.error("proxy: admin token invalid or expired", error);

    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("expired", "1");

    const redirect = NextResponse.redirect(loginUrl);
    copyResponseCookies(supabaseResponse, redirect);
    return redirect;
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)",
  ],
};
