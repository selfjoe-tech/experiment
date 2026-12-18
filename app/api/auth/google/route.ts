import { compare } from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
const secure = process.env.NODE_ENV === "production";
const cookieName = secure ? "__Host-gg-google" : "gg-google";
const options = { httpOnly:true, secure, sameSite:"strict" as const, path:"/" };
const hash = (s: string) => createHash("sha256").update(s).digest("base64url");
const reply = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: {"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"},
});
const fail = (error: string, status = 400) => reply({error},status);

function enabled(req: NextRequest) {
  const origin = req.nextUrl.origin;
  return clientId && /^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)
    && (origin === "https://www.goongram.com" || origin === "https://goongram.com"
      || (!secure && origin === "http://localhost:3000"));
}

export async function GET(req: NextRequest) {
  if (!enabled(req)) return reply({enabled:false});
  if (req.headers.get("sec-fetch-site") === "cross-site") return fail("Invalid origin.",403);
  const challenge = randomBytes(32).toString("base64url");
  const res = reply({clientId, nonce:hash(challenge)});
  res.cookies.set(cookieName,challenge,{...options,maxAge:600});
  return res;
}

export async function POST(req: NextRequest) {
  if (!enabled(req) || req.headers.get("origin") !== req.nextUrl.origin ||
      !req.headers.get("content-type")?.startsWith("application/json")) {
    return fail("Invalid sign-in request.",403);
  }
  const challenge = req.cookies.get(cookieName)?.value;
  const body = await req.json().catch(()=>null);
  const retry = () => fail("Google sign-in expired. Refresh the page and try again.",401);
  if (!challenge || typeof body?.credential !== "string" || body.credential.length > 8192) return retry();

  const verified = await jwtVerify(body.credential, keys, {
    algorithms:["RS256"], audience:clientId,
    issuer:["https://accounts.google.com","accounts.google.com"],
    requiredClaims:["exp","iat","sub","nonce","email"], maxTokenAge:"10m", clockTolerance:5,
  }).catch(()=>null);
  const claims = verified?.payload;
  if (!claims?.sub || claims.nonce !== hash(challenge) || claims.email_verified !== true ||
      typeof claims.email !== "string" || !claims.email.includes("@") ||
      (claims.azp !== undefined && claims.azp !== clientId)) return retry();
  const email = claims.email.toLowerCase().trim();
  // A third-party email can change owners after Google first verified it.
  if (!email.endsWith("@gmail.com") && !(typeof claims.hd === "string" && claims.hd)) {
    return fail("Use a Gmail or Google Workspace account, or sign in with your Goongram password.");
  }
  const binding = hash("google:" + claims.sub);
  let stage = "profile";
  const unavailable = () => {
    // Never log credentials, provider responses, account IDs or email addresses.
    console.error("[google-auth] unavailable", stage);
    return fail("Could not complete Google sign-in. Try again or use email.",503);
  };
  const success = () => {
    const res = reply({step:"done"});
    res.cookies.set(cookieName,"",{...options,maxAge:0});
    return res;
  };

  try {
    const admin = getSupabaseAdmin();
    const {data:profile,error} = await admin.from("profiles").select("id").eq("email",email).maybeSingle();
    if (error) return unavailable();
    let id: string;
    if (!profile) {
      if (body.step !== "create") return reply({step:"create"});
      const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
      if (!/^[a-z0-9._]{1,30}$/.test(username) || /^\.+$/.test(username) || body.adult !== true) {
        return fail("Choose a valid username and confirm you are at least 18.");
      }
      const check = await admin.from("profiles").select("id").eq("username",username).maybeSingle();
      if (check.error) return unavailable();
      if (check.data) return fail("That username is taken. Choose another.");
      // The existing database trigger creates the profile and preferences.
      const created = await admin.auth.admin.createUser({
        email,email_confirm:true,user_metadata:{username},app_metadata:{gg_google:binding},
      });
      if (created.error || !created.data.user) return fail("Could not create this account. Try another username or sign in with email.");
      id = created.data.user.id;
    } else {
      id = profile.id;
      stage = "identity-lookup";
      let account = await admin.auth.admin.getUserById(id);
      if (account.error?.status === 404 && (account.error.code === "user_not_found" ||
          /^user not found\.?$/i.test(account.error.message))) {
        // Only the original November profile cohort predates the Auth migration.
        // Never recreate arbitrary deleted accounts or recover from a transient error.
        stage = "legacy-profile";
        const {data:legacy,error:readError} = await admin.from("profiles")
          .select("email,username,hash,created_at").eq("id",id).maybeSingle();
        if (readError) return unavailable();
        const createdAt = Date.parse(legacy?.created_at ?? "");
        if (!legacy || legacy.email !== email || !(createdAt >= Date.UTC(2026,10,2) &&
            createdAt < Date.UTC(2026,10,4)) || !/^[a-z0-9._]{1,30}$/.test(legacy.username) ||
            !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(legacy.hash)) {
          return fail("This profile needs account recovery. Contact contact@goongram.com.",409);
        }
        if (body.step !== "link") return reply({step:"link"});
        if (typeof body.password !== "string" || !body.password || body.password.length > 1024 ||
            !(await compare(body.password,legacy.hash))) {
          return fail("Could not verify your Goongram password.",403);
        }
        stage = "legacy-import";
        const imported = await admin.auth.admin.createUser({
          id, email, email_confirm:true, password_hash:legacy.hash,
          user_metadata:{username:legacy.username},
        });
        if (imported.error || imported.data.user?.id !== id) return unavailable();
        // Continue through the normal password proof before attaching Google.
        account = await admin.auth.admin.getUserById(id);
      }
      const user = account.data.user;
      if (account.error || !user || user.id !== id || user.email?.toLowerCase() !== email) return unavailable();
      const current = user.app_metadata.gg_google;
      if (current && current !== binding) return fail("Use the Google account already linked to this profile.",403);
      if (!current) {
        // A matching email alone must never grant access to a password account.
        if (body.step !== "link") return reply({step:"link"});
        if (typeof body.password !== "string" || !body.password || body.password.length > 1024) return fail("Enter your Goongram password.");
        const client = await createClient();
        const proof = await client.auth.signInWithPassword({email,password:body.password});
        if (proof.error || proof.data.user?.id !== id) return fail("Could not verify your Goongram password.",403);
        const linked = await admin.auth.admin.updateUserById(id,{app_metadata:{gg_google:binding}});
        if (linked.error) return fail("Signed in, but Google could not be linked. Try again later.",503);
        return success();
      }
    }

    // Exchange the verified identity for the site's existing SSR session.
    // No email is sent and no one-time link or token is returned to the browser.
    stage = "session-link";
    const link = await admin.auth.admin.generateLink({type:"magiclink",email});
    if (link.error || link.data.user.id !== id || link.data.user.app_metadata.gg_google !== binding ||
        !link.data.properties.hashed_token) return unavailable();
    const client = await createClient();
    stage = "session-verification";
    const session = await client.auth.verifyOtp({type:"email",token_hash:link.data.properties.hashed_token});
    if (session.error || session.data.user?.id !== id || !session.data.session) return unavailable();
    return success();
  } catch {
    return unavailable();
  }
}
