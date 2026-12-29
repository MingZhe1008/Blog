import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import initSqlJs from "sql.js";
import { drizzle } from "drizzle-orm/sql-js";
import * as schema from "../src/lib/db-schema.ts";

registerHooks({ resolve(id, ctx, next) {
  if (id.startsWith("@/lib/")) return next(new URL("../src/" + id.slice(2) + ".ts", import.meta.url).href, ctx);
  if (id.startsWith("./") && ctx.parentURL?.includes("/src/lib/")) return next(id + ".ts", ctx);
  return next(id, ctx);
} });

test("reader returns one published body, validates IDs and cannot serve a cached draft", async t => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  t.after(() => { db.close(); delete globalThis.blogDatabase; });
  db.run("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, content TEXT, status TEXT, updated_at TEXT, created_at TEXT, tags TEXT, path TEXT)");
  db.run("INSERT INTO notes VALUES(1, 'Sample', ?, 'published', 'v1', 'v0', '[]', '[]')",
    ["## Heading\n\n**Text** [path](/notes/5) ![alt](/uploads/image.png)\n\n~~~js\nconst a = 1\n~~~"]);
  db.run("INSERT INTO notes VALUES(2, 'Private', 'draft-only', 'draft', 'v1', 'v0', '[]', '[]')");
  globalThis.blogDatabase = { drizzleDb: drizzle(db, { schema }) };
  const { GET } = await import("../src/app/api/notes/[id]/route.ts");
  const read = (id, encoding = "identity", tag) => GET(new Request("http://localhost/blog/api/notes/1", {
    headers: { "Accept-Encoding": encoding, ...(tag ? { "If-None-Match": tag } : {}) },
  }), { params: Promise.resolve({ id }) });
  for (const id of ["", " ", "1.0", "1e0", "-1", "0", "9007199254740992", "2", "3", null]) {
    const res = await read(id);
    assert.equal(res.status, 404);
    assert.doesNotMatch(await res.text(), /Private|draft-only|Sample|SQL|stack/);
  }
  const result = await read("1");
  assert.equal(result.status, 200);
  assert.match(result.headers.get("cache-control"), /no-store/);
  const note = await result.json();
  assert.deepEqual(Object.keys(note).sort(), ["html", "id", "minutes", "title", "updatedAt"]);
  assert.equal(note.id, 1);
  assert.equal(note.updatedAt, "v1");
  assert.equal(note.minutes, 1);
  assert.match(note.html, /id="heading"/);
  assert.match(note.html, /<strong>Text<\/strong>/);
  assert.match(note.html, /href="\/blog\/notes\/5"/);
  assert.match(note.html, /src="\/blog\/uploads\/image.png"/);
  assert.match(note.html, /data-rehype-pretty-code-figure/);
  assert.doesNotMatch(note.html, /<html|<script|draft-only/);
  assert.deepEqual(await (await read("1")).json(), note);
  const etag = result.headers.get("etag");
  assert.match(etag, /^W\/"[a-zA-Z0-9_-]+"$/);
  const unchanged = await read("1", "gzip", etag);
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.headers.get("etag"), etag);
  assert.match(unchanged.headers.get("cache-control"), /private, no-store/);
  assert.equal(await unchanged.text(), "");
  const other = await read("2", "identity", etag);
  assert.equal(other.status, 404);
  assert.equal(other.headers.get("etag"), null);
  db.run("UPDATE notes SET status='draft' WHERE id=1");
  assert.equal((await read("1", "identity", etag)).status, 404);
  db.run("UPDATE notes SET status='published' WHERE id=1");
  db.run("UPDATE notes SET content=? WHERE id=1", ["大段正文。".repeat(1000)]);
  // A replacement body with the same title and timestamp must still refresh.
  const compressed = await read("1", "br, gzip, deflate", etag);
  assert.equal(compressed.status, 200);
  assert.notEqual(compressed.headers.get("etag"), etag);
  const plain = await read("1", "gzip;q=0, identity");
  assert.equal(compressed.headers.get("etag"), plain.headers.get("etag"));
  assert.equal(compressed.headers.get("content-encoding"), "gzip");
  assert.match(compressed.headers.get("vary"), /Accept-Encoding/i);
  assert.equal(plain.headers.get("content-encoding"), null);
  assert.deepEqual(JSON.parse(gunzipSync(await compressed.arrayBuffer())), await plain.json());
  db.run("UPDATE notes SET content='Edited', updated_at='v2' WHERE id=1");
  assert.equal((await (await read("1")).json()).html, "<p>Edited</p>");
  db.run("UPDATE notes SET content='<script>bad()</script>' WHERE id=1");
  const legacy = await (await read("1")).json();
  assert.equal(legacy.text, "<script>bad()</script>");
  assert.equal(legacy.html, undefined);
  db.run("UPDATE notes SET status='draft' WHERE id=1");
  assert.equal((await read("1")).status, 404);
  db.run("DROP TABLE notes");
  const failure = await read("1", "identity", etag);
  assert.equal(failure.status, 500);
  assert.doesNotMatch(await failure.text(), /SQL|table|stack|Error|draft-only|Sample|\.ts/);
});
