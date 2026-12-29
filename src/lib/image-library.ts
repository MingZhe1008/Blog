import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { setImmediate } from "node:timers/promises";
import { previewImageSrc, sitePath } from "./site-paths";
import { ContentStorageError, InvalidContent } from "./content-version";
import { eq } from "drizzle-orm";
import { assertCurrentDatabase, getDb, saveDb, schema } from "./db";
import { collectImageUsage, imageLifecycle, validImageName, type ImageSource, type ImageUsage } from "./image-policy";

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
const globalQueue = globalThis as typeof globalThis & { imageLibraryQueue?: Promise<unknown> };
export function withImageLibraryLock<T>(work: () => Promise<T>): Promise<T> {
  const result = (globalQueue.imageLibraryQueue || Promise.resolve()).then(work);
  globalQueue.imageLibraryQueue = result.then(() => {}, () => {});
  return result;
}

export interface UploadedImage {
  name: string; url: string; size: number; lastModified: string;
  status: "used" | "temporary" | "unused";
  cleanupAfter: string | null;
  references: ImageUsage[];
}

async function usageIndex(db: Awaited<ReturnType<typeof getDb>>, readOnly: boolean) {
  const sources: ImageSource[] = [];
  for (const article of db.select().from(schema.articles).all()) sources.push({ kind: "article", title: article.title, href: `/admin/editor/${article.id}`, status: article.status, fields: [article.content, article.coverImage, article.excerpt] });
  for (const note of db.select().from(schema.notes).all()) sources.push({ kind: "note", title: note.title, href: `/admin/notes/${note.id}`, status: note.status, fields: [note.content] });
  for (const project of db.select().from(schema.projects).all()) sources.push({ kind: "project", title: project.title, href: `/admin/projects#project-${project.id}`, status: project.published ? "published" : "draft", fields: [project.coverImage, project.description, project.url, project.sourceUrl] });
  if (!readOnly) return collectImageUsage(sources);
  // Give interactive requests a turn during a cold speculative scan.
  const usage = new Map<string, ImageUsage[]>();
  let start = performance.now();
  for (const source of sources) {
    collectImageUsage([source], usage);
    if (performance.now() - start >= 10) {
      await setImmediate();
      start = performance.now();
    }
  }
  return usage;
}

async function listImageFiles(readOnly: boolean) {
  // Finish fallible filesystem reads before touching the shared in-memory database.
  const files = [];
  try {
    if (!readOnly) await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const entries = await fs.readdir(UPLOAD_DIR, { withFileTypes: true }).catch(error => {
      if (readOnly && error.code === "ENOENT") return [];
      throw error;
    });
    const names = entries.filter(entry => entry.isFile() && validImageName(entry.name));
    for (let i = 0; i < names.length; i += 16) {
      files.push(...await Promise.all(names.slice(i, i + 16).map(async ({ name }) => ({
        name, stat: await fs.stat(path.join(UPLOAD_DIR, name)),
      }))));
    }
    return files;
  } catch { throw new ContentStorageError("imageStorage"); }
}

/** A menu prefetch may inspect files but must not enroll, renew or drop assets. */
async function inspectLibrary(readOnly: boolean) {
  const files = await listImageFiles(readOnly);
  const db = await getDb();
  const usage = await usageIndex(db, readOnly);
  const known = new Map(db.select().from(schema.imageAssets).all().map(asset => [asset.name, asset]));
  const now = new Date().toISOString();
  const images: UploadedImage[] = [];
  const changed: (typeof schema.imageAssets.$inferSelect)[] = [];
  for (const { name, stat } of files) {
    const references = usage.get(name) || [];
    let asset = known.get(name);
    if (!asset) {
      asset = { name, createdAt: stat.mtime.toISOString(), lastUploadedAt: now, unreferencedSince: references.length ? null : now };
      changed.push(asset);
    } else {
      const unreferencedSince = references.length ? null : (asset.unreferencedSince || now);
      if (unreferencedSince !== asset.unreferencedSince) {
        asset.unreferencedSince = unreferencedSince;
        changed.push(asset);
      }
    }
    known.delete(name);
    images.push({ name, url: sitePath(`/uploads/${name}`), size: stat.size, lastModified: asset.createdAt, references,
      ...imageLifecycle(references.length, asset.lastUploadedAt, asset.unreferencedSince, Date.parse(now)) });
  }
  images.sort((a, b) => b.lastModified.localeCompare(a.lastModified));
  return { db, images, changed, missing: known };
}

