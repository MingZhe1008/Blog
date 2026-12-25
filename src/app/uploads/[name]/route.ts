import { constants } from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";
import { validImageName } from "@/lib/image-policy";

// next start indexes public/ at startup. New uploads need the same public URL immediately.
export const dynamic = "force-dynamic";
const mediaTypes: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!validImageName(name)) return new Response(null, { status: 404 });
  const type = mediaTypes[path.extname(name).toLowerCase()];
  if (!type) return new Response(null, { status: 404 });
  try {
    const file = await open(
      path.join(process.cwd(), "public", "uploads", name),
      constants.O_RDONLY | constants.O_NOFOLLOW,
    );
    try {
      if (!(await file.stat()).isFile()) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(await file.readFile()), {
        headers: {
          "Content-Type": type,
          "Cache-Control": "public, max-age=0, must-revalidate",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } finally {
      await file.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return new Response(null, { status: code === "ENOENT" || code === "ELOOP" || code === "ENOTDIR" ? 404 : 500 });
  }
}
