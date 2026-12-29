import { decodeString } from "micromark-util-decode-string";
import { normalizeUri } from "micromark-util-sanitize-uri";
import { getMarkdownImages } from "./markdown-images";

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

export function collectImageNames(fields: ImageSource["fields"]) {
  const names = new Set<string>();
  for (const field of fields) {
    let text = field || "";
    // Covers go straight to <img>. Entity-like text in a path is literal, not Markdown.
    if (/^(?:\/|https?:\/\/)/i.test(text.trimStart())) collectAddress(text, names);
    // Resolve Markdown escapes, entities and reference definitions before tokenizing.
    // Use the renderer's URI encoding so a literal backslash stays part of a segment.
    if (text.includes("![")) {
      for (const image of getMarkdownImages(text)) collectAddress(normalizeUri(image.url), names);
    }
    for (let pass = 0; pass < 3; pass++) {
      const original = text;
      // Read the entire destination before decoding escapes such as &gt; inside it.
      // Relative image URLs and reference definitions can contain spaces and dot segments.
      for (const [, address] of text.matchAll(/<((?:\\[^\r\n]|[^\\<>\r\n])+)>/g)) {
        collectAddress(decodeString(address), names);
      }
      // Anchor attributes to their name, not a preceding quote in the prose.
      // MDX quoted literals inside braces keep entity-like text verbatim.
      for (const [, double, single] of text.matchAll(/\b(?:src|href)\s*=\s*(?:\{\s*)?(?:"([^"]+)"|'([^']+)')/gi)) {
        const address = double ?? single;
        collectAddress(address, names);
        collectAddress(decodeString(address), names);
      }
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
        for (const match of paths.matchAll(/"([^"\r\n]+)"|'([^'\r\n]+)'/g))
          collectAddress(match[1] ?? match[2], names);
        for (const [part] of paths.matchAll(/\/uploads\/[^\s?#<>"]+/g)) {
          if (part.slice("/uploads/".length).includes("/")) collectAddress(part, names);
        }
      }
      const decoded = text.replace(/(?:%[0-9a-f]{2})+/gi, value => { try { return decodeURIComponent(value); } catch { return value; } });
      if (decoded === original) break;
      text = decoded;
    }
  }
  return names;
}

// Parsing Markdown dominates a library scan. Cache only the names derived
// from identical text, never the record's status, title or deletion decision.
const parsedFields = new Map<string, Set<string>>();
const maxChars = 2 * 1024 * 1024;
let retainedChars = 0;

function fieldNames(text: string) {
  const cached = parsedFields.get(text);
  if (cached) return cached;
  const names = collectImageNames([text]);
  if (text.length <= maxChars && text.includes("![")) {
    while (retainedChars + text.length > maxChars || parsedFields.size >= 512) {
      const oldest = parsedFields.keys().next().value!;
      parsedFields.delete(oldest);
      retainedChars -= oldest.length;
    }
    parsedFields.set(text, names);
    retainedChars += text.length;
  }
  return names;
}

/** Conservative scan: also protect links and code examples rather than risking a broken reference. */
export function collectImageUsage(sources: ImageSource[], usage = new Map<string, ImageUsage[]>()) {
  for (const { fields, ...source } of sources) {
    const names = new Set<string>();
    for (const text of fields) {
      if (text) for (const name of fieldNames(text)) names.add(name);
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
