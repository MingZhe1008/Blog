import { createHmac, randomBytes } from "node:crypto";
import { adminConfig } from "./admin-config";

export const ADMIN_COOKIE = "BLOG_ADMIN_SESSION";
export const SESSION_SECONDS = 12 * 60 * 60;

// Node middleware and Server Actions share the single application process.
// Store only keyed fingerprints. A restart or a credential change invalidates cookies.
const shared = globalThis as typeof globalThis & { blogAdminSessions?: Map<string, number> };
const sessions = shared.blogAdminSessions ??= new Map<string, number>();

function fingerprint(token?: string) {
  const config = adminConfig();
  if (!config || !token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return createHmac("sha256", config.password).update(config.username).update("\0").update(token).digest("hex");
}

export function createAdminSession() {
  const token = randomBytes(32).toString("hex");
  const key = fingerprint(token);
  if (!key) return null;
  const now = Date.now();
  for (const [id, expiry] of sessions) if (expiry <= now) sessions.delete(id);
  sessions.set(key, now + SESSION_SECONDS * 1000);
  return token;
}

export function validAdminSession(token?: string) {
  const key = fingerprint(token);
  if (!key) return false;
  const expiry = sessions.get(key);
  if (expiry && expiry > Date.now()) return true;
  sessions.delete(key);
  return false;
}

export function revokeAdminSession(token?: string) {
  const key = fingerprint(token);
  if (key) sessions.delete(key);
}
