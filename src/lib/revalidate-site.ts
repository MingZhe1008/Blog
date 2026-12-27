import { revalidatePath } from "next/cache";
import { sitePath } from "./site-paths";

export function revalidateSitePath(path: string, type?: "page" | "layout") {
  // Layout tags are app-relative; URL-specific tags include the public mount path.
  let refreshed = true;
  for (const url of [path, sitePath(path)]) {
    // Next skips oversized cache tags with a warning instead of throwing.
    if (url.length > 1024) {
      refreshed = false;
      continue;
    }
    try {
      revalidatePath(url, type);
    } catch {
      refreshed = false;
      console.warn("Page refresh pending after write");
    }
  }
  return refreshed;
}

/** A refresh failure must never turn a committed record into a failed submission. */
export function refreshAfterWrite(
  paths: (string | [string, "layout" | "page"])[],
  pending = false,
): { refreshPending?: true } {
  for (const target of paths) {
    const ok = typeof target === "string" ? revalidateSitePath(target) : revalidateSitePath(...target);
    if (!ok) pending = true;
  }
  return pending ? { refreshPending: true } : {};
}
