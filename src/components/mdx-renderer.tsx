import { renderPage } from "@/lib/markdown-render";

export async function MDXContent({ source, articleTitle }: { source: string; articleTitle?: string }) {
  // Keep older entries readable even if they predate the publication check.
  const content = await renderPage(source, articleTitle).catch(() => {
    console.warn("Rendering stored content as plain text");
    return source;
  });
  return <div className="prose">{content}</div>;
}
