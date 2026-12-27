const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const sharp = require("sharp");
const { renderToStaticMarkup } = require("react-dom/server");
const { drizzle } = require("drizzle-orm/sql-js");
const initSqlJs = require("sql.js");

function load(file, overrides = {}) {
  const name = path.resolve(__dirname, "../src", file);
  const mod = new Module(name, module);
  mod.filename = name;
  mod.paths = Module._nodeModulePaths(path.dirname(name));
  const original = mod.require.bind(mod);
  mod.require = id => Object.hasOwn(overrides, id) ? overrides[id] : original(id);
  mod._compile(ts.transpileModule(fs.readFileSync(name, "utf8"), {
    fileName: name,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, name);
  return mod.exports;
}

test("signed-out editor actions stop with a session error while page visits still redirect", async () => {
  const { NextRequest } = require("next/server");
  const session = load("lib/admin-session.ts");
  const { middleware } = load("middleware.ts", {
    "@/lib/admin-session": session, "@/lib/site-paths": load("lib/site-paths.ts"),
  });
  for (const route of ["/admin/editor/3", "/admin/notes/new"]) {
    const url = "https://example.test" + route;
    const redirect = await middleware(new NextRequest(url));
    assert.equal(redirect.status, 307);
    const login = new URL(redirect.headers.get("location"));
    assert.equal(login.pathname, "/blog/admin-login");
    assert.equal(login.searchParams.get("next"), "/blog" + route);

    const action = await middleware(new NextRequest(url, { method: "POST", headers: { "next-action": "save" } }));
    assert.equal(action.status, 401);
    assert.equal(action.headers.has("location"), false);
    assert.equal(action.headers.get("cache-control"), "no-store");
    assert.equal(action.headers.get("content-type"), "text/plain");
    assert.equal(session.isSessionExpired(new Error(await action.text())), true);
  }
  assert.equal(session.isSessionExpired(new Error("Network unavailable")), false);
});

test("nested note folders use the same order even with an English system default", t => {
  const index = load("lib/note-index.ts");
  const { NotesTree } = load("components/notes-tree.tsx", {
    "@/lib/note-index": index, "next-intl": { useLocale: () => "en" },
    "lucide-react": { LayoutGrid: () => null, Folder: () => null, FolderOpen: () => null, ChevronRight: () => null },
  });
  const compare = String.prototype.localeCompare;
  t.mock.method(String.prototype, "localeCompare", function (other, locale = "en-US") {
    return compare.call(this, other, locale);
  });
  const notes = ["Tools", "笔记", "安装"].map((title, id) => ({ id, title, path: ["Root", title], tags: [] }));
  const { root } = index.noteIndex(notes, { query: "", folder: [], high: false, order: "directory" });
  const html = renderToStaticMarkup(NotesTree({ root, selected: [], expanded: new Set(['["Root"]']) }));
  assert.deepEqual([...html.matchAll(/<span\b[^>]*>(.*?)<\/span>/g)].map(m => m[1]), ["Root", "安装", "笔记", "Tools"]);
});

test("note index reconciles keyword, frequency and complete path segments with counts", () => {
  const { noteIndex, updatedDay } = load("lib/note-index.ts");
  const notes = [
    { id: 3, title: "Intro", path: ["面试", "Spring Boot"], tags: ["高频"] },
    { id: 2, title: "同名", path: ["面试", "Spring"], tags: ["高频", "IoC"] },
    { id: 1, title: "同名", path: ["面试", "Spring"], tags: ["IoC"] },
    { id: 4, title: "入口", path: ["面试 / Spring"], tags: ["IoC"] },
  ];
  const all = { query: "", high: false, folder: [], order: "directory" };
  const match = noteIndex(notes, { ...all, query: "  sPRING  面试 ", high: true, folder: ["面试", "Spring"] });
  assert.deepEqual(match.rows.map(n => n.id), [2]);
  assert.equal(match.root.count, 2);
  assert.equal(match.root.folders.get("面试").folders.get("Spring Boot").count, 1);
  assert.equal(match.root.folders.get("面试 / Spring").count, 0);
  assert.equal(noteIndex(notes, { ...all, query: "ioc" }).rows.length, 3);
  assert.equal(noteIndex(notes, { ...all, query: "missing" }).groups.size, 0);
  assert.equal(noteIndex([], all).rows.length, 0);
  assert.deepEqual(noteIndex(notes, { ...all, order: "updated" }).rows, notes);
  assert.deepEqual(noteIndex(notes, { ...all, order: "title" }).rows.filter(n => n.title === "同名").map(n => n.id), [1, 2]);
  assert.deepEqual(notes.map(n => n.id), [3, 2, 1, 4]);
  assert.equal(updatedDay("2026-11-02T16:30:00Z"), "2026.11.03");
});

test("removed notes prompt a directory refresh without treating a server failure as removal", async t => {
  const { NoteChanged, readDesktopNote } = load("components/read-desktop-note.tsx", {
    "@/lib/site-paths": { sitePath: path => "/blog" + path }, "./note-meta": { NoteMeta: () => null },
  });
  const { signal } = new AbortController();
  let status = 404;
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, "/blog/notes/9");
    return new Response("untrusted", { status });
  });
  for (status of [404, 410]) {
    await assert.rejects(readDesktopNote({ id: 9 }, signal), NoteChanged);
  }
  status = 500;
  await assert.rejects(readDesktopNote({ id: 9 }, signal), error =>
    !(error instanceof NoteChanged) && error.message === "Note unavailable");
});

