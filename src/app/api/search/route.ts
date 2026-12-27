import { NextRequest, NextResponse } from "next/server";
import { markdownSearchText } from "@/lib/markdown-render";
import { getPublishedArticles, type Article } from "@/lib/data";
import { getNotes } from "@/lib/notes";
import { sitePath } from "@/lib/site-paths";
import { searchQuery } from "@/lib/search-query";

export const dynamic = "force-dynamic";

function preview(article: Article, term: string) {
  const tags = (article.tags ?? []).join(" · ");
  const description = article.excerpt || tags;
  if (article.title.toLowerCase().includes(term) || description.toLowerCase().includes(term)) {
    return { description };
  }
  if (tags.toLowerCase().includes(term)) return { description: tags };

  // Snippets come from text nodes, never raw HTML, comments or link destinations.
  const body = markdownSearchText(article.content);
  const index = body.toLowerCase().indexOf(term);
  if (index < 0) return { description };
  const start = Math.max(0, index - 11);
  const end = index + term.length + 42;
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
    const [{ articles }, notes] = await Promise.all([
      getPublishedArticles({ query, limit: 6 }),
      getNotes(),
    ]);
    const articleResults = articles.map(article => ({
      type: "article" as const,
      title: article.title,
      ...preview(article, normalized),
      href: sitePath(`/articles/${encodeURIComponent(article.slug)}`),
    }));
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
