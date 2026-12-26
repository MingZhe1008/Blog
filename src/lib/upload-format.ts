import sharp from "sharp";

const formats = new Map([
  ["image/jpeg", "jpeg"], ["image/png", "png"], ["image/gif", "gif"],
  ["image/webp", "webp"], ["image/svg+xml", "svg"],
]);

// Check the header before writing. Do not decode all frames, rasterize SVGs,
// or re-encode the original bytes used for image deduplication.
export async function uploadExtension(type: string, bytes: Buffer) {
  const expected = formats.get(type);
  if (!expected || !bytes.length) return;
  try {
    const metadata = await sharp(bytes).metadata();
    if (metadata.format === expected) return expected === "jpeg" ? ".jpg" : "." + expected;
  } catch {
    return;
  }
}
