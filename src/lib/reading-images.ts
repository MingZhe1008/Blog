import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import path from "node:path";
import type { Properties, Root } from "hast";
import { visit } from "unist-util-visit";
import { sitePath } from "./site-paths";

const uploads = sitePath("/uploads/");
const storedImage = /^[a-f\d]{64}(?:-[a-f\d-]{36})?\.(?:png|jpe?g|gif|webp)$/;

// Dimensions are optional layout hints. Only inspect immutable local uploads.
// Never request a remote URL or decode an entire image to open a document.
async function dimensions(name: string) {
  try {
    const filename = path.join(process.cwd(), "public", "uploads", name);
    if (!(await lstat(filename)).isFile()) return;
    const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!(await file.stat()).isFile()) return;
      const { buffer, bytesRead } = await file.read(Buffer.alloc(64 * 1024));
      const { default: sharp } = await import("sharp");
      const { autoOrient } = await sharp(buffer.subarray(0, bytesRead)).metadata();
      if (autoOrient.width && autoOrient.height) return autoOrient;
    } finally {
      await file.close();
    }
  } catch {
    // Missing files and formats with longer headers keep native image sizing.
  }
}

export async function prepareReadingImages(tree: Root) {
  const local = new Map<string, Properties[]>();
  visit(tree, "element", ({ tagName, properties }) => {
    if (tagName !== "img" || typeof properties.src !== "string") return;
    properties.loading ??= "lazy";
    properties.decoding = "async";
    if (properties.width || properties.height || !properties.src.startsWith(uploads)) return;
    const name = properties.src.slice(uploads.length).split(/[?#]/, 1)[0];
    if (!storedImage.test(name)) return;
    const nodes = local.get(name) ?? [];
    nodes.push(properties);
    local.set(name, nodes);
  });
  // Bound outstanding files even in an unusually large illustrated note.
  const entries = [...local];
  for (let i = 0; i < entries.length; i += 4) {
    await Promise.all(entries.slice(i, i + 4).map(async ([name, nodes]) => {
      const size = await dimensions(name);
      if (size) for (const node of nodes) Object.assign(node, size);
    }));
  }
}
