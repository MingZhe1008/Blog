import { createHash } from "node:crypto";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { getNote } from "@/lib/notes";
import { ContentSyntaxError, renderNoteHtml } from "@/lib/markdown-render";
import { readingMinutes } from "@/lib/reading-minutes";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Accept-Encoding" };
const unavailable = () => new Response(null, { status: 404, headers });
const compress = promisify(gzip);

function acceptsGzip(request: Request) {
  return request.headers.get("accept-encoding")?.split(",").some(entry => {
    const [encoding, quality] = entry.trim().toLowerCase().split(/\s*;\s*/);
    return encoding === "gzip" && (quality === undefined || Number(quality.replace(/^q\s*=\s*/, "")) > 0);
  });
}

// Always check publication in the database before consulting either cache.
const bodies = new Map<string, string>();
const rendering = new Map<string, ReturnType<typeof renderBody>>();
const validators = new Map<string, string>();
const maxChars = 2 * 1024 * 1024;
const maxEntries = 32;
let chars = 0;

async function body(source: string) {
  const cached = bodies.get(source);
  if (cached !== undefined) return { html: cached };
  const pending = rendering.get(source);
  if (pending) return pending;
  const task = renderBody(source);
  rendering.set(source, task);
  try {
    return await task;
  } finally {
    rendering.delete(source);
  }
}

async function renderBody(source: string) {
  try {
    const html = await renderNoteHtml(source);
    const size = source.length + html.length;
    if (size <= maxChars && !bodies.has(source)) {
      while (chars + size > maxChars || bodies.size >= maxEntries) {
        const oldest = bodies.keys().next().value!;
        chars -= oldest.length + bodies.get(oldest)!.length;
        bodies.delete(oldest);
      }
      bodies.set(source, html);
      chars += size;
    }
    return { html };
  } catch (error) {
    // Legacy unsupported markup remains readable as plain text, never HTML.
    if (error instanceof ContentSyntaxError) return { text: source };
    throw error;
  }
}

function unchanged(etag: string) {
  return new Response(null, { status: 304, headers: { ...headers, ETag: etag } });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const key = Number(id);
    if (typeof id !== "string" || !/^\d+$/.test(id) || !Number.isSafeInteger(key) || key < 1) return unavailable();
    const note = await getNote(key);
    if (!note || note.status !== "published") return unavailable();
    // A document can be too large for the HTML cache. Remember only the
    // validator corresponding to these exact inputs, including the full text.
    const meta = { id: note.id, title: note.title, updatedAt: note.updatedAt };
    const signature = createHash("sha256").update(JSON.stringify(meta)).update(note.content).digest("base64url");
    const requested = request.headers.get("if-none-match");
    if (requested && validators.get(signature) === requested) return unchanged(requested);
    const json = JSON.stringify({
      ...meta, minutes: readingMinutes(note.content), ...await body(note.content),
    });
    // Gzip and identity share the same weak tag for the rendered representation.
    const etag = `W/"${createHash("sha256").update(json).digest("base64url")}"`;
    validators.set(signature, etag);
    if (validators.size > maxEntries) validators.delete(validators.keys().next().value!);
    if (requested === etag) return unchanged(etag);
    // The route handler is not covered by the HTML renderer's compression.
    const responseHeaders = new Headers({ ...headers, ETag: etag, "Content-Type": "application/json; charset=utf-8" });
    if (Buffer.byteLength(json) >= 1024 && acceptsGzip(request)) {
      responseHeaders.set("Content-Encoding", "gzip");
      return new Response(new Uint8Array(await compress(json)), { headers: responseHeaders });
    }
    return new Response(json, { headers: responseHeaders });
  } catch {
    console.error("Public note unavailable");
    return new Response(null, { status: 500, headers });
  }
}