test("project covers open a preview and only the separate source link navigates", () => {
  const { ProjectsView } = load("app/(main)/projects/projects-view.tsx", {
    "./projects.css": {},
    "lucide-react": new Proxy({}, { get: () => "svg" }),
    "@/lib/site-paths": load("lib/site-paths.ts"),
    "next-intl": { useTranslations: () => (key, values) => values ? key + values.count : key },
  });
  const first = {
    id: 1, title: "Example", description: "Description", coverImage: "/uploads/p.webp",
    sourceUrl: "/articles", tags: ["CSS", "JS", "A", "B", "C"], status: "开发中",
  };
  const render = projects => renderToStaticMarkup(ProjectsView({ projects }));
  const single = render([first]);
  assert.match(single, /<button[^>]*aria-haspopup="dialog"[^>]*>\s*<img[^>]+src="\/blog\/uploads\/p.webp"/);
  assert.match(single, /href="\/blog\/articles" target="_blank" rel="noopener noreferrer"/);
  assert.equal(single.match(/<a /g).length, 1);
  assert.match(single, /developing/);
  assert.match(single, /moreTags1/);
  assert.equal(single.match(/<li>/g).length, 4);
  const other = { ...first, id: 2, status: "Beta", tags: [], coverImage: "", sourceUrl: "" };
  assert.doesNotMatch(render([other]), /<a |<img |<ul|<button/);
  const pair = render([first, other]);
  assert.match(pair, /count2/);
  assert.match(pair, />Beta</);
  assert.equal(pair.match(/<article /g).length, 2);
  assert.match(render([]), /<p>empty<\/p>/);
});

test("public project props only contain displayed fields, while admin projects retain addresses and drafts", async t => {
  const SQL = await initSqlJs();
  const database = new SQL.Database();
  t.after(() => database.close());
  const source = fs.readFileSync(path.resolve(__dirname, "../src/lib/db.ts"), "utf8");
  database.run(source.match(/CREATE TABLE IF NOT EXISTS projects[\s\S]*?\n  \)/)[0]);
  database.run(`INSERT INTO projects (title, description, url, source_url, published) VALUES
    ('First', 'Details', '/private-1', '/source-1', 1),
    ('Draft', 'Unpublished', '/private-2', '', 0),
    ('Last', 'Details', '/private-3', '/source-3', 1)`);
  const schema = load("lib/db-schema.ts");
  const projects = load("lib/projects.ts", {
    "./db": { getDb: async () => drizzle(database, { schema }), schema, saveDb() {} },
    "./content-version": load("lib/content-version.ts"),
    "./admin-fields": load("lib/admin-fields.ts"),
  });
  const page = load("app/(main)/projects/page.tsx", {
    "@/lib/projects": projects, "./projects-view": { ProjectsView: () => null },
  });
  const rows = (await page.default()).props.projects;
  assert.deepEqual(rows.map(p => [p.id, p.sourceUrl]), [[3, "/source-3"], [1, "/source-1"]]);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ["coverImage", "description", "id", "sourceUrl", "status", "tags", "title"]);
  }
  const admin = await projects.getAdminProjects();
  assert.deepEqual(admin.map(p => [p.url, p.published]), [["/private-3", true], ["/private-2", false], ["/private-1", true]]);
  const old = admin[0];
  assert.ok(old.version);
  await assert.rejects(projects.persistProject({ ...old, version: undefined }));
  assert.equal(await projects.persistProject({ ...old, description: "New", published: false }), old.id);
  await assert.rejects(projects.persistProject(old));
  await assert.rejects(projects.removeProject(old.id, old.version));
  await assert.rejects(projects.removeProject(old.id));
  const current = (await projects.getAdminProjects())[0];
  assert.notEqual(current.version, old.version);
  assert.equal(current.description, "New");
  assert.equal(current.published, false);
  await projects.removeProject(current.id, current.version);
  assert.equal((await projects.getAdminProjects()).length, 2);
});