// Simultaneous tabs can share a read only while it is in flight and no
// write has been queued. Never keep a completed inventory for the next visit.
let scan: { tail?: Promise<unknown>; task: ReturnType<typeof inspectLibrary> } | undefined;

export async function getImageLibrarySnapshot() {
  // Wait for earlier writes, but never put a speculative scan in their queue.
  // Enqueuing any other operation replaces the tail, even after it completes.
  const tail = globalQueue.imageLibraryQueue;
  await tail;
  if (tail !== globalQueue.imageLibraryQueue) return null;
  if (!scan || scan.tail !== tail) scan = { tail, task: inspectLibrary(true) };
  const current = scan;
  try {
    const { images, changed, missing } = await current.task;
    return tail !== globalQueue.imageLibraryQueue || changed.length || missing.size ? null : images;
  } finally {
    if (scan === current) scan = undefined;
  }
}

/** Must be called under the shared lock. First-time legacy files receive a full grace period. */
async function synchronize(): Promise<UploadedImage[]> {
  const { db, images, changed, missing } = await inspectLibrary(false);
  if (changed.length || missing.size) {
    db.transaction(tx => {
      for (const asset of changed) tx.insert(schema.imageAssets).values(asset)
        .onConflictDoUpdate({ target: schema.imageAssets.name, set: { unreferencedSince: asset.unreferencedSince } }).run();
      for (const name of missing.keys()) tx.delete(schema.imageAssets).where(eq(schema.imageAssets.name, name)).run();
    });
    saveDb();
  }
  return images;
}

export const getImageLibrary = () => withImageLibraryLock(synchronize);

type Publication = { images?: Set<string>; note?: boolean; coverImage?: string };

function localUpload(value: string, note?: boolean) {
  const url = new URL(previewImageSrc(value, note), "https://www.lyy12.cn");
  if (url.port || !["http:", "https:"].includes(url.protocol) || !["www.lyy12.cn", "lyy12.cn"].includes(url.hostname)) return;
  const pathname = url.pathname.replace(/\/{2,}/g, "/");
  const prefix = sitePath("/uploads/");
  if (!pathname.startsWith(prefix)) return;
  try { return decodeURIComponent(pathname.slice(prefix.length)); }
  catch { return ""; }
}

async function checkPublication({ images, note, coverImage }: Publication) {
  const required = new Map<string, string>();
  if (images) for (const value of images) {
    const name = localUpload(value, note);
    if (name !== undefined) required.set(name, "content");
  }
  if (coverImage) {
    const name = localUpload(coverImage);
    if (name !== undefined) required.set(name, "coverImage");
  }
  for (const [name, field] of required) {
    if (!validImageName(name)) throw new InvalidContent(field, "missingImage");
    try {
      const stat = await fs.lstat(path.join(UPLOAD_DIR, name));
      if (!stat.isFile() || !stat.size) throw new InvalidContent(field, "missingImage");
    } catch (error) {
      if (error instanceof InvalidContent) throw error;
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new InvalidContent(field, "missingImage");
      throw new ContentStorageError("imageStorage");
    }
  }
}

/** Serialize publication checks and commits against deletion, without scanning unrelated files. */
export function withImageContentWrite<T>(work: () => Promise<T>, publication?: Publication) {
  return withImageLibraryLock(async () => {
    if (publication) await checkPublication(publication);
    return work();
  });
}

