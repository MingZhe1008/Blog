/** Public mount point. Next Link/router paths stay app-relative; raw URLs use sitePath. */
export const BASE_PATH = "/blog";

export function sitePath(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//") || /^\/blog(?:[/?#]|$)/.test(value)) return value;
  return BASE_PATH + (value === "/" ? "" : value);
}

/** Resolve relative image paths from the public detail page, independent of editor depth. */
export function previewImageSrc(value: string, note = false) {
  if (!value || /^(?:[/?#]|[a-z][\w+.-]*:)/i.test(value)) return sitePath(value);
  const origin = "https://local.invalid";
  try {
    const url = new URL(value, origin + BASE_PATH + (note ? "/notes/" : "/articles/"));
    if (url.origin === origin && !url.pathname.startsWith("//")) return url.pathname + url.search + url.hash;
  } catch { /* Let the renderer handle malformed URLs as usual. */ }
  return value;
}

export function appPath(value: string): string {
  if (!/^\/blog(?:[/?#]|$)/.test(value)) return value;
  const path = value.slice(BASE_PATH.length);
  return !path || /^[?#]/.test(path) ? "/" + path : path;
}

/** Display compatibility for stored links; source Markdown and database URLs remain unchanged. */
export function contentUrl(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//")) return value;
  // Legacy article URLs had exactly one slug. Nested paths include imported
  // originals and other public files, and must keep their spelling and suffix.
  const legacy = /^\/blog\/([^/?#]+)\/?(?:[?#]|$)/.exec(value);
  if (legacy && !/^(?:articles|notes|projects|about|admin|admin-login|api|uploads|imports|images|_next|cursors|animation-demo|(?:icon|favicon)\..+)$/.test(legacy[1])) {
    return sitePath("/articles/" + value.slice("/blog/".length));
  }
  return sitePath(value);
}

/** Only allow a destination within the management subtree, including legacy login return URLs. */
export function adminReturnPath(value: string): string {
  const fallback = sitePath("/admin");
  if (typeof value !== "string") return fallback;
  try {
    // URLSearchParams has already unwrapped "next". Only old bookmarks may
    // still encode the entire route. Never decode the nested query a second time.
    const route = /^%2f/i.test(value) ? decodeURIComponent(value) : value;
    const pathname = route.split(/[?#]/, 1)[0];
    const internal = appPath(decodeURIComponent(pathname));
    if (!/^\/admin(?:\/|$)/.test(internal) || /[\\?#\u0000-\u001f]|%[\da-f]{2}/i.test(internal) ||
        /(?:^|\/)\.{1,2}(?:\/|$)/.test(internal) || /[\r\n]/.test(route)) return fallback;
    return sitePath(internal) + route.slice(pathname.length);
  } catch { return fallback; }
}
