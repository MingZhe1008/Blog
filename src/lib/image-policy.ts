import { decodeString } from "micromark-util-decode-string";

export const IMAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export type ImageUsage = { kind: "article" | "note" | "project"; title: string; href: string; status: "draft" | "published" };
export type ImageSource = ImageUsage & { fields: (string | null | undefined)[] };

export function validImageName(name: unknown): name is string {
  return typeof name === "string" && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:jpe?g|png|gif|webp|svg)$/i.test(name) && !name.includes("..");
}

function collectNames(text: string, names: Set<string>) {
  for (const match of text.matchAll(/\/uploads\/([a-zA-Z0-9_%.-]+)/g)) {
    try {
      const name = decodeURIComponent(match[1]).replace(/\.+$/, "");
      if (validImageName(name)) names.add(name);
    } catch { /* malformed encoding does not name a stored file */ }
  }
}

function collectAddress(value: string, names: Set<string>) {
  if (!value.includes("/uploads/")) return;
  try {
    const { pathname } = new URL(value, "https://local.invalid");
    collectNames(pathname.replace(/\/{2,}/g, "/"), names);
  } catch { /* Invalid or legacy text still goes through the conservative scan. */ }
}

/** Conservative scan: also protect links and code examples rather than risking a broken reference. */
export function collectImageUsage(sources: ImageSource[]) {
  const usage = new Map<string, ImageUsage[]>();
  for (const { fields, ...source } of sources) {
    const names = new Set<string>();
    for (const field of fields) {
      let text = field || "";
      // Covers go straight to <img>. Entity-like text in a path is literal, not Markdown.
      if (/^(?:\/|https?:\/\/)/i.test(text.trimStart())) collectAddress(text, names);
      for (let pass = 0; pass < 3; pass++) {
        // Use the Markdown parser's own escape/entity rules, including \. and &period;.
        const markdown = decodeString(text);
        if (markdown !== text) collectNames(text, names);
        text = markdown.replace(/&#(?:x([0-9a-f]+)|(\d+));?/gi, (_match, hex, decimal) => {
          const code = parseInt(hex || decimal, hex ? 16 : 10);
          return code <= 0x10ffff ? String.fromCodePoint(code) : "";
        }).replace(/&sol;/gi, "/").replace(/\\\//g, "/");
        const paths = text.replace(/\\/g, "/");
        collectNames(paths, names);
        if (paths.includes("/uploads/")) {
          // Markdown angle destinations and quoted attributes can also contain literal spaces.
          for (const match of paths.matchAll(/"([^"\r\n]+)"|'([^'\r\n]+)'|<((?:\/|https?:\/\/)[^<>\r\n]+)>/gi))
            collectAddress(match[1] ?? match[2] ?? match[3], names);
          for (const [part] of paths.matchAll(/\/uploads\/[^\s?#<>"]+/g)) {
            if (part.slice("/uploads/".length).includes("/")) collectAddress(part, names);
          }
        }
        const decoded = text.replace(/(?:%[0-9a-f]{2})+/gi, value => { try { return decodeURIComponent(value); } catch { return value; } });
        if (decoded === text && !text.includes("&")) break;
        text = decoded;
      }
    }
    for (const name of names) usage.set(name, [...(usage.get(name) || []), source]);
  }
  return usage;
}

export function imageLifecycle(referenceCount: number, lastUploadedAt: string, unreferencedSince: string | null, now: number) {
  if (referenceCount) return { status: "used" as const, cleanupAfter: null };
  const start = Math.max(Date.parse(lastUploadedAt), Date.parse(unreferencedSince || lastUploadedAt));
  const cleanupAfter = new Date(start + IMAGE_RETENTION_MS).toISOString();
  return { status: now >= start + IMAGE_RETENTION_MS ? "unused" as const : "temporary" as const, cleanupAfter };
}
