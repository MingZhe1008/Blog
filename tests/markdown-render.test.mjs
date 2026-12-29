import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mkdtemp, mkdir, writeFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { renderToStaticMarkup } from "react-dom/server";

registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith("./") && context.parentURL?.includes("/src/lib/")) return next(specifier + ".ts", context);
  return next(specifier, context);
} });
const { renderPreview, renderPage, renderNoteHtml, validatePublication, ContentSyntaxError, markdownSearchText } = await import("../src/lib/markdown-render.ts");

test("reader images reserve local dimensions without fetching external files or altering the preview", async t => {
  const original = process.cwd();
  const root = await mkdtemp(join(tmpdir(), "blog-reader-"));
  const uploads = join(root, "public", "uploads");
  await mkdir(uploads, { recursive: true });
  const name = "a".repeat(64) + ".png";
  const bytes = await sharp({ create: { width: 275, height: 113, channels: 3, background: "white" } }).png().toBuffer();
  await writeFile(join(uploads, name), bytes);
  t.after(async () => {
    process.chdir(original);
    await unlink(join(uploads, name));
    await rmdir(uploads);
    await rmdir(join(root, "public"));
    await rmdir(root);
  });
  process.chdir(root);
  const local = "/uploads/" + name;
  const source = [
    `![local](${local}?v=1)`, `![again](/blog${local})`,
    `![other](https://example.invalid/blog${local})`,
    `![missing](/uploads/${"b".repeat(64)}.png)`,
    `<img src="${local}" loading="eager" width="100" height="40" />`,
  ].join("\n\n");
  for (const html of [await renderNoteHtml(source), renderToStaticMarkup(await renderPage(source))]) {
    const imgs = html.match(/<img [^>]+>/g);
    assert.equal(imgs.length, 5);
    for (const tag of imgs.slice(0, 4)) {
      assert.match(tag, /loading="lazy"/);
      assert.match(tag, /decoding="async"/);
    }
    for (const tag of imgs.slice(0, 2)) {
      assert.match(tag, /width="275"/);
      assert.match(tag, /height="113"/);
    }
    for (const tag of imgs.slice(2, 4)) assert.doesNotMatch(tag, /width=|height=/);
    assert.match(imgs[4], /loading="eager"/);
    assert.match(imgs[4], /width="100"/);
    assert.match(imgs[4], /height="40"/);
  }
  const replacement = await sharp({ create: { width: 96, height: 72, channels: 3, background: "black" } }).png().toBuffer();
  await writeFile(join(uploads, name), replacement);
  const again = renderToStaticMarkup(await renderPage(source));
  assert.match(again, /width="96"/);
  assert.match(again, /height="72"/);
  assert.doesNotMatch(again, /width="275"/);
  assert.doesNotMatch(await renderPreview(`![local](${local})`), /loading=|width=|height=/);
});

test("repeated direct visits keep highlighting and isolate titles, text changes and publication checks", async () => {
  const source = "# Welcome\n\n~~~ts\nconst x = 1\n~~~\n\n![photo](/uploads/demo.png)";
  const read = async (body, title) => renderToStaticMarkup(await renderPage(body, title));
  const first = await read(source);
  assert.match(first, /data-rehype-pretty-code-figure/);
  assert.doesNotMatch(await read(source, "Welcome"), /<h1/);
  const route = await import("../src/lib/markdown-render.ts?reader-route");
  const html = await route.renderNoteHtml(source);
  assert.match(html, /<h1/);
  assert.match(html, /data-rehype-pretty-code-figure/);
  assert.equal(await read(source), first);
  const edited = await read(source + "\n\nUpdated");
  assert.match(edited, /<p>Updated<\/p>/);
  assert.doesNotMatch(await read(source), /Updated/);
  const images = new Set();
  assert.equal(await validatePublication(source, images), undefined);
  assert.deepEqual([...images], ["/blog/uploads/demo.png"]);
});

test("the shared reader cache is bounded and contains no preview or validation results", async () => {
  const draft = "Draft used exclusively for validation";
  await renderPreview(draft);
  await validatePublication(draft);
  const cache = globalThis.blogReadingCache;
  assert.ok(!cache.trees.has(draft));
  for (let i = 0; i < 18; i++) await renderNoteHtml("Public entry " + i);
  assert.ok(!cache.trees.has("Public entry 0"));
  assert.ok(cache.trees.has("Public entry 17"));
  assert.ok(cache.trees.size <= 16);
  assert.equal(cache.chars, [...cache.trees].reduce((sum, [source, tree]) => sum + source.length + tree.length, 0));
  assert.ok(cache.chars <= 2 * 1024 * 1024);
});

