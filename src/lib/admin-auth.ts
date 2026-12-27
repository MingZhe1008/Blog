import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { adminConfig } from "./admin-config";
export const ADMIN_COOKIE = "BLOG_ADMIN_SESSION";
const SESSION_VALUE = "blog-admin-v1";

export function adminSessionToken() {
  const config = adminConfig();
  return config ? createHmac("sha256", config.password).update(SESSION_VALUE).digest("hex") : null;
}

export function validAdminCredentials(username: unknown, candidate: unknown) {
  const config = adminConfig();
  if (!config || username !== config.username || typeof candidate !== "string") return false;
  const actual = Buffer.from(candidate);
  const expected = Buffer.from(config.password);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function isAdminAuthenticated() {
  const token = adminSessionToken();
  if (!token) return false;
  const cookie = Buffer.from((await cookies()).get(ADMIN_COOKIE)?.value ?? "");
  if (cookie.length === token.length && timingSafeEqual(cookie, Buffer.from(token))) return true;
  const authorization = (await headers()).get("authorization") ?? "";
  const [scheme, encoded] = authorization.split(" ");
  if (scheme !== "Basic" || !encoded) return false;
  const decoded = Buffer.from(encoded, "base64").toString("utf8"); const colon = decoded.indexOf(":");
  return colon >= 0 && validAdminCredentials(decoded.slice(0, colon), decoded.slice(colon + 1));
}
