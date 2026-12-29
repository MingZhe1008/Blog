import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import initSqlJs from "sql.js";

const repo = process.cwd();
const auth = "data:text/javascript,export const isAdminAuthenticated=async()=>globalThis.testAdmin";
const cache = "data:text/javascript,export const revalidatePath=(url)=>globalThis.testRefresh(url)";
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "@/lib/admin-auth") return next(auth, context);
  if (specifier === "next/cache") return next(cache, context);
  if (specifier.startsWith("@/lib/")) return next(pathToFileURL(path.join(repo, "src", specifier.slice(2) + ".ts")).href, context);
  if (specifier.startsWith("./") && context.parentURL?.includes("/src/lib/")) return next(specifier + ".ts", context);
  return next(specifier, context);
} });

const excerpt = { text: "摘录", source: "书名", enabled: true };
const note = { title: "笔记", path: ["资料"], content: "正文", status: "draft", tags: [] };
const project = { title: "项目", description: "简介", url: "/demo", sourceUrl: "", coverImage: "", tags: [], status: "开发中", published: false };

test("server actions and disk commits in an isolated database", async t => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "blog-save-"));
  assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
  t.after(async () => {
    process.chdir(repo);
    delete globalThis.testAdmin;
    delete globalThis.testRefresh;
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    await fsp.rm(root, { recursive: true, force: true });
  });
  await fsp.symlink(path.join(repo, "node_modules"), path.join(root, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  process.chdir(root);
  globalThis.testRefresh = () => {};
  const dbFile = path.join(root, "data/blog.db");
  const SQL = await initSqlJs();
  function diskTexts() {
    const snapshot = new SQL.Database(fs.readFileSync(dbFile));
    try {
      assert.equal(snapshot.exec("PRAGMA integrity_check")[0].values[0][0], "ok");
      return snapshot.exec("SELECT text FROM reading_excerpts ORDER BY id")[0]?.values.flat() ?? [];
    } finally { snapshot.close(); }
  }
  const { getDb } = await import("../src/lib/db.ts");
  const { getReadingExcerpts } = await import("../src/lib/reading-excerpts.ts");
  const { getNote, getNotes } = await import("../src/lib/notes.ts");
  const { getAdminProjects } = await import("../src/lib/projects.ts");
  const { getImageLibrary } = await import("../src/lib/image-library.ts");
  const { saveReadingExcerpt } = await import("../src/server-actions/reading-excerpts.ts");
  const { saveNote, moveNote, moveFolder, manageNoteTree } = await import("../src/server-actions/notes.ts");
  const { saveProject, deleteProject } = await import("../src/server-actions/projects.ts");
  const { createArticle, updateArticle } = await import("../src/server-actions/articles.ts");
  const { deleteUploadedImage, cleanupUnusedImages, listUploadedImages, retainUploadedImage } = await import("../src/server-actions/upload.ts");
  const { renderMarkdown } = await import("../src/server-actions/preview.ts");
  const article = { title: "标题", slug: "example", status: "published", excerpt: "", coverImage: "", tags: [], content: "1<2" };

  await t.test("authentication precedes parsing and all writes", async () => {
    globalThis.testAdmin = false;
    assert.deepEqual(await renderMarkdown("<Missing />"), { error: "unauthorized" });
    assert.equal((await saveNote(note)).error, "unauthorized");
    assert.equal((await moveNote(1, ["B"], ["A"])).error, "unauthorized");
    assert.equal((await moveFolder(["A"], ["B"], [])).error, "unauthorized");
    assert.equal((await manageNoteTree({ kind: "note", id: 1 }, "delete", "", [])).error, "unauthorized");
    assert.equal((await saveReadingExcerpt(excerpt)).error, "unauthorized");
    assert.equal((await createArticle(article)).error, "unauthorized");
    assert.equal((await deleteUploadedImage("photo.png")).error, "unauthorized");
    assert.equal((await cleanupUnusedImages(["photo.png"])).error, "unauthorized");
    assert.equal((await listUploadedImages()).error, "unauthorized");
    assert.equal((await retainUploadedImage("photo.png")).error, "unauthorized");
    assert.equal((await saveProject(project)).error, "unauthorized");
    assert.equal((await deleteProject(1, "fake")).error, "unauthorized");
    assert.equal(fs.existsSync(dbFile), false);
    globalThis.testAdmin = true;
    await assert.rejects(renderMarkdown(null), /Preview unavailable/);
    await assert.rejects(renderMarkdown("![a](a.png)", "notes"), /Preview unavailable/);
    assert.match(await renderMarkdown("![a](./a.png)", true), /src="\/blog\/notes\/a.png"/);
    assert.equal((await deleteUploadedImage(["photo.png"])).error, "invalidSelection");
    assert.equal((await cleanupUnusedImages([null])).error, "invalidSelection");
    for (const invalid of ["", "../photo.png", "photo.txt"]) {
      assert.equal((await deleteUploadedImage(invalid)).error, "invalidSelection");
      assert.equal((await retainUploadedImage(invalid)).error, "invalidSelection");
    }
    for (const invalid of [[], new Array(1), ["valid.png", "../photo.png"], Array(201).fill("photo.png")])
      assert.equal((await cleanupUnusedImages(invalid)).error, "invalidSelection");
    assert.equal(fs.existsSync(dbFile), false);
  });

  await t.test("reject non-round-trippable text before creating a database or rendering", async () => {
    for (const value of ["甲\0乙", "\0", "前\uD800后", "尾\uDC00"]) {
      for (const [field, run] of [
        ["content", () => createArticle({ ...article, content: value })],
        ["excerpt", () => createArticle({ ...article, excerpt: value })],
        ["content", () => saveNote({ ...note, content: value, status: "published" })],
        ["path", () => saveNote({ ...note, path: [value] })],
        ["tags", () => saveNote({ ...note, tags: [value] })],
        ["description", () => saveProject({ ...project, description: value })],
        ["text", () => saveReadingExcerpt({ ...excerpt, text: value })],
        ["source", () => saveReadingExcerpt({ ...excerpt, source: value })],
      ]) {
        const result = await run();
        assert.ok(result.error && !result.success && !result.id && !result.row);
        assert.equal(result.field, field);
        assert.equal(result.reason, "invalidText");
      }
      assert.equal(fs.existsSync(dbFile), false);
    }
  });

  await getDb();
  await t.test("refreshing the library invalidates the previous menu snapshot before returning", async () => {
    const routes = [];
    globalThis.testRefresh = url => routes.push(url);
    try {
      assert.deepEqual(await listUploadedImages(), []);
      assert.deepEqual(routes, ["/admin/images", "/blog/admin/images"]);
      globalThis.testRefresh = () => { throw new Error("private refresh details"); };
      await assert.rejects(listUploadedImages(), { message: "Image library refresh unavailable" });
    } finally {
      globalThis.testRefresh = () => {};
    }
  });
  await t.test("a second application process cannot take an independent snapshot for writing", () => {
    const entry = pathToFileURL(path.join(repo, "src/lib/db.ts")).href;
    const before = fs.readFileSync(dbFile);
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", [
      'import { registerHooks } from "node:module";',
      'registerHooks({resolve(id, ctx, next) {return next(id.startsWith("./") && ctx.parentURL?.includes("/src/lib/") ? id + ".ts" : id, ctx);}});',
      'const {getDb}=await import(' + JSON.stringify(entry) + ');',
      'try { await getDb(); process.exitCode = 10; }',
      'catch (error) { if (error.reason !== "databaseBusy") throw error; }',
    ].join("\n")], { cwd: root, encoding: "utf8", timeout: 15000 });
    assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(fs.readFileSync(dbFile), before);
  });
  const expected = [];
  for (const method of ["writeFileSync", "fsyncSync", "renameSync"]) {
    await t.test(method + " failure rolls back memory and disk before the next save", async t => {
      const last = fs.readFileSync(dbFile);
      const original = fs[method];
      const mock = t.mock.method(fs, method, (...args) => {
        if (method === "writeFileSync") original(args[0], args[1].subarray(0, 24));
        throw new Error("private filesystem details");
      });
      const failed = await saveReadingExcerpt({ ...excerpt, text: "不应保存" });
      mock.mock.restore();
      assert.equal(failed.error, "operationFailed");
      assert.equal(failed.reason, "databaseUnavailable");
      assert.doesNotMatch(JSON.stringify(failed), /private|filesystem|stack|SQL|blog\.db/);
      assert.deepEqual(fs.readFileSync(dbFile), last);
      assert.deepEqual(fs.readdirSync(path.dirname(dbFile)), ["blog.db"]);
      assert.deepEqual((await getReadingExcerpts()).map(row => row.text).reverse(), expected);
      assert.deepEqual(diskTexts(), expected);
      assert.ok((await saveReadingExcerpt({ ...excerpt, text: method })).id);
      expected.push(method);
      assert.deepEqual(diskTexts(), expected);
    });
  }

  await t.test("refresh failures preserve committed IDs and still attempt the other routes", async () => {
    const routes = [];
    globalThis.testRefresh = url => {
      routes.push(url);
      if (!url.startsWith("/blog")) throw new Error("internal refresh exception");
    };
    try {
      const saved = await saveReadingExcerpt(excerpt);
      assert.deepEqual(saved, { id: 4, refreshPending: true });
      assert.deepEqual(diskTexts(), [...expected, excerpt.text]);
      assert.ok(routes.includes("/blog/admin/excerpts"));
      const a = await createArticle(article);
      assert.ok(a.row.id && a.refreshPending && !a.error);
      assert.ok(routes.includes("/blog/articles/example"));
      const n = await saveNote({ ...note, content: "第一行<br>第二行", status: "published" });
      assert.ok(n.id && n.refreshPending && !n.error);
      assert.equal((await getNote(n.id)).content, "第一行<br>第二行");
      const p = await saveProject(project);
      assert.ok(p.id && p.success && p.refreshPending && !p.error);
      assert.equal((await getAdminProjects()).filter(row => row.id === p.id).length, 1);
    } finally {
      globalThis.testRefresh = () => {};
    }
  });

  await t.test("long encoded paths are saved without silently skipping the refresh warning", async () => {
    const routes = [];
    globalThis.testRefresh = url => routes.push(url);
    try {
      const slug = "长".repeat(120);
      const saved = await createArticle({ ...article, slug });
      assert.equal(saved.row.slug, slug);
      assert.equal(saved.refreshPending, true);
      assert.ok(routes.includes("/blog/admin") && routes.includes("/articles"));
      assert.ok(routes.every(url => url.length <= 1024));
    } finally {
      globalThis.testRefresh = () => {};
    }
  });

  await t.test("image I/O failures block dependent publication but not a text-only save", async t => {
    const before = await getNotes(false);
    const read = t.mock.method(fsp, "readdir", async () => { throw new Error("private file list"); });
    const file = t.mock.method(fsp, "lstat", async () => { throw new Error("private file details"); });
    const failed = await saveNote({ ...note, content: "![图](/uploads/missing.png)", status: "published" });
    assert.equal(failed.error, "saveFailed");
    assert.equal(failed.reason, "imageStorage");
    assert.doesNotMatch(JSON.stringify(failed), /private|details|stack/);
    assert.deepEqual(await getNotes(false), before);
    const committed = await saveNote(note);
    assert.equal(file.mock.callCount(), 1);
    assert.equal(read.mock.callCount(), 0);
    read.mock.restore();
    file.mock.restore();
    const stored = await getNote(before[0].id + 1);
    assert.deepEqual(committed, { id: stored.id, updatedAt: stored.updatedAt });
    assert.equal((await getNotes(false)).length, before.length + 1);
    assert.equal((await getNote(committed.id)).content, note.content);
    await getImageLibrary();
  });

  await t.test("one atomic commit for a project and its image index, including rollback on failure", async t => {
    await fsp.writeFile(path.join(root, "public/uploads/alias.png"), "file");
    await getImageLibrary();
    const before = fs.readFileSync(dbFile);
    const initial = await getAdminProjects();
    const input = { ...project, coverImage: "/blog/uploads/./alias.png" };
    const fail = t.mock.method(fs, "renameSync", () => { throw new Error("image metadata write failed"); });
    const rejected = await saveProject(input);
    fail.mock.restore();
    assert.equal(rejected.reason, "databaseUnavailable");
    assert.deepEqual(fs.readFileSync(dbFile), before);
    assert.deepEqual(await getAdminProjects(), initial);
    const mock = t.mock.method(fs, "renameSync");
    const saved = await saveProject(input);
    assert.equal(mock.mock.callCount(), 1);
    mock.mock.restore();
    assert.ok(saved.id && !saved.refreshPending && saved.success);
    assert.equal((await getAdminProjects()).find(row => row.id === saved.id).coverImage, input.coverImage);
    const snapshot = new SQL.Database(fs.readFileSync(dbFile));
    try {
      assert.equal(snapshot.exec("SELECT unreferenced_since FROM image_assets WHERE name='alias.png'")[0].values[0][0], null);
    } finally { snapshot.close(); }
    assert.equal((await getImageLibrary())[0].status, "used");
  });

  await t.test("stale saves and project deletion cannot undo a move or a visibility change", async () => {
    const old = (await getNotes(false))[0];
    const before = fs.readFileSync(dbFile);
    assert.deepEqual(await moveNote(old.id, old.path.map(part => " " + part + " "), old.path), { success: true });
    assert.deepEqual(await moveNote(old.id, old.path, ["陈旧路径"]), { error: "conflict" });
    assert.equal((await getNote(old.id)).updatedAt, old.updatedAt);
    assert.deepEqual(fs.readFileSync(dbFile), before);
    await saveNote({ ...note, path: ["目标"] });
    assert.ok((await moveNote(old.id, ["目标"], old.path)).success);
    assert.deepEqual(await saveNote({ ...old, content: "第二个窗口" }), { error: "conflict" });
    assert.deepEqual((await getNote(old.id)).path, ["目标"]);
    const item = (await getAdminProjects())[0];
    assert.ok((await saveProject({ ...item, published: true })).success);
    assert.equal((await saveProject(item)).error, "conflict");
    assert.equal((await deleteProject(item.id, item.version)).error, "conflict");
    assert.equal((await getAdminProjects())[0].published, true);
    const entry = (await getReadingExcerpts())[0];
    assert.equal((await saveReadingExcerpt({ ...entry, enabled: false })).id, entry.id);
    assert.deepEqual(await saveReadingExcerpt(entry), { error: "conflict" });
    assert.equal((await getReadingExcerpts(false))[0].enabled, false);
  });

  await t.test("tree conflicts distinguish stale edits from duplicate folders without writing", async () => {
    const folder = { kind: "folder", path: ["版本测试"] };
    const first = await saveNote({ ...note, path: folder.path });
    const target = { kind: "note", id: first.id };
    const before = await getNote(first.id);
    assert.equal((await saveNote({ ...before, content: "另一窗口已保存" })).id, first.id);
    const current = await getNote(first.id);
    const nested = await saveNote({ ...note, path: [...folder.path, "子目录"] });
    const child = await getNote(nested.id);
    const snapshot = fs.readFileSync(dbFile);
    for (const operation of ["rename", "delete"]) {
      assert.deepEqual(await manageNoteTree(target, operation, "改名", [before]), { error: "conflict" });
      assert.deepEqual(await manageNoteTree(folder, operation, "改名", [before, child]), { error: "conflict" });
      assert.deepEqual(await manageNoteTree(folder, operation, "改名", [current]), { error: "conflict" });
    }
    assert.deepEqual(await moveNote(first.id, ["目标"], ["旧目录"]), { error: "conflict" });
    assert.deepEqual(await moveFolder(folder.path, ["目标"], [current]), { error: "conflict" });
    assert.deepEqual(await manageNoteTree(folder, "rename", "目标", [current, child]), { error: "duplicateFolder" });
    const invalid = await manageNoteTree(folder, "rename", "", [current, child]);
    assert.equal(invalid.error, "operationFailed");
    assert.equal(invalid.field, "name");
    assert.equal(invalid.reason, "required");
    assert.deepEqual(fs.readFileSync(dbFile), snapshot);
    assert.deepEqual(await getNote(first.id), current);
    assert.deepEqual(await getNote(nested.id), child);
    assert.ok((await manageNoteTree(target, "rename", "新标题", [current])).success);
    const renamed = await getNote(first.id);
    assert.equal(renamed.title, "新标题");
    assert.ok((await manageNoteTree(folder, "delete", "", [renamed, child])).success);
    assert.equal(await getNote(first.id), undefined);
    assert.equal(await getNote(nested.id), undefined);
  });

  await t.test("invalid markup never overwrites published content and can still be saved as a draft", async () => {
    const content = "正常内容\n\n<Unknown />";
    const error = { error: "syntax", line: 3 };
    assert.deepEqual(await renderMarkdown(content), { line: 3 });
    assert.deepEqual(await createArticle({ ...article, content }), error);
    assert.ok((await createArticle({ ...article, content, status: "draft" })).row.id);
    const current = (await getNotes())[0];
    const original = await getNote(current.id);
    assert.deepEqual(await saveNote({ ...original, content }), error);
    assert.deepEqual(await getNote(current.id), original);
    const draft = await saveNote({ ...note, content });
    assert.equal((await getNote(draft.id)).content, content);
  });

  await t.test("successive saves use the committed version, never the version from another editor", async () => {
    const before = (await getNotes(false)).length;
    const first = await saveNote(note);
    assert.equal(first.updatedAt, (await getNote(first.id)).updatedAt);
    const second = await saveNote({ ...note, ...first, content: "草稿二" });
    assert.equal(second.id, first.id);
    assert.notEqual(second.updatedAt, first.updatedAt);
    assert.equal(second.updatedAt, (await getNote(first.id)).updatedAt);
    const changes = ["版本一", "版本二"];
    const concurrent = await Promise.all(changes.map(content =>
      saveNote({ ...note, ...second, content })));
    assert.equal(concurrent.filter(result => result.error === "conflict").length, 1);
    const winner = concurrent.find(result => result.id);
    assert.equal(winner.updatedAt, (await getNote(first.id)).updatedAt);
    assert.deepEqual(await saveNote({ ...note, ...first }), { error: "conflict" });
    assert.deepEqual(await saveNote({ ...note, id: first.id }), { error: "conflict" });
    assert.equal((await getNotes(false)).length, before + 1);
    const snapshot = new SQL.Database(fs.readFileSync(dbFile));
    try {
      const stored = snapshot.exec("SELECT content, updated_at FROM notes WHERE id = ?", [first.id]);
      assert.deepEqual(stored[0].values, [[changes[concurrent.indexOf(winner)], winner.updatedAt]]);
    } finally { snapshot.close(); }

    const draft = { ...article, status: "draft", slug: "untitled" };
    const a = await createArticle(draft);
    const b = await createArticle(draft);
    assert.notEqual(a.row.slug, b.row.slug);
    const saved = await updateArticle(b.row, { ...draft, slug: b.row.slug, content: "续写" });
    assert.equal(saved.row.id, b.row.id);
    assert.equal(saved.row.slug, b.row.slug);
    assert.notEqual(saved.row.updatedAt, b.row.updatedAt);
    assert.deepEqual(await updateArticle(b.row, draft), { error: "conflict" });
  });

  await t.test("deletion and publication are serialized, including references, MDX, and covers", async () => {
    const image = path.join(root, "public/uploads/late.png");
    fs.writeFileSync(image, "image");
    const markdown = "![图][img]\n\n[img]: ../uploads/late.png?x=1";
    const deletion = deleteUploadedImage("late.png");
    const late = saveNote({ ...note, content: markdown, status: "published" });
    assert.equal((await deletion).success, true);
    assert.equal((await late).reason, "missingImage");
    const coverImage = "/blog/uploads/late.png";
    const before = fs.readFileSync(dbFile);
    for (const content of [
      markdown, ' <img src={"/uploads/late.png"} />', "![图](/blog/uploads/%6cate.png#f)",
      "![图](https://www.lyy12.cn/blog/uploads/late.png)", "![图](/uploads/folder/../late.png)",
    ]) {
      const result = await createArticle({ ...article, content });
      assert.equal(result.field, "content");
      assert.equal(result.reason, "missingImage");
    }
    for (const failed of [await createArticle({ ...article, coverImage }), await saveProject({ ...project, coverImage, published: true })]) {
      assert.equal(failed.field, "coverImage");
      assert.equal(failed.reason, "missingImage");
    }
    assert.deepEqual(fs.readFileSync(dbFile), before);
    const example = "~~~md\n![图](/uploads/example.png)\n~~~\n\n![外部](https://example.test/uploads/picture.png)";
    assert.ok((await createArticle({ ...article, content: example })).row);
    for (const src of ["https://www.lyy12.cn/uploads/logo.png", "../../uploads/logo.png",
      "https://www.lyy12.cn:8443/blog/uploads/logo.png"]) {
      assert.ok((await createArticle({ ...article, content: "![其他站点](" + src + ")" })).row);
    }
    const draft = await saveNote({ ...note, content: markdown });
    assert.equal((await getNote(draft.id)).content, markdown);
    assert.equal((await saveNote({ ...note, ...draft, content: markdown, status: "published" })).reason, "missingImage");
    assert.equal((await getNote(draft.id)).status, "draft");
    fs.writeFileSync(image, "restored");
    assert.ok((await saveNote({ ...note, ...draft, content: markdown, status: "published" })).id);
    assert.equal((await deleteUploadedImage("late.png")).error, "imageProtected");
  });

  await t.test("cleanup reports filesystem failures separately and leaves failed files available to retry", async t => {
    const { schema, saveDb } = await import("../src/lib/db.ts");
    const db = await getDb();
    const old = new Date(Date.now() - 10 * 86400000).toISOString();
    const image = name => path.join(root, "public/uploads", name);
    const names = ["keep.png", "gone.png", "remove.png", "cover.png"];
    for (const name of names) {
      fs.writeFileSync(image(name), name);
      db.insert(schema.imageAssets).values({ name, createdAt: old, lastUploadedAt: old, unreferencedSince: old }).run();
    }
    saveDb();
    const coverImage = "/blog/uploads/sub dir/../cover.png";
    const added = await createArticle({ ...article, slug: "has-cover", coverImage });
    assert.ok(added.row);
    assert.equal((await deleteUploadedImage("cover.png")).error, "imageProtected");
    assert.equal((await retainUploadedImage("missing.png")).error, "imageUnavailable");
    const unlink = fsp.unlink;
    const failure = t.mock.method(fsp, "unlink", async file => {
      if (file === image("keep.png")) throw Object.assign(new Error("private storage path"), { code: "EIO" });
      if (file === image("gone.png")) await unlink(file); // removed between scan and deletion
      return unlink(file);
    });
    const single = await deleteUploadedImage("keep.png");
    assert.equal(single.error, "deleteFailed");
    assert.doesNotMatch(single.error, /正在使用|private|EIO/);
    const mixed = await cleanupUnusedImages([...names, "keep.png", "missing.png"]);
    assert.deepEqual(mixed, {
      deleted: ["remove.png"], skipped: ["gone.png", "cover.png", "missing.png"], failed: ["keep.png"],
    });
    assert.equal(fs.existsSync(image("remove.png")), false);
    assert.equal(fs.readFileSync(image("keep.png"), "utf8"), "keep.png");
    assert.equal(fs.readFileSync(image("cover.png"), "utf8"), "cover.png");
    assert.equal((await getImageLibrary()).find(i => i.name === "keep.png").status, "unused");
    failure.mock.restore();
    assert.deepEqual(await cleanupUnusedImages(["keep.png"]), { deleted: ["keep.png"], skipped: [], failed: [] });
    assert.equal(fs.existsSync(image("keep.png")), false);
  });

  await t.test("a failed index write after unlink does not misreport the deleted file", async t => {
    const name = "index-check.png";
    const file = path.join(root, "public/uploads", name);
    fs.writeFileSync(file, name);
    assert.ok((await getImageLibrary()).some(i => i.name === name));
    const rename = t.mock.method(fs, "renameSync", () => { throw new Error("private storage path"); });
    const result = await deleteUploadedImage(name);
    rename.mock.restore();
    assert.deepEqual(result, { success: true, refreshPending: true });
    assert.equal(fs.existsSync(file), false);
    assert.ok(!(await getImageLibrary()).some(i => i.name === name));
    const snapshot = new SQL.Database(fs.readFileSync(dbFile));
    try {
      assert.deepEqual(snapshot.exec("SELECT name FROM image_assets WHERE name = ?", [name]), []);
    } finally { snapshot.close(); }
  });

  await t.test("batch cleanup keeps actual deletions and skips when the index commit fails", async t => {
    const { schema, saveDb } = await import("../src/lib/db.ts");
    const db = await getDb();
    const old = new Date(Date.now() - 10 * 86400000).toISOString();
    const name = "batch-index.png";
    const file = path.join(root, "public/uploads", name);
    fs.writeFileSync(file, name);
    db.insert(schema.imageAssets).values({ name, createdAt: old, lastUploadedAt: old, unreferencedSince: old }).run();
    saveDb();
    const rename = t.mock.method(fs, "renameSync", () => { throw new Error("private storage path"); });
    const result = await cleanupUnusedImages([name, "late.png", "absent.png", name]);
    rename.mock.restore();
    assert.deepEqual(result, { deleted: [name], skipped: ["late.png", "absent.png"], failed: [], refreshPending: true });
    assert.equal(fs.existsSync(file), false);
    assert.ok(!(await getImageLibrary()).some(i => i.name === name));
  });

  await t.test("field errors, storage failures and stale snapshots are distinguishable and safe", async t => {
    const before = fs.readFileSync(dbFile);
    for (const [action, field, reason] of [
      [() => saveNote({ ...note, path: [] }), "path", "required"],
      [() => saveProject({ ...project, url: "wrong" }), "url", "invalid"],
      [() => saveProject({ ...project, description: " " }), "description", "required"],
      [() => createArticle({ ...article, title: " " }), "title", "required"],
      [() => saveReadingExcerpt({ ...excerpt, text: "a".repeat(2001) }), "text", "tooLong"],
      [() => moveFolder(["目录"], [], [null]), "expected", "invalid"],
      [() => manageNoteTree({ kind: "note", id: 1 }, "rename", "甲\0乙", []), "name", "invalidText"],
    ]) {
      const result = await action();
      assert.ok(result.error && result.message && !result.success);
      assert.equal(result.field, field);
      assert.equal(result.reason, reason);
    }
    const privateMessage = "SQL /private/path unauthorized details";
    const lstat = t.mock.method(fsp, "lstat", async () => { throw new Error(privateMessage); });
    const imageFailure = await saveProject({ ...project, coverImage: "/blog/uploads/late.png", published: true });
    lstat.mock.restore();
    assert.equal(imageFailure.reason, "imageStorage");
    assert.match(imageFailure.error, /图片存储/);
    const fail = t.mock.method(fs, "renameSync", () => { throw new Error(privateMessage); });
    const failures = [await saveProject(project), await saveNote(note), await createArticle(article)];
    fail.mock.restore();
    assert.match(failures[0].error, /数据存储/);
    for (const failure of failures) {
      assert.equal(failure.reason, "databaseUnavailable");
      assert.ok(failure.error && !failure.field && !failure.success);
    }
    assert.doesNotMatch(JSON.stringify([...failures, imageFailure]), /SQL|private|unauthorized|标题|stack/);
    assert.deepEqual(fs.readFileSync(dbFile), before);
  });

  await t.test("a file shared by drafts stays protected, including removal of the last reference by folder deletion", async () => {
    const { schema, saveDb } = await import("../src/lib/db.ts");
    const db = await getDb();
    const old = new Date(Date.now() - 10 * 86400000).toISOString();
    const name = "shared.png";
    fs.writeFileSync(path.join(root, "public/uploads", name), name);
    db.insert(schema.imageAssets).values({ name, createdAt: old, lastUploadedAt: old, unreferencedSince: old }).run();
    saveDb();
    const folder = { kind: "folder", path: ["共享图片"] };
    const content = "![图](../uploads/shared.png)";
    const first = await saveNote({ ...note, content, path: folder.path });
    const second = await saveNote({ ...note, content, path: [...folder.path, "子目录"] });
    const asset = () => db.select().from(schema.imageAssets).all().find(a => a.name === name);
    assert.equal(asset().unreferencedSince, null);
    assert.ok((await saveNote({ ...note, ...first, path: folder.path, content: "已去除" })).id);
    assert.equal((await deleteUploadedImage(name)).error, "imageProtected");
    const rows = (await getNotes(false)).filter(n => [first.id, second.id].includes(n.id));
    const start = Date.now();
    assert.equal((await manageNoteTree(folder, "delete", "", rows)).success, true);
    const unreferenced = Date.parse(asset().unreferencedSince);
    assert.ok(unreferenced >= start && unreferenced <= Date.now());
    const image = (await getImageLibrary()).find(i => i.name === name);
    assert.equal(image.status, "temporary");
    assert.equal(Date.parse(image.cleanupAfter), unreferenced + 7 * 86400000);
    assert.deepEqual((await cleanupUnusedImages([name])).skipped, [name]);
  });

  for (const batch of [false, true]) {
    await t.test("an external restore adding a new reference blocks " + (batch ? "batch" : "single") + " deletion", async () => {
      const { schema, saveDb } = await import("../src/lib/db.ts");
      const db = await getDb();
      const old = new Date(Date.now() - 10 * 86400000).toISOString();
      const name = batch ? "restore-batch.png" : "restore-single.png";
      const file = path.join(root, "public/uploads", name);
      fs.writeFileSync(file, "protected");
      db.insert(schema.imageAssets).values({ name, createdAt: old, lastUploadedAt: old, unreferencedSince: old }).run();
      saveDb();
      assert.equal((await getImageLibrary()).find(asset => asset.name === name).status, "unused");
      const other = new SQL.Database(fs.readFileSync(dbFile));
      other.run("INSERT INTO notes (title, content, created_at, updated_at) VALUES (?, ?, ?, ?)",
        ["已恢复", "![图](/uploads/" + name + ")", old, old]);
      const newer = Buffer.from(other.export());
      other.close();
      fs.writeFileSync(dbFile, newer);
      const result = batch ? await cleanupUnusedImages([name]) : await deleteUploadedImage(name);
      assert.equal(result.reason, "databaseChanged");
      assert.deepEqual(fs.readFileSync(dbFile), newer);
      assert.equal(fs.readFileSync(file, "utf8"), "protected");
      assert.equal((await getImageLibrary()).find(asset => asset.name === name).status, "used");
      assert.equal((await deleteUploadedImage(name)).error, "imageProtected");
    });
  }

  await t.test("a 223-image library costs zero directory scans for a text save and only one stat per published reference", async t => {
    const dir = path.join(root, "public/uploads");
    const count = fs.readdirSync(dir).length;
    for (let i = count; i < 223; i++) fs.writeFileSync(path.join(dir, "scale-" + i + ".png"), "image");
    assert.equal(fs.readdirSync(dir).length, 223);
    const reads = ["readdir", "stat", "lstat"].map(method => t.mock.method(fsp, method));
    const writes = t.mock.method(fs, "renameSync");
    const db = await getDb();
    const selects = t.mock.method(db, "select");
    const first = await saveNote({ ...note, content: "😀 只写正文" });
    assert.ok(first.id);
    assert.equal(selects.mock.callCount(), 0);
    assert.equal(writes.mock.callCount(), 1);
    assert.deepEqual(reads.map(read => read.mock.callCount()), [0, 0, 0]);
    const content = "![图](/uploads/scale-222.png)\n\n![同图](../uploads/scale-222.png?size=2)";
    const second = await saveNote({ ...note, ...first, content, status: "published" });
    assert.equal(second.id, first.id);
    assert.equal(writes.mock.callCount(), 2);
    assert.deepEqual(reads.map(read => read.mock.callCount()), [0, 0, 1]);
    assert.equal(selects.mock.callCount(), 1);
    assert.deepEqual(Object.keys(selects.mock.calls[0].arguments[0]), ["content"]);
    assert.ok((await moveNote(first.id, note.path, note.path)).success);
    assert.equal(writes.mock.callCount(), 2);
    assert.deepEqual(reads.map(read => read.mock.callCount()), [0, 0, 1]);
  });

  await t.test("an external restore is never overwritten by the process's cached copy", async () => {
    await getDb(); // The preceding rollback intentionally invalidated the shared snapshot.
    const other = new SQL.Database(fs.readFileSync(dbFile));
    other.run("INSERT INTO reading_excerpts (text, source, updated_at) VALUES ('来自外部恢复','书名','2025-01-01')");
    const replacement = Buffer.from(other.export());
    other.close();
    fs.writeFileSync(dbFile, replacement);
    const failed = await saveReadingExcerpt({ ...excerpt, text: "旧快照" });
    assert.equal(failed.error, "operationFailed");
    assert.equal(failed.reason, "databaseChanged");
    assert.deepEqual(fs.readFileSync(dbFile), replacement);
    assert.equal((await getReadingExcerpts())[0].text, "来自外部恢复");
    assert.ok((await saveReadingExcerpt({ ...excerpt, text: "恢复后新增" })).id);
    assert.deepEqual(diskTexts().slice(-2), ["来自外部恢复", "恢复后新增"]);
  });

  await t.test("losing a previously opened database does not silently bootstrap an empty replacement", async () => {
    const before = fs.readFileSync(dbFile);
    const backup = dbFile + ".test-copy";
    for (const empty of [false, true]) {
      await getDb();
      fs.renameSync(dbFile, backup);
      try {
        if (empty) fs.writeFileSync(dbFile, Buffer.alloc(0));
        assert.equal((await saveReadingExcerpt(excerpt)).reason, "databaseChanged");
        for (let i = 0; i < 2; i++) {
          await assert.rejects(getDb(), error => error.reason === "databaseUnavailable");
          assert.equal(fs.existsSync(dbFile), empty);
          if (empty) assert.equal(fs.statSync(dbFile).size, 0);
        }
      } finally {
        fs.renameSync(backup, dbFile);
      }
      assert.equal((await getReadingExcerpts())[0].text, "恢复后新增");
      assert.deepEqual(fs.readFileSync(dbFile), before);
    }
  });
});
