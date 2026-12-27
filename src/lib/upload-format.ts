import sharp from "sharp";
import { MAX_IMAGE_BYTES } from "./admin-fields";

const formats = new Map([
  ["image/jpeg", "jpeg"], ["image/png", "png"], ["image/gif", "gif"],
  ["image/webp", "webp"], ["image/svg+xml", "svg"],
]);
const pngEnd = Buffer.from("0000000049454e44ae426082", "hex"); // IEND chunk
export type UploadIssue = "missingFile" | "unsupportedFormat" | "tooLarge" | "invalidImage";
const invalid = "invalidImage";

export async function validateUpload(file: FormDataEntryValue | null): Promise<
  { bytes: Buffer; extension: string } | { error: UploadIssue }
> {
  if (!(file instanceof File) || !file.size) return { error: "missingFile" };
  const expected = formats.get(file.type);
  if (!expected) return { error: "unsupportedFormat" };
  if (file.size > MAX_IMAGE_BYTES) return { error: "tooLarge" };

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    // Some decoders tolerate missing trailers. Compressed SVG cannot be served as plain SVG.
    if (bytes.length !== file.size ||
        (expected === "png" && !bytes.subarray(-pngEnd.length).equals(pngEnd)) ||
        (expected === "gif" && bytes.at(-1) !== 0x3b) ||
        (bytes[0] === 0x1f && bytes[1] === 0x8b)) return { error: invalid };

    const image = sharp(bytes, { animated: true, failOn: "warning" });
    const { format } = await image.metadata();
    if (format !== expected) return { error: invalid };
    // Metadata alone can survive a broken pixel stream. Decode a tiny output, keeping the original bytes.
    if (format !== "svg") await image.resize(1, 1, { fit: "fill" }).raw().toBuffer();
    return { bytes, extension: format === "jpeg" ? ".jpg" : "." + format };
  } catch {
    return { error: invalid };
  }
}