// Publish a complete file in one operation, without ever replacing an existing
// path. A previous interrupted, pre-staging upload can occupy the hash name.
async function publishImage(buffer: Buffer, hash: string, extension: string) {
  const pending = path.join(UPLOAD_DIR, "." + crypto.randomUUID() + ".part");
  const file = await fs.open(pending, "wx", 0o644);
  try {
    try {
      await fs.writeFile(file, buffer);
      await file.sync();
    } finally { await file.close(); }
    let name = hash + extension;
    try { await fs.link(pending, path.join(UPLOAD_DIR, name)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      name = hash + "-" + crypto.randomUUID() + extension;
      await fs.link(pending, path.join(UPLOAD_DIR, name));
    }
    return name;
  } finally {
    try { await fs.unlink(pending); }
    catch { console.warn("Image temporary file cleanup pending"); }
  }
}

export function storeImage(buffer: Buffer, extension: string) {
  return withImageLibraryLock(async () => {
    if (!/^\.(?:jpe?g|png|gif|webp|svg)$/i.test(extension) || !buffer.length) throw new Error("Invalid image");
    const images = await synchronize();
    const hash = crypto.createHash("sha256").update(buffer).digest("hex");
    // The public route serves by suffix. Older MIME-only uploads may have a mismatched one.
    const suffix = (ext: string) => ext.toLowerCase().replace(/^\.jpeg$/, ".jpg");
    const candidates = images
      .filter(image => image.size === buffer.length && suffix(path.extname(image.name)) === suffix(extension))
      .sort((a, b) => b.references.length - a.references.length);
    let name = `${hash}${extension}`;
    let reused = false;
    for (const image of candidates) {
      const content = await fs.readFile(path.join(UPLOAD_DIR, image.name));
      if (crypto.createHash("sha256").update(content).digest("hex") === hash) { name = image.name; reused = true; break; }
    }
    if (!reused) name = await publishImage(buffer, hash, extension);
    const db = await getDb(); const now = new Date().toISOString();
    db.insert(schema.imageAssets).values({ name, createdAt: now, lastUploadedAt: now, unreferencedSince: now })
      .onConflictDoUpdate({ target: schema.imageAssets.name, set: { lastUploadedAt: now } }).run();
    saveDb();
    return { url: sitePath(`/uploads/${name}`), reused };
  });
}

export function validImageSelection(names: unknown): names is string[] {
  return Array.isArray(names) && names.length > 0 && names.length <= 200 && Array.from(names).every(validImageName);
}

export function retainImage(name: string) {
  return withImageLibraryLock(async () => {
    if (!validImageName(name)) throw new Error("Invalid image selection");
    const image = (await synchronize()).find(image => image.name === name);
    if (!image) throw new Error("图片不存在 / Image not found");
    (await getDb()).update(schema.imageAssets).set({ lastUploadedAt: new Date().toISOString() }).where(eq(schema.imageAssets.name, name)).run();
    saveDb();
  });
}

/** Explicit single deletion may remove a temporary file; batch cleanup only accepts expired candidates. */
export function removeImages(names: string[], expiredOnly: boolean) {
  return withImageLibraryLock(async () => {
    if (!validImageSelection(names)) throw new Error("Invalid image selection");
    const images = new Map((await synchronize()).map(image => [image.name, image]));
    assertCurrentDatabase();
    const deleted: string[] = [], skipped: string[] = [], failed: string[] = [];
    for (const name of new Set(names)) {
      const image = images.get(name);
      if (!image || image.references.length || (expiredOnly && image.status !== "unused")) { skipped.push(name); continue; }
      try { await fs.unlink(path.join(UPLOAD_DIR, name)); }
      catch (error) {
        // The file can disappear between the directory scan and unlink.
        if ((error as NodeJS.ErrnoException)?.code === "ENOENT") skipped.push(name);
        else failed.push(name);
        continue;
      }
      deleted.push(name);
    }
    if (deleted.length) {
      try {
        const db = await getDb();
        db.transaction(tx => {
          for (const name of deleted) tx.delete(schema.imageAssets).where(eq(schema.imageAssets.name, name)).run();
        });
        saveDb();
      } catch {
        // The files are already gone. synchronize() reconciles the index on the next read.
        console.warn("Image index refresh pending after deletion");
        return { deleted, skipped, failed, refreshPending: true } as const;
      }
    }
    return { deleted, skipped, failed };
  });
}
