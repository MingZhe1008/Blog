import { NextRequest, NextResponse } from "next/server";
import { markdownSearchBody, markdownSearchText } from "@/lib/markdown-render";
import { getPublishedArticles, type Article } from "@/lib/data";
import { getNotes } from "@/lib/notes";
import { sitePath } from "@/lib/site-paths";
import { searchQuery } from "@/lib/search-query";

export const dynamic = "force-dynamic";

// Only carry forward exact sources read from published articles in the last search.
// Deleted and unpublished posts release their space on the next query.
type Body = ReturnType<typeof markdownSearchBody>;
let recentBodies = new Map<string, Body>();
const maxCachedChars = 2 * 1024 * 1024;

function preview(article: Article, term: string, bodyText: (article: Article) => Body) {
  const tags = (article.tags ?? []).join(" · ");
  const description = article.excerpt || tags;
  if (article.title.toLowerCase().includes(term) || description.toLowerCase().includes(term)) {
    return { description };
  }
  if (tags.toLowerCase().includes(term)) return { description: tags };

  // Snippets come from text nodes, never raw HTML, comments or link destinations.
  const { text: body, legacy } = bodyText(article);
  if (legacy) return { description };
  const index = body.toLowerCase().indexOf(term);
  if (index < 0) return { description };
  let start = Math.max(0, index - 11);
  let end = index + term.length + 42;
  // Keep both halves of a supplementary character at either snippet boundary.
  if (start && /[\uDC00-\uDFFF]/.test(body.charAt(start))) start--;
  if (/[\uDC00-\uDFFF]/.test(body.charAt(end))) end++;
  return {
    bodyMatch: true,
    description: (start ? "…" : "") + body.slice(start, end) + (end < body.length ? "…" : ""),
  };
}

export async function GET(request: NextRequest) {
  const raw = searchQuery(request.nextUrl.searchParams.get("q"));
  if (!raw) return NextResponse.json({ results: [] });
  try {
    // Keep pasted, formatted phrases searchable without matching raw markup.
    const query = /(\*\*|__|~~|`).+?\1/.test(raw) ? markdownSearchText(raw) || raw : raw;
    const normalized = query.toLowerCase();
    const bodies = new Map<string, Body>();
    let chars = 0;
    function bodyText({ content }: Article) {
      const cached = bodies.get(content);
      if (cached !== undefined) return cached;
      const body = recentBodies.get(content) ?? markdownSearchBody(content);
      const size = content.length + body.text.length;
      if (chars + size <= maxCachedChars) {
        bodies.set(content, body);
        chars += size;
      }
      return body;
    }
    const [{ articles }, notes] = await Promise.all([
      getPublishedArticles({ query, limit: 6, bodyText: article => bodyText(article).text }),
      getNotes(),
    ]);
    const articleResults = articles.map(article => ({
      type: "article" as const,
      title: article.title,
      ...preview(article, normalized, bodyText),
      href: sitePath(`/articles/${encodeURIComponent(article.slug)}`),
    }));
    recentBodies = bodies;
    const noteResults = notes.filter(note =>
      [note.title, ...note.path, ...note.tags].some(field => field.toLowerCase().includes(normalized))
    ).sort((a, b) => Number(b.title.toLowerCase().includes(normalized)) - Number(a.title.toLowerCase().includes(normalized)))
      .slice(0, 6).map(note => ({
      type: "note" as const,
      title: note.title,
      description: [...note.path, ...note.tags].join(" · "),
      href: sitePath(`/notes/${note.id}`),
    }));
    return NextResponse.json({ results: [...articleResults, ...noteResults].slice(0, 10) });
  } catch {
    console.error("Public search unavailable");
    return NextResponse.json({ error: "searchUnavailable" }, { status: 503 });
  }
}
