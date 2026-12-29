import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";

registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (specifier.startsWith("./") && context.parentURL?.includes("/src/lib/")) return nextResolve(specifier + ".ts", context);
    throw error;
  }
} });
const { collectImageUsage, imageLifecycle, validImageName, IMAGE_RETENTION_MS } = await import("../src/lib/image-policy.ts");

test("usage detection covers Markdown, MDX, encoded URLs, queries and all saved statuses", () => {
  const source = { kind: "article", title: "Draft", href: "/admin/editor/1", status: "draft" };
  const usage = collectImageUsage([
    { ...source, fields: ['![a](/uploads/a.png?size=2) <img src={"/uploads/b.png"}/>', "/uploads/a.png", "https://example.test/uploads/c.png#top"] },
    { ...source, kind: "note", href: "/admin/notes/2", status: "published", fields: ["100% %2Fuploads%2Fa.png &#47;uploads&#47;d.png /uploads/e.png."] },
    { ...source, kind: "project", href: "/admin/projects#project-3", fields: ["/uploads/a.png.extra", "/uploads/ab.png"] },
  ]);
  assert.equal(usage.get("a.png").length, 2);
  assert.equal(usage.get("b.png")[0].status, "draft");
  assert.ok(usage.has("c.png") && usage.has("d.png"));
  assert.ok(usage.has("e.png"));
  assert.equal(usage.get("a.png.extra"), undefined);
  assert.equal(usage.get("ab.png").length, 1);
});

test("dot segments and encoded aliases count once per record without changing the original URL", () => {
  const aliases = [
    "/blog/uploads/./photo-1.png?width=80#cover",
    "/uploads/part/../photo-1.png",
    "/blog/uploads/sub dir/../photo-1.png?cache=1#cover",
    "https://example.test/blog/uploads/有 空格/../photo-1.png",
    '<img src="/blog/uploads/sub dir/../photo-1.png" />',
    'a " b <img src="../uploads/sub dir/../photo-1.png" />',
    '<img src={"../uploads/sub dir&num;/../photo-1.png"} />',
    "<img src={ '../uploads/sub dir&sol;/../photo-1.png' } />",
    "![x](/uploads/x.png) <img src='/blog/uploads/sub dir/../photo-1.png' />",
    '/blog/uploads/title "a b"/../photo-1.png',
    "/blog/uploads/sub dir&sol;/../photo-1.png",
    "/blog/uploads/sub dir&num;/../photo-1.png",
    " /blog/uploads/old folder/../photo-1.png",
    "![cover](</blog/uploads/sub dir/../photo-1.png>)",
    "![cover](<../uploads/sub dir/../photo-1.png>)",
    "![cover](<../uploads/插 图/../photo-1.png?size=2#cover> \"title\")",
    "![cover][ref]\n\n[ref]: <../uploads/sub dir/../photo-1.png>",
    '"![cover](<../uploads/sub dir/../photo-1.png>)"',
    "![cover](<../uploads/dir &gt; 1/../photo-1.png>)",
    "![cover](<../uploads/sub\\ dir/../photo-1.png>)",
    "![cover](../uploads/sub\\dir%20name/../photo-1.png)",
    "![cover](../uploads/sub&#32;dir/../photo-1.png)",
    "![cover](../uploads/sub　dir/../photo-1.png)",
    '![cover](../uploads/sub"dir/../photo-1.png)',
    "![cover](../uploads/sub>dir/../photo-1.png)",
    "![cover][r]\n\n[r]: ../uploads/sub&nbsp;dir/../photo-1.png",
    "![cover](&lt;/blog/uploads/sub dir/../photo-1.png&gt;)",
    "/blog/uploads//./photo-1.png",
    "/blog/uploads/插图(1)/../photo-1.png",
    "![A](/blog/uploads/&period;/photo-1.png)",
    "![B](/blog/uploads/./photo-1\\.png)",
    "![C](/blog/uploads/se'c/../photo-1.png)",
    "![a](https://example.test/blog/uploads/%2e/%70hoto-1.png)",
    '<img src="/blog/uploads/a/%2E%2E/./photo-1.png"/>',
    "/blog%252Fuploads%252F.%252Fphoto-1.png",
  ];
  const sources = ["article", "note", "project"].map(kind => ({
    kind, title: kind, status: "draft", href: "/" + kind, fields: aliases,
  }));
  for (const alias of aliases) {
    const usage = collectImageUsage([{ ...sources[0], fields: [alias] }]);
    assert.equal(usage.get("photo-1.png")?.length, 1, alias);
  }
  assert.deepEqual(collectImageUsage(sources).get("photo-1.png").map(v => v.kind), ["article", "note", "project"]);
  assert.equal(collectImageUsage([{ ...sources[0], fields: ["/uploads/../photo-1.png"] }]).size, 0);
});

