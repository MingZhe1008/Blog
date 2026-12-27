import { createElement, type ReactNode } from "react";
import type { NoteSummary } from "@/lib/notes";
import { sitePath } from "@/lib/site-paths";
import { NoteMeta } from "./note-meta";

// Only reconstruct Markdown elements. Neither the response nor any parsed
// DOM node, attribute list or inline style is mounted in the live document.
const allowed = new Set(
  "a abbr b blockquote br caption code dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img input kbd li mark ol p pre s samp small span strong sub summary sup table tbody td tfoot th thead tr u ul var wbr".split(
    " ",
  ),
);
const omit = new Set([
  "script",
  "style",
  "noscript",
  "object",
  "embed",
  "iframe",
  "template",
  "form",
]);
function safeUrl(value: string | null, base: string, image = false) {
  if (!value) return;
  try {
    const url = new URL(value, base);
    if (url.protocol === "https:" || url.protocol === "http:")
      return value.startsWith("#") ? value : url.href;
    if (!image && ["mailto:", "tel:"].includes(url.protocol)) return url.href;
  } catch {
    return;
  }
}

function markdown(node: Node, base: string, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof HTMLElement)) return null;
  const tag = node.localName;
  if (omit.has(tag)) return null;
  if (!allowed.has(tag)) return node.textContent;
  const props: Record<string, unknown> = { key };
  if (node.title) props.title = node.title;
  if (/^h[1-6]$/.test(tag) && node.id) props.id = node.id;
  if (tag === "a") props.href = safeUrl(node.getAttribute("href"), base);
  if (tag === "img") {
    props.src = safeUrl(node.getAttribute("src"), base, true);
    props.alt = node.getAttribute("alt") ?? "";
    if (!props.src) return props.alt as string;
  }
  if (tag === "input") {
    if (node.getAttribute("type") !== "checkbox") return null;
    Object.assign(props, {
      type: "checkbox",
      checked: node.hasAttribute("checked"),
      disabled: true,
    });
  }
  if (tag === "ol" && node.hasAttribute("start"))
    props.start = (node as HTMLOListElement).start;
  if (tag === "td" || tag === "th") {
    const cell = node as HTMLTableCellElement;
    props.colSpan = cell.colSpan;
    props.rowSpan = cell.rowSpan;
    if (["left", "right", "center"].includes(cell.align))
      props.align = cell.align;
  }
  if (["pre", "code", "span", "figure"].includes(tag)) {
    for (const attr of [
      "data-line",
      "data-highlighted-line",
      "data-rehype-pretty-code-figure",
      "data-language",
      "data-theme",
    ]) {
      if (node.hasAttribute(attr)) props[attr] = node.getAttribute(attr);
    }
    const color = node.style.color,
      backgroundColor = node.style.backgroundColor;
    const rgb = /^rgba?\([\d., %]+\)$/;
    const style: Record<string, string | undefined> = {
      color: rgb.test(color) ? color : undefined,
      backgroundColor: rgb.test(backgroundColor) ? backgroundColor : undefined,
    };
    for (const name of ["--shiki-dark", "--shiki-light"]) {
      const value = node.style.getPropertyValue(name).trim();
      if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) style[name] = value;
    }
    props.style = style;
  }
  if (["br", "hr", "img", "input", "wbr"].includes(tag))
    return createElement(tag, props);
  return createElement(
    tag,
    props,
    Array.from(node.childNodes, (child, i) => markdown(child, base, i)),
  );
}

export class NoteChanged extends Error {}

export async function readDesktopNote(note: NoteSummary, signal: AbortSignal) {
  const response = await fetch(sitePath("/notes/" + note.id), {
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (response.status === 404 || response.status === 410) throw new NoteChanged();
  if (
    !response.ok ||
    response.headers.get("content-type")?.split(";")[0] !== "text/html"
  )
    throw new Error("Note unavailable");
  const source = await response.text();
  signal.throwIfAborted();
  const doc = new DOMParser().parseFromString(source, "text/html");
  const articles = doc.querySelectorAll("article.note-reading[data-note-id]");
  const article = articles[0];
  const prose = article?.querySelector(":scope > .prose");
  const title = article?.querySelector(":scope > header > h1")?.textContent;
  if (
    (!article && doc.querySelector("[data-note-unavailable]")) ||
    (articles.length === 1 && article.getAttribute("data-note-id") === String(note.id) &&
      title && title !== note.title)
  ) throw new NoteChanged();
  if (
    articles.length !== 1 ||
    article.getAttribute("data-note-id") !== String(note.id) ||
    !prose ||
    title !== note.title
  )
    throw new Error("Unexpected note");
  const value = Number(article.getAttribute("data-reading-minutes"));
  const minutes = Number.isSafeInteger(value) && value > 0 ? value : undefined;
  return (
    <article data-note-id={note.id} data-reading-minutes={minutes} className="reading-panel note-reading">
      <header>
        <p className="note-path">{note.path.join(" / ")}</p>
        <h1>{note.title}</h1>
        <NoteMeta tags={note.tags} minutes={minutes} />
      </header>
      <div className="prose">
        {Array.from(prose.childNodes, (node, i) =>
          markdown(node, response.url, i),
        )}
      </div>
    </article>
  );
}