test("only a post's matching leading H1 is redundant, not the source, preview or a later heading", async () => {
  const source = "# **示例**\n\n正文\n\n## 小节\n\n# 示例";
  const render = async (markdown, title) => renderToStaticMarkup(await renderPage(markdown, title));
  const html = await render(source, "示例");
  assert.equal(html.match(/<h1/g)?.length, 1);
  assert.match(html, /id="小节"/);
  assert.match(html, /id="示例"/);
  assert.match(html, /id="示例-1"/);
  assert.match(await render("# [示例](/articles/example)", "示例"), /href="\/blog\/articles\/example"/);
  assert.equal((await render(source)).match(/<h1/g)?.length, 2);
  assert.equal((await renderPreview(source)).match(/<h1/g)?.length, 2);
  assert.match(await render("# 不同", "示例"), /<h1/);
  assert.match(await render("开头\n\n# 示例", "示例"), /<h1/);
  assert.match(await render("# 示例![图](/uploads/a.png)", "示例"), /<img/);
});

async function both(source, check) {
  assert.equal(await validatePublication(source), undefined);
  check(await renderPreview(source));
  check(renderToStaticMarkup(await renderPage(source)));
}

test("ordinary comparisons and HTML breaks work in both renderers without changing code examples", async () => {
  await both("数学课堂笔记：1<2。", html => assert.match(html, /1(?:&lt;|&#x3C;)2。/));
  for (const tag of ["<br>", "<br/>", "<br />", "<BR>"]) {
    await both("文档第一行" + tag + "第二行", html => assert.match(html, /第一行<br\/?>第二行/));
  }
  const code = "\x601<2<br>\x60\n\n\x60\x60\x60txt\n<br>\n\x60\x60\x60";
  await both("原文<br>下文\n\n" + code, html => {
    assert.equal(html.match(/<br\/?>/g)?.length, 1);
    assert.equal(html.match(/(?:&lt;|&#x3C;)br/g)?.length, 2);
    assert.match(html, /data-rehype-pretty-code-figure/);
  });
});

test("GFM, underlines, anchors, legacy links and static MDX images retain their semantics", async () => {
  await both('## Title\n\n<u>**bold**</u> 1<2<br>第二行\n\n[read](/blog/old)\n\n<img src={"/uploads/a.png"} alt="a" />', html => {
    assert.match(html, /id="title"/);
    assert.match(html, /<u><strong>bold<\/strong><\/u>/);
    assert.match(html, /href="\/blog\/articles\/old"/);
    assert.match(html, /src="\/blog\/uploads\/a.png"/);
    assert.doesNotMatch(html, /\/blog\/blog\//);
  });
  await both("~~old~~ <https://example.org> <br> ok\n\n|a|b|\n|--|--|\n|1|2|", html => {
    assert.match(html, /<del>old<\/del>/);
    assert.match(html, /<table>/);
    assert.match(html, /href="https:\/\/example.org"/);
  });
});

test("import paths remain accessible and Markdown autolinks coexist with static MDX", async () => {
  await both("[原件](/blog/imports/资料/文件.pdf#page=3) [文章](/blog/legacy)", html => {
    assert.match(html, /href="\/blog\/imports\/[^"]+\.pdf#page=3"/);
    assert.doesNotMatch(html, /articles\/imports/);
    assert.match(html, /href="\/blog\/articles\/legacy"/);
  });
  const links = "<https://example.org/a_(1)?b=2&c=3> <mail+demo@example.org>";
  const mixed = "<details>\n<summary>折叠</summary>\n\n" + links + "\n\n1<2<br>下一行\n\n</details>";
  const anchors = html => html.match(/<a [^>]+>[^<]+<\/a>/g);
  const expected = anchors(await renderPreview(links));
  assert.equal(expected.length, 2);
  assert.deepEqual(anchors(await renderPreview(mixed)), expected);
  await both(mixed, html => {
    assert.match(html, /<details>/);
    assert.match(html, /href="mailto:mail\+demo@example.org"/);
    assert.match(html, /href="https:\/\/example.org\/a_\(1\)/);
  });
  assert.match(markdownSearchText(mixed), /mail\+demo@example.org/);
  await both("<https://example.org>\n\n<details>\n\n~~~txt\n<https://literal.example>\n~~~\n\n</details>", html => {
    assert.equal((html.match(/<a href=/g) || []).length, 1);
  });
  assert.equal((await validatePublication("<details>\n\n<javascript:alert(1)>\n\n</details>")).error, "syntax");
  assert.equal((await validatePublication(links + "\n\n<Unknown />")).line, 3);
});

test("image previews use the article or note URL regardless of editor depth", async () => {
  for (const note of [false, true]) {
    const section = note ? "notes" : "articles";
    for (const [body, url] of [
      ["![a](../uploads/plain.png)", "/blog/uploads/plain.png"],
      ["![a](<../uploads/sub dir/../a.png?v=1#top>)", "/blog/uploads/a.png?v=1#top"],
      ["![a](<../uploads/sub\\ dir/../a.png>)", "/blog/uploads/a.png"],
      ["![a](../uploads/sub&#32;dir/../a.png)", "/blog/uploads/a.png"],
      ["![a][ref]\n\n[ref]: <../uploads/sub dir/../ref.png>", "/blog/uploads/ref.png"],
      ['<img src={"../uploads/sub dir/../mdx.png"} />', "/blog/uploads/mdx.png"],
      ['a " b <img src="../uploads/sub dir/../mdx.png" />', "/blog/uploads/mdx.png"],
      ['<img src={"../uploads/sub dir&num;/../mdx.png"} />', "/blog/uploads/mdx.png"],
      ["![a](./local.png)", "/blog/" + section + "/local.png"],
      ["![a](/uploads/root.png)", "/blog/uploads/root.png"],
      ["![a](/blog/uploads/root.png)", "/blog/uploads/root.png"],
      ["![a](https://example.org/a.png)", "https://example.org/a.png"],
      ["![a](//cdn.example.org/a.png)", "//cdn.example.org/a.png"],
    ]) {
      const html = await renderPreview(body, note);
      assert.ok(html.includes('src="' + url + '"'), html);
      const publicSrc = renderToStaticMarkup(await renderPage(body)).match(/<img [^>]*src="([^"]+)"/)[1];
      const base = "https://example.test/blog/" + section + "/entry";
      assert.equal(new URL(publicSrc.replaceAll("&amp;", "&"), base).href, new URL(url, base).href);
    }
    assert.match(await renderPreview("[link](../other) [here](#title)", note), /href="\.\.\/other".*href="#title"/);
  }
});

test("search preserves inline words and separates paragraphs, list items, cells and line breaks", () => {
  assert.equal(markdownSearchText("跨<u>下划线</u>搜索"), "跨下划线搜索");
  assert.equal(markdownSearchText('跨<span title="hidden">行内</span>样式'), "跨行内样式");
  assert.equal(markdownSearchText("词[标题][ref]连\n\n[ref]: /path"), "词标题连");
  assert.equal(markdownSearchText("part **one** two"), "part one two");
  assert.equal(markdownSearchText("首段\n\n# 标题\n\n- 首项\n- 次项<br>换行\n\n|甲|乙|\n|---|---|\n|丙|丁|"), "首段 标题 首项 次项 换行 甲 乙 丙 丁");
});

test("unsupported markup has the same line in preview and publication without leaking parser diagnostics", async () => {
  for (const body of [
    "<Missing />", "<details>\n正文", "<span>{value}</span>", '<img src={value} />', "<img>正文</img>",
    '<img src="https://["/>', "[text](data:text/plain,example)", "[link]: data:text/plain,example\n\n[text][link]",
  ]) {
    const source = "第一行\n\n" + body;
    await assert.rejects(renderPreview(source), e => e instanceof ContentSyntaxError && e.line === 3);
    assert.deepEqual(await validatePublication(source), { error: "syntax", line: 3 });
  }
});

test("code nested inside static markup and an autolink preceding a standalone break stay intact", async () => {
  for (const source of [
    "<div>\n\x601<2<br>\x60\n</div>",
    "<details>\n<summary>test</summary>\n\x60\x60\x60txt\n1<2<br>\n\x60\x60\x60\n</details>",
  ]) {
    await both(source, html => {
      assert.match(html, /1(?:&lt;|&#x3C;)2(?:&lt;|&#x3C;)br(?:>|&gt;)/);
      assert.doesNotMatch(html, /&amp;lt;|<br\/?>/);
    });
  }
  await both("Markdown\n\n<https://example.org>\n\n<br>\n后续", html => {
    assert.match(html, /href="https:\/\/example.org"/);
    assert.match(html, /<br\/?>\s*后续/);
  });
});
