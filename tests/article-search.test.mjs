import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import initSqlJs from "sql.js";
import { drizzle } from "drizzle-orm/sql-js";
import { NextRequest } from "next/server.js";
import * as schema from "../src/lib/db-schema.ts";
import { articleListPath } from "../src/lib/article-path.ts";

registerHooks({ resolve(id, ctx, next) {
  if (id === "next/server") return next("next/server.js", ctx);
  if (id.startsWith("@/lib/")) return next(new URL("../src/" + id.slice(2) + ".ts", import.meta.url).href, ctx);
  if (id.startsWith("./") && ctx.parentURL?.includes("/src/lib/")) return next(id + ".ts", ctx);
  return next(id, ctx);
} });

test("search and archive use the same public data without exposing drafts or raw Markdown", async t => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  t.after(() => { db.close(); delete globalThis.blogDatabase; });
  const source = readFileSync(new URL("../src/lib/db.ts", import.meta.url), "utf8");
  for (const name of ["articles", "notes"]) {
    const ddl = source.split("CREATE TABLE IF NOT EXISTS " + name + " (")[1].split(/\n\s*\)/)[0];
    db.run("CREATE TABLE " + name + " (" + ddl + ")");
  }
  const statements = [];
  const logger = { logQuery(sql, args) { statements.push({ sql, args }); } };
  globalThis.blogDatabase = { drizzleDb: drizzle(db, { schema, logger }) };
  const { GET } = await import("../src/app/api/search/route.ts");
  const { getHomeTopics, getPublishedArticles, getArticleBySlug } = await import("../src/lib/data.ts");
  const request = query => GET(new NextRequest("http://localhost/blog/api/search?" + query));
  const search = async query => (await (await request(query)).json()).results;
  const fields = { createdAt: "2026-01-01", updatedAt: "2026-01-01", status: "published", tags: ["test"], content: "sample" };
  const orm = globalThis.blogDatabase.drizzleDb;
  orm.insert(schema.articles).values([
    { ...fields, title: "First", slug: "编程 示例", excerpt: "Introduction",
      content: "[more](https://example.test/private-path) text **Needle** " + "x".repeat(200) },
    { ...fields, title: "Needle", slug: "hidden", status: "draft" },
    ...Array.from({length:10}, (_, i) => ({ ...fields, title: "Test " + i, slug: "test-" + i })),
  ]).run();
  for (const status of ["published","draft"]) {
    orm.insert(schema.notes).values({ ...fields, title: "Book " + status, path: ["Needle"], status }).run();
  }
  orm.insert(schema.articles).values([
    { ...fields, tags: [], slug: "markup", title: "Picture", content: 'Visible <img src={"/uploads/a.png"} alt="a" /> <a href={"/articles/example"}>caption</a>' },
    { ...fields, tags: [], slug: "legacy", title: "Legacy", excerpt: "Fallback", content: 'Broken <Missing />' },
  ]).run();
  const changes = () => db.exec("SELECT total_changes()")[0].values[0][0];
  const initial = changes();
  assert.deepEqual(await search(""), []);
  assert.deepEqual(await search("q=+++"), []);
  assert.deepEqual(await search("q=absent"), []);
  const results = await search("q=+NeEdLe+&q=missing");
  assert.deepEqual(results.map(r => r.href), ["/blog/articles/" + encodeURIComponent("编程 示例"), "/blog/notes/1"]);
  assert.equal(results[0].bodyMatch, true);
  assert.match(results[0].description, /Needle/);
  assert.doesNotMatch(JSON.stringify(results), /private-path|internal|hidden|draft|x{60}/);
  const [picture] = await search("q=visible");
  assert.match(picture.description, /Visible.*caption/);
  assert.doesNotMatch(picture.description, /src|href|uploads|example|img/);
  assert.equal((await search("q=broken"))[0].description, "Fallback");
  assert.equal((await search("q=test")).filter(r => r.type === "article").length, 6);
  assert.equal((await search("q=" + "x".repeat(100) + "absent")).length, 1);
  assert.equal((await search("q=" + "x".repeat(99) + "😀")).length, 1);
  assert.equal((await getPublishedArticles({ searchPreview: true, query: "Needle" })).total, 0);
  const last = await getPublishedArticles({ query: "test", tags: ["test"], limit: 10, page: 99, searchPreview: true });
  assert.deepEqual([last.total,last.page,last.totalPages,last.articles.length], [11,2,2,1]);
  const empty = await getPublishedArticles({ tags: ["absent"], page: 99 });
  assert.deepEqual([empty.total,empty.page,empty.totalPages],[0,1,0]);
  assert.equal((await getPublishedArticles({ tags: ["test\0other", "test\uD800"] })).total, 0);
  assert.equal((await getPublishedArticles({ tags: ["test\0other", "test"] })).total, 11);
  assert.equal(await getArticleBySlug("编程 示例\0other"), undefined);
  assert.equal(articleListPath({ tag:"C++", query:"a & b", page: last.page }), "/articles?tag=C%2B%2B&q=a+%26+b&page=2");
  assert.equal(changes(), initial);

  for (let i = 0; i < 8; i++) {
    orm.insert(schema.notes).values({ ...fields, title: "Book " + i, path: ["Guides"], content: "note-body-only" }).run();
  }
  assert.deepEqual(await search("q=note-body-only"), []);
  assert.equal((await search("q=Book")).length, 6);
  assert.equal((await search("q=test")).length, 10);

  // A reader can search a continuous phrase even when its styling changes mid-word.
  const body = "前端**开发**入门，测试*链接*示例，点[这里](https://example.org/internal)查看，行内`代码`片段。\n\n分段\n\n隔开<br>换行";
  for (const status of ["published", "draft"]) {
    orm.insert(schema.articles).values({ ...fields, title: "Inline " + status, slug: "inline-" + status, content: body, status }).run();
  }
  for (const phrase of ["前端开发入门", "测试链接示例", "点这里查看", "行内代码片段"]) {
    const matches = await search("q=" + encodeURIComponent(phrase));
    assert.deepEqual(matches.map(r => r.href), ["/blog/articles/inline-published"]);
    assert.equal(matches[0].bodyMatch, true);
    assert.ok(matches[0].description.includes(phrase));
    assert.doesNotMatch(matches[0].description, /internal|https:|\*|<br>/);
    assert.equal((await getPublishedArticles({ query: phrase, searchPreview: true })).total, 0);
  }
  assert.equal((await search("q=前端**开发**")).length, 1);
  assert.deepEqual(await search("q=private-path"), []);
  assert.deepEqual(await search("q=internal"), []);
  assert.deepEqual(await search("q=**"), []);
  assert.deepEqual(await search("q=uploads"), []);
  assert.deepEqual(await search("q=href"), []);
  for (const query of ["分段隔开", "隔开换行"]) assert.deepEqual(await search("q=" + query), []);
  db.run("UPDATE articles SET content='新的**句子**' WHERE slug='inline-published'");
  assert.deepEqual(await search("q=前端开发"), []);
  assert.equal((await search("q=新的句子")).length, 1);
  db.run("UPDATE articles SET content=? WHERE slug='inline-published'", ["😐" + "a".repeat(10) + "sample**text**" + "z".repeat(41) + "😐"]);
  const [snippet] = await search("q=sampletext");
  assert.equal(snippet.description, "😐" + "a".repeat(10) + "sampletext" + "z".repeat(41) + "😐");
  db.run("UPDATE articles SET status='draft' WHERE slug='inline-published'");
  assert.deepEqual(await search("q=sampletext"), []);

  // Home links use all tags on the five newest public articles, in first-seen order.
  orm.insert(schema.articles).values(Array.from({ length: 7 }, (_, i) => ({
    ...fields, title: "Recent " + i, slug: "recent-" + i, createdAt: "2026-03-0" + (i + 1),
    tags: ["tag" + i, "shared"], status: i === 6 ? "draft" : "published",
  }))).run();
  assert.deepEqual(await getHomeTopics(), ["tag5", "shared", "tag4", "tag3", "tag2", "tag1"]);
  orm.insert(schema.articles).values({ ...fields, title: "Newest", slug: "newest", createdAt: "2026-04-01",
    tags: ["a", "b", "a", "c", "d", "e", "f", "g", "h", "i"] }).run();
  assert.deepEqual(await getHomeTopics(), ["a", "b", "c", "d", "e", "f", "g", "h"]);

  // A title older than the result limit still wins over destinations and body hits.
  orm.insert(schema.articles).values([
    { ...fields, title: "目标词", slug: "real-title", createdAt: "2024-01-01" },
    ...Array.from({ length: 6 }, (_, i) => ({
      ...fields, slug: "link-" + i, title: "无关链接 " + i, content: "[链接](https://example.test/目标词)",
    })),
  ]).run();
  assert.deepEqual((await search("q=目标词")).map(r => r.title), ["目标词"]);
  orm.insert(schema.articles).values([
    ...Array.from({ length: 7 }, (_, i) => ({
      ...fields, slug: "body-" + i, title: "相关正文 " + i, content: "目**标**词",
    })),
    { ...fields, tags: ["目标词"], title: "相关标签", slug: "related-tag", createdAt: "2023-01-01" },
  ]).run();
  const ordered = await search("q=目标词");
  assert.equal(ordered.length, 6);
  assert.deepEqual(ordered.slice(0, 2).map(r => r.title), ["目标词", "相关标签"]);
  assert.ok(ordered.slice(2).every(r => r.bodyMatch && r.description === "目标词"));
  orm.insert(schema.articles).values([
    { ...fields, title: "__init__", slug: "constructor", createdAt: "2022-01-01" },
    ...Array.from({ length: 6 }, (_, i) => ({ ...fields, slug: "init-" + i, title: "init " + i })),
  ]).run();
  assert.deepEqual((await search("q=__init__")).map(r => r.title), ["__init__"]);

  await t.test("home and archive projections avoid off-page bodies; title-only search needs no article bodies", async () => {
    const bodyReads = () => statements.filter(row => /^select .*"content".*from "articles"/i.test(row.sql));
    statements.length = 0;
    await getHomeTopics();
    assert.equal(statements.length, 1);
    assert.match(statements[0].sql, /^select "tags" from "articles" .*limit/i);
    assert.equal(statements[0].args.at(-1), 5);
    for (const tags of [undefined, ["test"], ["shared", "test"]]) {
      statements.length = 0;
      const page = await getPublishedArticles({ page: 3, limit: 4, tags });
      assert.equal(page.page, 3);
      assert.equal(page.articles.length, 4);
      assert.equal(statements.length, 2);
      assert.match(statements[0].sql, /count\(\*\)/);
      assert.equal(bodyReads().length, 1);
      assert.match(bodyReads()[0].sql, /limit \? offset \?/);
      assert.deepEqual(bodyReads()[0].args.slice(-2), [4, 8]);
      if (tags) assert.ok(page.articles.every(a => a.tags.includes("test") || a.tags.includes("shared")));
    }
    statements.length = 0;
    const match = await getPublishedArticles({ searchPreview: true, query: "相关正文 test", page: 2, limit: 3 });
    assert.equal(match.total, 7);
    assert.equal(match.articles.length, 3);
    assert.doesNotMatch(statements[0].sql, /"content"/);
    assert.equal(bodyReads().length, 1);
    assert.match(bodyReads()[0].sql, /"id" in \(\?, \?, \?\)/);
    statements.length = 0;
    assert.equal((await search("q=相关正文")).length, 6);
    assert.equal(bodyReads().length, 0);
    statements.length = 0;
    assert.deepEqual(await search("q=全文没有此关键词"), []);
    assert.ok(bodyReads().length > 1);
    for (const query of bodyReads()) {
      assert.match(query.sql, /^select "id", "content"/);
      assert.ok(query.args.length <= 17);
    }
  });

  db.run("DROP TABLE articles");
  const log = t.mock.method(console, "error", () => {});
  const failure = await request("q=private");
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { error: "searchUnavailable" });
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map(c => c.arguments)), /private|SQL|no such|stack/i);
});
