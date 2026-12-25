import { getPublishedArticles, getArticleTopics } from "@/lib/data";
import { readingMinutes } from "@/lib/reading-minutes";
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
  const page = Math.max(1, Number.parseInt(first(sp.page) ?? "1", 10) || 1);

  const { articles, total, totalPages } = await getPublishedArticles({
    tags: activeTag ? [activeTag] : undefined,
    page,
    limit: 10,
    query,
    searchPreview: true,
  });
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
