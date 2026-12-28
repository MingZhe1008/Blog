const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const initSqlJs = require("sql.js");
const { drizzle } = require("drizzle-orm/sql-js");

test("admin article writes check authentication, input and the version opened by the editor", async () => {
  const root = path.resolve(__dirname, "..");
  function compile(file, overrides = {}) {
    const mod = new Module(file, module);
    mod.filename = file;
    mod.paths = Module._nodeModulePaths(path.dirname(file));
    const original = mod.require.bind(mod);
    mod.require = (name) => (Object.hasOwn(overrides, name) ? overrides[name] : original(name));
    mod._compile(
      ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      }).outputText,
      file,
    );
    return mod.exports;
  }
  const schema = compile(path.join(root, "src/lib/db-schema.ts"));
  const SQL = await initSqlJs();
  const database = new SQL.Database();
  const dbSource = fs.readFileSync(path.join(root, "src/lib/db.ts"), "utf8");
  const create = dbSource.match(/CREATE TABLE IF NOT EXISTS articles[\s\S]*?\n    \)/)[0];
  database.run(create);
  const db = drizzle(database, { schema });
  let saves = 0,
    authorized = false;
  const { createArticle, updateArticle, deleteArticle } = compile(
    path.join(root, "src/server-actions/articles.ts"),
    {
      "@/lib/db": { getDb: async () => db, schema, saveDb: () => saves++ },
      "@/lib/admin-auth": { isAdminAuthenticated: async () => authorized },
      "@/lib/admin-fields": compile(path.join(root, "src/lib/admin-fields.ts")),
      "@/lib/content-version": compile(path.join(root, "src/lib/content-version.ts")),
      "@/lib/markdown-render": { validatePublication: async () => ({ error: "syntax", line: 3 }) },
      "@/lib/revalidate-site": { refreshAfterWrite: () => ({}) },
      "@/lib/image-library": { withImageContentWrite: async (fn) => ({ result: await fn(), syncPending: false }) },
    },
  );
  const input = {
    title: "示例",
    slug: "中文 %",
    content: "正文",
    excerpt: "",
    coverImage: "",
    status: "draft",
    tags: [],
  };
  try {
    assert.equal((await createArticle(input)).error, "unauthorized");
    authorized = true;
    for (const patch of [
      { title: " " },
      { content: null },
      { slug: "../draft" },
      { status: "invalid" },
      { tags: [null] },
    ]) {
      assert.ok((await createArticle({ ...input, ...patch })).error);
    }
    for (const coverImage of [null, 42, "bad-cover-name", " ", "//other.test/a", "https://", "/a\\b", "data:text/plain,a"]) {
      for (const status of ["draft", "published"]) {
        const rejected = await createArticle({ ...input, coverImage, status });
        assert.equal(rejected.error, "coverImage");
        assert.equal(rejected.field, "coverImage");
        assert.equal(rejected.reason, "invalid");
      }
    }
    assert.deepEqual(await createArticle({ ...input, status: "published" }), { error: "syntax", line: 3 });
    assert.equal(saves, 0);
    const { row } = await createArticle(input);
    assert.equal((await updateArticle(row, { ...input, coverImage: "not an address" })).error, "coverImage");
    assert.equal(saves, 1);
    assert.equal(db.select().from(schema.articles).get().coverImage, "");
    assert.ok((await updateArticle(row, undefined)).error);
    const fresh = await updateArticle(row, { ...input, title: "新版", coverImage: "/blog/uploads/图 片.png?size=2" });
    assert.notEqual(fresh.row.updatedAt, row.updatedAt);
    assert.equal((await updateArticle(row, input)).error, "conflict");
    assert.equal((await deleteArticle(row)).error, "conflict");
    assert.equal(db.select().from(schema.articles).get().title, "新版");
    const other = await createArticle({ ...input, slug: "other", coverImage: "https://example.test/cover.png" });
    assert.equal((await updateArticle(other.row, input)).error, "duplicate");
    authorized = false;
    assert.equal((await deleteArticle(fresh.row)).error, "unauthorized");
    authorized = true;
    assert.ok((await deleteArticle(fresh.row)).row);
    assert.equal((await updateArticle(fresh.row, input)).error, "conflict");
    assert.equal(saves, 4);
  } finally {
    database.close();
  }
});
