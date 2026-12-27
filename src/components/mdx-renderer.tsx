import { renderPage } from "@/lib/markdown-render";

export async function MDXContent({ source }: { source: string }) {
  // Keep older entries readable even if they predate the publication check.
  const content = await renderPage(source).catch(() => {
    console.warn("Rendering stored content as plain text");
    return source;
  });
  return <div className="prose">{content}</div>;
}
