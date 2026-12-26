import { NextRequest, NextResponse } from "next/server";
import { getPublishedArticles } from "@/lib/data";
import { noteTitle } from "@/lib/note-labels";
import { getNotes } from "@/lib/notes";
import { sitePath } from "@/lib/site-paths";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  if (!query) return NextResponse.json({ results: [] });
  const normalized = query.toLocaleLowerCase();
  const [{ articles }, notes] = await Promise.all([
    getPublishedArticles({ query, limit: 6 }),
    getNotes(),
  ]);
  const articleResults = articles.map(article => ({
    type: "article" as const,
    title: article.title,
    description: article.excerpt || (article.tags ?? []).join(" · "),
    href: sitePath(`/articles/${encodeURIComponent(article.slug)}`),
  }));
  const noteResults = notes.filter(note =>
    [note.title, ...note.path, ...note.tags, noteTitle(note.title), note.path.join(" / ")].join(" ").toLocaleLowerCase().includes(normalized)
  ).slice(0, 6).map(note => ({
    type: "note" as const,
    title: note.title,
    description: note.path.join(" / ") || note.tags.join(" · "),
    href: sitePath(`/notes/${note.id}`),
  }));
  return NextResponse.json({ results: [...articleResults, ...noteResults].slice(0, 10) });
}
