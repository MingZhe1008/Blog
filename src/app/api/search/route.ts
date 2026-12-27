import { NextRequest, NextResponse } from "next/server";
import { markdownSearchText } from "@/lib/markdown-render";
import { getPublishedArticles, type Article } from "@/lib/data";
import { getNotes } from "@/lib/notes";
import { sitePath } from "@/lib/site-paths";
import { searchQuery } from "@/lib/search-query";

export const dynamic = "force-dynamic";

// Only carry forward exact sources read from published articles in the last search.
// Deleted and unpublished posts release their space on the next query.
let recentBodies = new Map<string, string>();
const maxCachedChars = 2 * 1024 * 1024;

function preview(article: Article, term: string, bodyText: (article: Article) => string) {
  const tags = (article.tags ?? []).join(" · ");
  const description = article.excerpt || tags;
  if (article.title.toLowerCase().includes(term) || description.toLowerCase().includes(term)) {
    return { description };
  }
  if (tags.toLowerCase().includes(term)) return { description: tags };

  // Snippets come from text nodes, never raw HTML, comments or link destinations.
  const body = bodyText(article);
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
  const query = searchQuery(request.nextUrl.searchParams.get("q"));
  if (!query) return NextResponse.json({ results: [] });
  const normalized = query.toLowerCase();
  try {
    const bodies = new Map<string, string>();
    let chars = 0;
    function bodyText({ content }: Article) {
      const cached = bodies.get(content);
      if (cached !== undefined) return cached;
      const body = recentBodies.get(content) ?? markdownSearchText(content);
      const size = content.length + body.length;
      if (chars + size <= maxCachedChars) {
        bodies.set(content, body);
        chars += size;
      }
      return body;
    }
    const [{ articles }, notes] = await Promise.all([
      getPublishedArticles({ query, limit: 6, bodyText }),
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
      [note.title, ...note.path, ...note.tags].join(" ").toLowerCase().includes(normalized)
    ).slice(0, 6).map(note => ({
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
