import { unified } from "unified";
import { EXIT, visit } from "unist-util-visit";
import type { Root } from "hast";
import remarkParse from "remark-parse";
import remarkMdx from "remark-mdx";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypePrettyCode from "rehype-pretty-code";
import { toHtml } from "hast-util-to-html";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import rehypeSitePaths from "./rehype-site-paths";
import { previewImageSrc } from "./site-paths";
import { prepareReadingImages } from "./reading-images";
import remarkUnderline from "./remark-underline";

export class ContentSyntaxError extends Error {
  line: number;
  constructor(line = 1) {
    super("Unsupported content syntax");
    this.line = line;
  }
}

// Keep HTML tags separate from surrounding Markdown, including fenced code inside <details>.
const markdown = unified().use(remarkParse).use(remarkGfm)
  .data("micromarkExtensions", [{ disable: { null: ["htmlFlow"] } }]);
const mdx = markdown().use(remarkMdx);

function checkUrl(value: string, line?: number) {
  let url;
  try {
    url = new URL(value, "https://local.invalid");
  } catch {
    throw new ContentSyntaxError(line);
  }
  // Match the editor's protocol exclusions for both Markdown and static MDX.
  if (["javascript:", "vbscript:", "data:"].includes(url.protocol)) throw new ContentSyntaxError(line);
}

// Only static document markup is supported. Never execute imported expressions in preview or on publish.
const tags = new Set("a b blockquote br code del details div em figcaption figure h1 h2 h3 h4 h5 h6 hr i img kbd li mark ol p pre s small span strong sub summary sup table tbody td th thead tr u ul".split(" "));
const attributes = new Set("alt className colSpan height href id loading open rowSpan src title width".split(" "));
type MarkdownTree = ReturnType<typeof markdown.parse>;

// Express an autolink as an ordinary Markdown link for the MDX parser.
// Entities keep literal punctuation out of both Markdown and JSX syntax.
function literalLinkPart(value: string) {
  return value.replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g, char => "&#" + char.charCodeAt(0) + ";");
}

