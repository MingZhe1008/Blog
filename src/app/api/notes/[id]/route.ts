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

// The cache only saves Markdown parsing. Re-check publication and metadata
// from the database for every request, even for identical or reused IDs.
const bodies = new Map<string, string>();
const maxChars = 2 * 1024 * 1024;
let chars = 0;

async function body(source: string) {
  const cached = bodies.get(source);
  if (cached !== undefined) return { html: cached };
  try {
    const html = await renderNoteHtml(source);
    const size = source.length + html.length;
    if (size <= maxChars && !bodies.has(source)) {
      while (chars + size > maxChars || bodies.size >= 32) {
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

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const key = Number(id);
    if (typeof id !== "string" || !/^\d+$/.test(id) || !Number.isSafeInteger(key) || key < 1) return unavailable();
    const note = await getNote(key);
    if (!note || note.status !== "published") return unavailable();
    const json = JSON.stringify({
      id: note.id, title: note.title, updatedAt: note.updatedAt,
      minutes: readingMinutes(note.content), ...await body(note.content),
    });
    // The route handler is not covered by the HTML renderer's compression.
    const responseHeaders = new Headers({ ...headers, "Content-Type": "application/json; charset=utf-8" });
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
