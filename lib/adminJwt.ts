import { SignJWT, jwtVerify } from "jose";

export const ADMIN_COOKIE = "__Host-gg-console";
export function onAdminHost(host:string|null) {
  const expected = process.env.ADMIN_HOST?.toLowerCase();
  return !!expected && host?.toLowerCase() === expected;
}
export function adminKey() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 40) throw new Error("Console unavailable");
  return new TextEncoder().encode(secret);
}
export async function signAdminJwt(sub:string) {
  return new SignJWT({}).setSubject(String(sub)).setAudience("gg-console")
    .setIssuer(process.env.ADMIN_HOST!).setProtectedHeader({alg:"HS256"})
    .setIssuedAt().setExpirationTime("1h").sign(adminKey());
}
export async function verifyAdminJwt(token:string) {
  const {payload}=await jwtVerify(token,adminKey(),{algorithms:["HS256"],issuer:process.env.ADMIN_HOST!,
    audience:"gg-console",requiredClaims:["sub","exp","iat"],maxTokenAge:"1h"});
  if (!payload.sub || !/^\d+$/.test(payload.sub)) throw new Error("Invalid session");
  return {...payload,sub:payload.sub};
}