const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="6" cy="6" r="4"/></svg>');
function form(bytes, type) {
  const data = new FormData();
  data.set("file", new File([bytes], "image.png", { type }));
  return data;
}
function uploader(authenticated, storeImage) {
  return load("server-actions/upload.ts", {
    "@/lib/admin-auth": { isAdminAuthenticated: async () => authenticated },
    "@/lib/revalidate-site": { revalidateSitePath: () => {} },
    "@/lib/image-library": { storeImage },
    "@/lib/upload-format": load("lib/upload-format.ts"),
  }).uploadImageFile;
}

test("upload verifies authentication, type, bytes and size before touching storage", async t => {
  const store = t.mock.fn();
  const upload = uploader(true, store);
  assert.match((await uploader(false, store)(form(svg, "image/svg+xml"))).error, /登录/);
  const text = new FormData();
  text.set("file", "not a file");
  for (const data of [null, text, new FormData(), form("", "image/png"), form(svg, "text/plain"),
    form(svg, "image/png"), form("plain text", "image/jpeg"), form(svg.subarray(0, -2), "image/svg+xml"),
    form(Buffer.alloc(10 * 1024 * 1024 + 1), "image/png")]) {
    assert.ok((await upload(data)).error);
  }
  for (const fmt of ["jpeg", "png", "gif", "webp"]) {
    const bytes = await sharp(svg).toFormat(fmt).toBuffer();
    assert.ok((await upload(form(bytes, "image/svg+xml"))).error);
    assert.ok((await upload(form(bytes.subarray(0, -1), "image/" + fmt))).error);
  }
  const png = await sharp(svg).png().toBuffer();
  png[png.indexOf("IDAT") + 4] = 0; // Keep the header and trailer but break the compressed data.
  assert.ok((await upload(form(png, "image/png"))).error);
  const largeCanvas = svg.toString().replace("16 16", "16384 16384");
  assert.match((await upload(form(largeCanvas, "image/svg+xml"))).error, /尺寸/);
  assert.equal(store.mock.callCount(), 0);
});

test("valid uploads preserve original bytes and get the correct extension, including at 10 MB", async () => {
  const upload = uploader(true, async (bytes, extension) => ({ bytes, extension }));
  for (const fmt of ["jpeg", "png", "gif", "webp", "svg"]) {
    const bytes = fmt === "svg" ? svg : await sharp(svg).toFormat(fmt).toBuffer();
    const type = fmt === "svg" ? "image/svg+xml" : "image/" + fmt;
    assert.deepEqual(await upload(form(bytes, type)), { bytes, extension: fmt === "jpeg" ? ".jpg" : "." + fmt });
  }
  const body = svg.toString().slice(0, -6) + ("<!--" + "a".repeat(10240) + "-->").repeat(1022);
  const large = body.padEnd(10 * 1024 * 1024 - 6) + "</svg>";
  assert.equal((await upload(form(large, "image/svg+xml"))).extension, ".svg");
  assert.match((await upload(form(large + " ", "image/svg+xml"))).error, /10MB/);
});

test("an uncertain write has a safe recovery hint and does not retry", async t => {
  const store = t.mock.fn(async () => { throw new Error("internal details"); });
  const result = await uploader(true, store)(form(svg, "image/svg+xml"));
  assert.match(result.error, /核对图片库/);
  assert.doesNotMatch(result.error, /internal details/);
  assert.equal(store.mock.callCount(), 1);
});
