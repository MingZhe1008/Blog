import "server-only";
import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { adminConfig } from "./admin-config";
import { ADMIN_COOKIE, validAdminSession } from "./admin-session-store";

type Attempts = { count: number; until: number };
const shared = globalThis as typeof globalThis & { blogLoginAttempts?: Map<string, Attempts> };
const attempts = shared.blogLoginAttempts ??= new Map<string, Attempts>();
const ATTEMPT_WINDOW = 60_000;
const MAX_FAILURES = 10;

export function validAdminCredentials(username: unknown, candidate: unknown) {
  const config = adminConfig();
  if (!config || username !== config.username || typeof candidate !== "string") return false;
  const actual = Buffer.from(candidate);
  const expected = Buffer.from(config.password);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function verifyAdminLogin(username: unknown, password: unknown) {
  if (!adminConfig()) return false;
  // The site's single Nginx proxy appends the peer address on the right.
  const peer = (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const key = peer && isIP(peer) ? peer : "local";
  const now = Date.now();
  let entry = attempts.get(key);
  if (entry && entry.until <= now) { attempts.delete(key); entry = undefined; }
  if (entry && entry.count >= MAX_FAILURES) return false;
  if (validAdminCredentials(username, password)) {
    attempts.delete(key);
    return true;
  }
  if (entry) entry.count++;
  else {
    if (attempts.size >= 4096) attempts.delete(attempts.keys().next().value!);
    attempts.set(key, { count: 1, until: now + ATTEMPT_WINDOW });
  }
  return false;
}

export async function isAdminAuthenticated() {
  if (validAdminSession((await cookies()).get(ADMIN_COOKIE)?.value)) return true;
  const authorization = (await headers()).get("authorization") ?? "";
  const [scheme, encoded] = authorization.split(" ");
  if (scheme !== "Basic" || !encoded) return false;
  const decoded = Buffer.from(encoded, "base64").toString("utf8"); const colon = decoded.indexOf(":");
  return colon >= 0 && verifyAdminLogin(decoded.slice(0, colon), decoded.slice(colon + 1));
}
