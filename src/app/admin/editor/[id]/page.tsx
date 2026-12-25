import { ArticleEditor } from "@/components/article-editor";
import { getArticleById } from "@/lib/data";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const article = await getArticleById(Number(id));
  if (!article) notFound();

  return <ArticleEditor key={article.id} article={article} />;
}
