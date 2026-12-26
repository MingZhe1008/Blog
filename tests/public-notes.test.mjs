import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { isNoteSection, noteTitle, outlineLabel } from "../src/lib/note-labels.ts";

registerHooks({ resolve(specifier, context, nextResolve) {
  if (context.parentURL?.includes("/src/lib/") && /^\.\/[\w-]+$/.test(specifier)) {
    return nextResolve(specifier + ".ts", context);
  }
  return nextResolve(specifier, context);
} });

const { noteSections } = await import("../src/lib/note-sections.ts");
const { default: rehypeNoteParagraphs } = await import("../src/lib/rehype-note-paragraphs.ts");

test("chapter typography keeps original hash links and formatted headings", () => {
  const chapter = { tagName: "h1", properties: { id: "1基础知识" }, children: [{ type: "text", value: "1基础知识" }] };
  const inline = { tagName: "h2", children: [{ type: "inlineCode", value: "1基础知识" }] };
  rehypeNoteParagraphs()({ children: [chapter, inline] });
  assert.equal(chapter.properties.id, "1基础知识");
  assert.equal(chapter.children[0].value, "1　基础知识");
  assert.equal(inline.children[0].value, "1基础知识");
  assert.equal(isNoteSection(chapter.children[0].value, "1基础知识"), false);
  assert.equal(noteSections("# 1基础知识\n\n## 技术栈", "1　基础知识"), 1);
});

test("note headings preserve technology names, versions and author numbering", () => {
  assert.equal(noteTitle("Spring MVC面试题"), "Spring MVC 面试题");
  assert.equal(noteTitle("mq面试题"), "MQ 面试题");
  assert.deepEqual(outlineLabel("7、IoC 是什么？"), { number: "07", label: "IoC 是什么？" });
  for (const label of ["3.14 的表示", "2026 年", "Java 17", "1.0.0", "Spring Boot 3.x"]) {
    assert.deepEqual(outlineLabel(label), { number: "", label });
  }
  assert.equal(noteSections(["# Spring", "## A", "> ### B", "```md", "# Example", "```", "## A"].join("\n"), "Spring"), 3);
  assert.equal(noteSections("No headings", "Title"), 0);
});

test("only the known imported numbered answers join across a split paragraph", () => {
  const paragraph = value => ({ type: "element", tagName: "p", children: [{ type: "text", value }] });
  const gap = { type: "text", value: "\n" };
  const first = "\u200b\t② 依赖注入(DI)：" + "用于验证导入断行的内容".repeat(5) + "依赖";
  const rest = "注入的基本思想。";
  const original = [paragraph(first.slice(2)), gap, paragraph(rest),
    paragraph(first + "。"), gap, paragraph(rest),
    { type: "element", tagName: "pre", children: [{ type: "text", value: first }] }];
  const tree = { children: [paragraph(first), gap, paragraph(rest), ...structuredClone(original)] };
  rehypeNoteParagraphs()(tree);
  assert.equal(tree.children[0].children[0].tagName, "strong");
  assert.ok(tree.children[0].children.at(-1).value.endsWith("依赖" + rest));
  assert.deepEqual(tree.children.slice(1, 4), original.slice(0, 3));
  assert.equal(tree.children.at(-1).tagName, "pre");
  assert.equal(tree.children.length, 1 + original.length);
});

test("public index never returns source, drops unpublished notes and refreshes derived counts", async () => {
  const cwd = process.cwd();
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "blog-public-index-"));
  assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
  try {
    await fs.symlink(path.join(cwd, "node_modules"), path.join(root, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    process.chdir(root);
    const { getDb, schema } = await import("../src/lib/db.ts");
    const { getNoteIndex } = await import("../src/lib/note-index.ts");
    const { invalidProjectField, persistProject } = await import("../src/lib/projects.ts");
    const db = await getDb();
    const values = { title: "Spring", path: ["Java"], tags: [], status: "published",
      content: "## Basics\nhello", createdAt: "2026-01-01", updatedAt: "2026-01-01" };
    db.insert(schema.notes).values([values, { ...values, title: "Hidden", status: "draft" }]).run();
    const list = await getNoteIndex();
    assert.equal(list.length, 1);
    assert.equal(list[0].sections, 1);
    assert.equal(list[0].minutes, 1);
    assert.equal("content" in list[0], false);
    db.update(schema.notes).set({ updatedAt: "2026-01-02", content: "## Next\n## Again\n" + "word ".repeat(300) })
      .where(eq(schema.notes.id, list[0].id)).run();
    const [changed] = await getNoteIndex();
    assert.equal(changed.sections, 2);
    assert.equal(changed.minutes, 2);
    db.update(schema.notes).set({ status: "draft" }).run();
    assert.deepEqual(await getNoteIndex(), []);

    const originalProjects = db.select().from(schema.projects).all();
    const valid = { title: "Demo", description: "A project", tags: [], status: "开发中",
      url: "", sourceUrl: "/projects", coverImage: "", published: false };
    for (const [name, value] of Object.entries({ title: " ", description: " ", tags: ["t".repeat(101)],
      sourceUrl: "javascript:example", url: "//invalid", coverImage: 12, status: false, published: "yes", id: -1 })) {
      const invalid = { ...valid, [name]: value };
      assert.equal(invalidProjectField(invalid), name);
      await assert.rejects(persistProject(invalid));
    }
    assert.deepEqual(db.select().from(schema.projects).all(), originalProjects);
    assert.equal(invalidProjectField(valid), undefined);
    await persistProject(valid);
    assert.equal(db.select().from(schema.projects).all().length, originalProjects.length + 1);
  } finally {
    process.chdir(cwd);
    await fs.unlink(path.join(root, "node_modules"));
    await fs.rm(root, { recursive: true, force: true });
  }
});