test("retention uses both upload renewal and last-reference removal, including exact expiry", () => {
  const start = Date.parse("2026-10-01T00:00:00Z");
  const iso = value => new Date(value).toISOString();
  assert.equal(imageLifecycle(1, iso(start), null, start + IMAGE_RETENTION_MS * 2).status, "used");
  assert.equal(imageLifecycle(0, iso(start), iso(start), start + IMAGE_RETENTION_MS - 1).status, "temporary");
  assert.equal(imageLifecycle(0, iso(start), iso(start), start + IMAGE_RETENTION_MS).status, "unused");
  assert.equal(imageLifecycle(0, iso(start + IMAGE_RETENTION_MS), iso(start), start + IMAGE_RETENTION_MS).status, "temporary");
  assert.equal(imageLifecycle(0, iso(start), iso(start + IMAGE_RETENTION_MS), start + IMAGE_RETENTION_MS).status, "temporary");
  for (const bad of ["../a.png", "x/evil.png", "x\\evil.png", "a..png", "a.txt", "", ["x.png"], null]) assert.equal(validImageName(bad), false);
});

test("isolated library: deduplication, draft protection, renewal, reference transitions and safe cleanup", async t => {
  const repo = process.cwd();
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "blog-image-library-"));
  assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
  try {
    await fs.symlink(path.join(repo, "node_modules"), path.join(root, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    process.chdir(root);
    const { getDb, saveDb, schema } = await import("../src/lib/db.ts");
    const { getImageLibrary, getImageLibrarySnapshot, storeImage, removeImages, retainImage, withImageContentWrite } = await import("../src/lib/image-library.ts");
    const db = await getDb();
    const anotherModule = await import("../src/lib/db.ts?route-instance");
    assert.equal(await anotherModule.getDb(), db, "route/action module instances must share current database state");
    const bytes = Buffer.from("isolated image content");
    const uploads = path.join(root, "public/uploads");
    assert.deepEqual(await getImageLibrarySnapshot(), []);
    await assert.rejects(fs.stat(uploads), { code: "ENOENT" }, "a menu prefetch cannot create an upload directory");
    const [first, second] = await Promise.all([storeImage(bytes, ".png"), storeImage(bytes, ".png")]);
    assert.equal(first.url, second.url); assert.equal(second.reused, true);
    const name = first.url.split("/").at(-1);
    let library = await getImageLibrary(); assert.equal(library.length, 1); assert.equal(library[0].status, "temporary");
    assert.deepEqual(await getImageLibrarySnapshot(), library);
    await t.test("parallel menu reads share a scan, but completed and failed scans are never reused", async t => {
      const stat = t.mock.method(fs, "stat");
      assert.deepEqual(await Promise.all([getImageLibrarySnapshot(), getImageLibrarySnapshot()]), [library, library]);
      assert.equal(stat.mock.callCount(), 1);
      stat.mock.mockImplementationOnce(async () => { throw new Error("unavailable"); });
      const failed = await Promise.allSettled([getImageLibrarySnapshot(), getImageLibrarySnapshot()]);
      assert.deepEqual(failed.map(result => result.status), ["rejected", "rejected"]);
      assert.deepEqual(await getImageLibrarySnapshot(), library);
      assert.equal(stat.mock.callCount(), 3);
    });
    await t.test("a slow menu prefetch neither locks content writes nor returns a mixed snapshot", async t => {
      const reading = Promise.withResolvers();
      const release = Promise.withResolvers();
      const stat = fs.stat;
      const blocked = t.mock.method(fs, "stat", async (...args) => {
        reading.resolve();
        await release.promise;
        return stat(...args);
      });
      const snapshot = getImageLibrarySnapshot();
      await reading.promise;
      let saved = false;
      const writing = withImageContentWrite(async () => {
        db.insert(schema.notes).values({ title: "Concurrent", path: [], tags: [], content: "text only",
          status: "draft", createdAt: "2026-01-01", updatedAt: "2026-01-01" }).run();
        saveDb();
        saved = true;
      });
      await new Promise(resolve => setImmediate(resolve));
      const finishedBeforeRead = saved;
      const afterWrite = getImageLibrarySnapshot();
      release.resolve();
      const [preview, latest] = await Promise.all([snapshot, afterWrite, writing]);
      blocked.mock.restore();
      assert.equal(finishedBeforeRead, true);
      assert.equal(preview, null);
      assert.deepEqual(latest, library);
      db.delete(schema.notes).where(eq(schema.notes.title, "Concurrent")).run();
      saveDb();
      assert.deepEqual(await getImageLibrarySnapshot(), library);
    });
    assert.deepEqual((await removeImages([name], true)).deleted, []);
    const old = new Date(Date.now() - 8 * 86400000).toISOString();
    await fs.writeFile(path.join(root, "public/uploads/legacy.png"), Buffer.from("legacy bytes"));
    const original = await fs.readFile(path.join(root, "data/blog.db"));
    assert.equal(await getImageLibrarySnapshot(), null, "only the opened library may enroll legacy files");
    assert.deepEqual(await fs.readFile(path.join(root, "data/blog.db")), original);
    assert.equal(db.select().from(schema.imageAssets).all().length, 1);
    const legacy = await storeImage(Buffer.from("legacy bytes"), ".png"); assert.equal(legacy.url, "/blog/uploads/legacy.png"); assert.equal(legacy.reused, true);
    await withImageContentWrite(async () => {
      db.insert(schema.articles).values({ title: "Draft", slug: "draft", content: `![a](${first.url})`, status: "draft", createdAt: old, updatedAt: old }).run();
      db.insert(schema.notes).values({ title: "Note", path: [], tags: [], content: `<img src="${first.url}" />`, status: "published", createdAt: old, updatedAt: old }).run();
      db.insert(schema.projects).values({ title: "Project", description: "Test", tags: [], coverImage: first.url, published: false }).run(); saveDb();
    });
    library = await getImageLibrary(); const referenced = library.find(image => image.name === name);
    assert.equal(referenced.status, "used"); assert.equal(referenced.references.length, 3);
    const updated = { content: "![different](/uploads/legacy.png)", title: "Renamed" };
    db.update(schema.articles).set(updated).run();
    saveDb();
    assert.equal(await getImageLibrarySnapshot(), null);
    const moved = await getImageLibrary();
    assert.equal(moved.find(i => i.name === name).references.length, 2);
    assert.equal(moved.find(i => i.name === "legacy.png").references[0].title, "Renamed");
    db.update(schema.articles).set({ content: `![a](${first.url})`, title: "Draft" }).run();
    saveDb();
    assert.equal((await getImageLibrary()).find(i => i.name === name).references.length, 3);
    assert.deepEqual((await removeImages([name], false)).skipped, [name]);
    db.update(schema.imageAssets).set({ lastUploadedAt: old }).where(eq(schema.imageAssets.name, name)).run(); saveDb();
    await withImageContentWrite(async () => {
      db.delete(schema.articles).where(eq(schema.articles.slug, "draft")).run();
      db.delete(schema.notes).where(eq(schema.notes.title, "Note")).run();
      db.delete(schema.projects).where(eq(schema.projects.title, "Project")).run(); saveDb();
    });
    library = await getImageLibrary(); assert.equal(library.find(image => image.name === name).status, "temporary");
    db.update(schema.imageAssets).set({ lastUploadedAt: old, unreferencedSince: old }).where(eq(schema.imageAssets.name, name)).run(); saveDb();
    assert.equal((await getImageLibrary()).find(image => image.name === name).status, "unused");
    // A draft cover alone must block both deletion modes even for an expired candidate.
    db.insert(schema.projects).values({ title: "Alias", description: "Test", tags: [],
      coverImage: `/blog/uploads/./${name}`, published: false }).run();
    saveDb();
    for (const expiredOnly of [true, false]) {
      assert.deepEqual(await removeImages([name], expiredOnly), { deleted: [], skipped: [name], failed: [] });
    }
    const covered = (await getImageLibrary()).find(image => image.name === name);
    assert.deepEqual(covered.references.map(r => r.kind), ["project"]);
    assert.equal(covered.status, "used");
    assert.deepEqual(await fs.readFile(path.join(root, "public/uploads", name)), bytes);
    // A URL typed into the cover field is a single address, including raw spaces.
    for (const segment of ["sub dir", "sub%20dir", "资料 夹", "sub dir&num;", "sub dir&sol;"]) {
      const url = first.url.replace("/uploads/", "/uploads/" + segment + "/../");
      assert.equal(new URL(url, "https://example.test").pathname, first.url);
      db.update(schema.projects).set({ coverImage: url }).where(eq(schema.projects.title, "Alias")).run();
      db.update(schema.imageAssets).set({ lastUploadedAt: old, unreferencedSince: old }).where(eq(schema.imageAssets.name, name)).run();
      saveDb();
      for (const expiredOnly of [true, false])
        assert.deepEqual(await removeImages([name], expiredOnly), { deleted: [], skipped: [name], failed: [] });
      assert.deepEqual(await fs.readFile(path.join(root, "public/uploads", name)), bytes);
      assert.equal(db.select().from(schema.projects).where(eq(schema.projects.title, "Alias")).get().coverImage, url);
    }
    await withImageContentWrite(async () => {
      db.delete(schema.projects).where(eq(schema.projects.title, "Alias")).run();
      saveDb();
    });
    assert.equal((await getImageLibrary()).find(image => image.name === name).status, "temporary");
    // An old cleanup candidate can be in use through a relative Markdown destination alone.
    for (const [kind, content] of [
      ["article", `![cover](<../uploads/sub dir/../${name}>)`],
      ["article", `![cover](<../uploads/sub\\ dir/../${name}>)`],
      ["note", `![cover](../uploads/sub&#32;dir/../${name})`],
      ["note", `![cover][ref]\n\n[ref]: <../uploads/sub dir/../${name}>`],
      ["article", `a " b <img src="../uploads/sub dir/../${name}" />`],
      ["note", `<img src={"../uploads/sub dir&num;/../${name}"} />`],
    ]) {
      const table = kind === "article" ? schema.articles : schema.notes;
      const row = { title: "Relative", content, status: "published", createdAt: old, updatedAt: old };
      if (kind === "article") db.insert(table).values({ ...row, slug: "relative" }).run();
      else db.insert(table).values({ ...row, path: [], tags: [] }).run();
      for (const expiredOnly of [true, false]) {
        db.update(schema.imageAssets).set({ lastUploadedAt: old, unreferencedSince: old }).where(eq(schema.imageAssets.name, name)).run();
        saveDb();
        assert.deepEqual(await removeImages([name], expiredOnly), { deleted: [], skipped: [name], failed: [] });
      }
      const asset = (await getImageLibrary()).find(image => image.name === name);
      assert.equal(asset.status, "used");
      assert.deepEqual(asset.references.map(r => r.kind), [kind]);
      assert.deepEqual(await fs.readFile(path.join(root, "public/uploads", name)), bytes);
      assert.equal(db.select().from(table).where(eq(table.title, "Relative")).get().content, content);
      db.delete(table).where(eq(table.title, "Relative")).run();
      saveDb();
    }
    for (const alias of ["/blog/uploads/&period;/" + name, "/blog/uploads/./" + name.replace(".", "\\.")]) {
      db.update(schema.imageAssets).set({ lastUploadedAt: old, unreferencedSince: old }).where(eq(schema.imageAssets.name, name)).run();
      db.insert(schema.notes).values({ title: "Alias note", content: "![a](" + alias + ")", path: ["Folder"],
        tags: [], status: "published", createdAt: old, updatedAt: old }).run();
      saveDb();
      for (const expiredOnly of [true, false])
        assert.deepEqual(await removeImages([name], expiredOnly), { deleted: [], skipped: [name], failed: [] });
      assert.deepEqual(await fs.readFile(path.join(root, "public/uploads", name)), bytes);
      db.delete(schema.notes).where(eq(schema.notes.title, "Alias note")).run();
      saveDb();
    }
    await retainImage(name); assert.equal((await getImageLibrary()).find(image => image.name === name).status, "temporary");
    db.update(schema.imageAssets).set({ lastUploadedAt: old, unreferencedSince: old }).where(eq(schema.imageAssets.name, name)).run(); saveDb();
    // A stale UI candidate cannot override a reference added before the cleanup request.
    await getImageLibrary();
    await withImageContentWrite(async () => {
      db.insert(schema.articles).values({ title: "New reference", slug: "new-reference", content: first.url, status: "published", createdAt: old, updatedAt: old }).run(); saveDb();
    });
    assert.deepEqual((await removeImages([name], true)).skipped, [name]);
    await withImageContentWrite(async () => { db.delete(schema.articles).where(eq(schema.articles.slug, "new-reference")).run(); saveDb(); });
    db.update(schema.imageAssets).set({ lastUploadedAt: old, unreferencedSince: old }).where(eq(schema.imageAssets.name, name)).run(); saveDb();
    const cleaned = await removeImages([name, "legacy.png"], true);
    assert.deepEqual(cleaned.deleted, [name]); assert.deepEqual(cleaned.skipped, ["legacy.png"]);
    await assert.rejects(fs.stat(path.join(root, "public/uploads", name)), { code: "ENOENT" });
    assert.deepEqual((await getImageLibrary()).map(image => image.name), ["legacy.png"]);
    await assert.rejects(removeImages(["../legacy.png"], false));

    // A previous MIME-only upload may have saved the same bytes under the wrong suffix.
    const mismatched = await storeImage(Buffer.from("legacy bytes"), ".jpg");
    assert.equal(mismatched.reused, false);
    assert.match(mismatched.url, /\.jpg$/);
    assert.equal(await fs.readFile(path.join(root, "public/uploads/legacy.png"), "utf8"), "legacy bytes");
    await fs.writeFile(path.join(root, "public/uploads/old.JPEG"), Buffer.from("another jpeg"));
    const sameFormat = await storeImage(Buffer.from("another jpeg"), ".jpg");
    assert.equal(sameFormat.reused, true);
    assert.equal(sameFormat.url, "/blog/uploads/old.JPEG");
    await t.test("partial upload and publish failures leave no public file and retries succeed", async t => {
      const dir = path.join(root, "public/uploads");
      const initial = await fs.readdir(dir);
      const bytes = Buffer.from("complete png for retry");
      const original = fs.writeFile;
      const partial = t.mock.method(fs, "writeFile", async (target, data) => {
        await original(target, data.subarray(0, 5));
        throw new Error("interrupted");
      });
      await assert.rejects(storeImage(bytes, ".png"), /interrupted/);
      partial.mock.restore();
      assert.deepEqual(await fs.readdir(dir), initial);
      const fail = t.mock.method(fs, "link", async () => { throw new Error("publish failed"); });
      await assert.rejects(storeImage(bytes, ".png"), /publish failed/);
      fail.mock.restore();
      assert.deepEqual(await fs.readdir(dir), initial);
      const saved = await storeImage(bytes, ".png");
      assert.deepEqual(await fs.readFile(path.join(dir, path.basename(saved.url))), bytes);
      assert.equal((await storeImage(bytes, ".png")).reused, true);
      const legacy = Buffer.from("upload previously interrupted");
      const occupied = createHash("sha256").update(legacy).digest("hex") + ".png";
      await fs.writeFile(path.join(dir, occupied), "partial");
      const retry = await storeImage(legacy, ".png");
      assert.notEqual(path.basename(retry.url), occupied);
      assert.deepEqual(await fs.readFile(path.join(dir, path.basename(retry.url))), legacy);
      assert.equal(await fs.readFile(path.join(dir, occupied), "utf8"), "partial");
      assert.equal((await storeImage(legacy, ".png")).url, retry.url);
      assert.ok(!(await fs.readdir(dir)).some(name => name.endsWith(".part")));
    });
  } finally {
    process.chdir(repo);
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    await fs.rm(root, { recursive: true, force: true });
  }
});
