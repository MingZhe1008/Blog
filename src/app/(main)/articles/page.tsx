import { getPublishedArticles, getArticleTopics } from "@/lib/data";
import { readingMinutes } from "@/lib/reading-minutes";
import { redirect } from "next/navigation";
import { articleListPath } from "@/lib/article-path";
import { BlogListView } from "./blog-list-view";

export const dynamic = "force-dynamic";

type Param = string | string[] | undefined;
const first = (value: Param) => Array.isArray(value) ? value[0] : value;

export default async function BlogPage({
  searchParams,
}: {
  searchParams: Promise<{ tag?: Param; page?: Param; q?: Param }>;
}) {
  const sp = await searchParams;
  const activeTag = first(sp.tag) || undefined;
  const query = first(sp.q)?.trim() ?? "";
  const rawPage = first(sp.page);
  const page = rawPage && /^\d+$/.test(rawPage) ? Number(rawPage) : 1;

  const { articles, total, totalPages, page: currentPage } = await getPublishedArticles({
    tags: activeTag ? [activeTag] : undefined,
    page,
    limit: 10,
    query,
    searchPreview: true,
  });
  if (rawPage !== undefined && rawPage !== String(currentPage)) {
    redirect(articleListPath({ tag: activeTag, query, page: currentPage }));
  }
  const tags = await getArticleTopics();
  if (activeTag && !tags.includes(activeTag)) tags.push(activeTag);

  return (
    <BlogListView
      articles={articles.map(({ id, title, slug, coverImage, createdAt, excerpt, tags, content }) => ({
        id, title, slug, coverImage, createdAt, excerpt, tags, minutes: readingMinutes(content),
      }))}
      total={total}
      tags={tags}
      activeTag={activeTag}
      page={page}
      totalPages={totalPages}
      query={query}
    />
  );
}
