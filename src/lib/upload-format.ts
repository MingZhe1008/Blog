import sharp from "sharp";

const formats = new Map([
  ["image/jpeg", "jpeg"], ["image/png", "png"], ["image/gif", "gif"],
  ["image/webp", "webp"], ["image/svg+xml", "svg"],
]);
const pngEnd = Buffer.from("0000000049454e44ae426082", "hex"); // IEND chunk
const invalid = "图片格式不符或无法解析，请检查格式和尺寸。 / Check the image format and dimensions.";

export async function validateUpload(file: FormDataEntryValue | null): Promise<
  { bytes: Buffer; extension: string } | { error: string }
> {
  if (!(file instanceof File) || !file.size) return { error: "未找到图片文件 / Image file missing" };
  const expected = formats.get(file.type);
  if (!expected) return { error: "仅支持 JPG、PNG、GIF、WebP、SVG / Unsupported image format" };
  if (file.size > 10 * 1024 * 1024) return { error: "图片最大 10MB / Maximum image size: 10MB" };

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