function staticMarkup(node: MarkdownTree | MarkdownTree["children"][number]) {
  if (!node.type.startsWith("mdx")) return;
  const line = node.position?.start.line;
  if ((node.type !== "mdxJsxFlowElement" && node.type !== "mdxJsxTextElement") ||
      !node.name || !tags.has(node.name)) throw new ContentSyntaxError(line);
  if (["img", "br", "hr"].includes(node.name) && node.children.length) throw new ContentSyntaxError(line);
  const props: Record<string, string | boolean> = {};
  for (const attr of node.attributes ?? []) {
    if (attr.type !== "mdxJsxAttribute" || !attributes.has(attr.name)) throw new ContentSyntaxError(line);
    let value = attr.value;
    if (value && typeof value === "object") {
      // MDX also permits a quoted string inside braces, e.g. src={"/uploads/a.png"}.
      const literal = /^(['"])([^'"\\]*)\1$/.exec(value.value.trim());
      if (!literal) throw new ContentSyntaxError(line);
      value = literal[2];
    }
    if (attr.name === "src" || attr.name === "href") {
      if (!value) throw new ContentSyntaxError(line);
      checkUrl(value, attr.position?.start.line ?? line);
    }
    props[attr.name] = value ?? true;
  }
  node.data = { hName: node.name, hProperties: props };
}

function parse(source: string) {
  const plain = markdown.parse(source);
  if (!source.includes("<")) return plain;
  remarkUnderline()(plain);
  // Inspect prose only. Leave fenced/inline code, escaped text, URLs and the stored source intact.
  const edits: { offset: number; length: number; value: string }[] = [];
  let hasMarkup = false;
  visit(plain, (node, index, parent) => {
    const start = node.position?.start.offset;
    if (start === undefined || (node.type !== "html" && node.type !== "text" && node.type !== "link")) return;
    const raw = source.slice(start, node.position?.end.offset);
    if (node.type === "link") {
      const label = node.children[0];
      if (raw.startsWith("<") && raw.endsWith(">") && label?.type === "text") {
        const value = "[" + literalLinkPart(label.value) + "](" + literalLinkPart(node.url) + ")";
        edits.push({ offset: start, length: raw.length, value });
      }
      return;
    }
    if (node.type === "html") {
      if (/^<br\s*\/?>$/i.test(raw) && parent && index !== undefined) {
        // A Markdown hard break would add a second newline in the editor's pre-line preview.
        parent.children[index] = { type: "emphasis", data: { hName: "br" }, children: [], position: node.position };
        edits.push({ offset: start, length: raw.length, value: "<br />" });
      } else hasMarkup = true;
      return;
    }
    if (/<[A-Za-z][\w.:-]*\s+[^<>]*\{/.test(raw)) hasMarkup = true;
    for (const match of raw.matchAll(/<(?=[\d=])/g)) {
      if (match.index && raw[match.index - 1] === "\\") continue;
      edits.push({ offset: start + match.index, length: 1, value: "&lt;" });
    }
  });
  if (!hasMarkup) return plain;
  const parts: string[] = [];
  let offset = 0;
  for (const edit of edits) {
    parts.push(source.slice(offset, edit.offset), edit.value);
    offset = edit.offset + edit.length;
  }
  parts.push(source.slice(offset));
  try {
    const tree = mdx.parse(parts.join(""));
    visit(tree, staticMarkup);
    return tree;
  } catch (error) {
    if (error instanceof ContentSyntaxError) throw error;
    const { line, reason } = error as { line?: number; reason?: string };
    // Unclosed block tags report their opening position only in the parser's reason.
    const opening = reason?.match(/\((\d+):\d+-\d+:\d+\)/);
    throw new ContentSyntaxError(line ?? (opening ? Number(opening[1]) : undefined));
  }
}

/** Use the same parser as publication, without syntax highlighting or rendering MDX attributes. */
export function markdownSearchBody(source: string) {
  const parts: string[] = [];
  let legacy = false;
  function read(node: MarkdownTree | MarkdownTree["children"][number]) {
    if (node.type === "text" || node.type === "inlineCode") {
      parts.push(node.value);
    } else if (node.type === "code") {
      parts.push(" ", node.value, " ");
    } else if ("children" in node) {
      // Formatting and links do not insert whitespace. Paragraphs, cells and breaks do.
      const inline = node.type === "strong" || node.type === "delete" || node.type === "link" ||
        node.type === "linkReference" || (node.type === "emphasis" && node.data?.hName !== "br") ||
        (node.type === "mdxJsxTextElement" && /^(a|b|code|del|em|i|kbd|mark|s|small|span|strong|sub|sup|u)$/.test(node.name ?? ""));
      if (!inline) parts.push(" ");
      node.children.forEach(read);
      if (!inline) parts.push(" ");
    } else {
      parts.push(" ");
    }
  }
  try {
    read(parse(source));
  } catch (error) {
    if (!(error instanceof ContentSyntaxError)) throw error;
    // Older posts can fall back to plain text on the detail page. Match the
    // prose but keep the excerpt as the public snippet for those entries.
    legacy = true;
    read(markdown.parse(source));
  }
  return { text: parts.join("").replace(/\s+/g, " ").trim(), legacy };
}

export function markdownSearchText(source: string) {
  return markdownSearchBody(source).text;
}

function checkLinks() {
  return (tree: MarkdownTree) => {
    visit(tree, node => {
      if (node.type === "link" || node.type === "image" || node.type === "definition")
        checkUrl(node.url, node.position?.start.line);
    });
  };
}

const document = unified()
  .use(checkLinks)
  .use(remarkRehype)
  .use(rehypeSitePaths)
  .use(rehypeSlug)
  .use(rehypeAutolinkHeadings, { behavior: "wrap" });
const page = document().use(rehypePrettyCode, {
  theme: { dark: "github-dark-dimmed", light: "github-light" }, keepBackground: false,
});
const preview = document().use(rehypePrettyCode, { theme: "github-dark-dimmed", keepBackground: true });

export async function renderPreview(source: string, note = false) {
  const tree = await preview.run(parse(source));
  visit(tree, "element", node => {
    if (node.tagName === "img" && typeof node.properties.src === "string")
      node.properties.src = previewImageSrc(node.properties.src, note);
  });
  // The installed HTML serializer uses the preceding version of the HAST type definitions.
  return toHtml(tree as Parameters<typeof toHtml>[0]);
}

/** Same static markup, heading links, paths and highlighting as a direct note visit. */
export async function renderNoteHtml(source: string) {
  const tree = await readingTree(source);
  await prepareReadingImages(tree);
  return toHtml(tree as Parameters<typeof toHtml>[0]);
}

// Direct visits render JSX rather than the reader API's HTML. Cache just the
// parsed and highlighted markup. Each request needs its own mutable tree for
// image dimensions and title handling, never a previous React element.
// Next bundles route handlers and server components separately. Limit both
// to a single in-process budget, and discard it on a deployment or restart.
type ReadingCache = { trees: Map<string, string>; chars: number };
const registry = globalThis as typeof globalThis & { blogReadingCache?: ReadingCache };
const readingCache = registry.blogReadingCache ??= { trees: new Map(), chars: 0 };
const treeBudget = 2 * 1024 * 1024;

async function readingTree(source: string): Promise<Root> {
  const pageTrees = readingCache.trees;
  const cached = pageTrees.get(source);
  if (cached !== undefined) return JSON.parse(cached);
  const tree = await page.run(parse(source));
  // Avoid making a second large allocation for unusually dense documents.
  if (source.length > treeBudget / 2 || pageTrees.has(source)) return tree;
  let nodes = 0;
  visit(tree, () => { if (++nodes > 20_000) return EXIT; });
  if (nodes > 20_000) return tree;
  const snapshot = JSON.stringify(tree, (key, value) => key === "position" ? undefined : value);
  const size = source.length + snapshot.length;
  if (size > treeBudget) return tree;
  while (readingCache.chars + size > treeBudget || pageTrees.size >= 16) {
    const oldest = pageTrees.keys().next().value!;
    readingCache.chars -= oldest.length + pageTrees.get(oldest)!.length;
    pageTrees.delete(oldest);
  }
  pageTrees.set(source, snapshot);
  readingCache.chars += size;
  return tree;
}

export async function renderPage(source: string, articleTitle?: string, images?: Set<string>) {
  const tree = images ? await page.run(parse(source)) : await readingTree(source);
  // Collect rendered destinations, never examples in code or unused definitions.
  if (images) visit(tree, "element", node => {
    if (node.tagName === "img" && typeof node.properties.src === "string") images.add(node.properties.src);
  });
  else await prepareReadingImages(tree);
  // A blog post already has a masthead. Leave notes, previews and the stored Markdown alone.
  const first = tree.children[0];
  if (articleTitle && first?.type === "element" && first.tagName === "h1") {
    let text = "";
    let hasMedia = false;
    let links = 0;
    visit(first, node => {
      if (node.type === "text") text += node.value;
      if (node.type === "element" && node.tagName === "a") links++;
      if (node.type === "element" && (node.tagName === "img" || node.tagName === "br")) hasMedia = true;
    });
    // The autolink plugin wraps a heading once. Keep headings with additional author links.
    if (!hasMedia && links === 1 && text.trim() === articleTitle.trim()) {
      first.tagName = "span";
      first.properties.className = ["sr-only"];
      first.children = [];
    }
  }
  return toJsxRuntime(tree, { Fragment, jsx, jsxs });
}

export async function validatePublication(source: string, images?: Set<string>) {
  try {
    await renderPage(source, undefined, images ?? new Set());
  } catch (error) {
    if (error instanceof ContentSyntaxError) return { error: "syntax", line: error.line } as const;
    return { error: "renderFailed" } as const;
  }
}
