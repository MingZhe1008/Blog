"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArticleCard, type ArticlePreview } from "@/components/article-card";
import { ArticleSearch } from "@/components/article-search";
import { TagFilter } from "@/components/tag-filter";

export function BlogListView({
  articles, total, tags, activeTag, page, totalPages, query,
}: {
  articles: ArticlePreview[];
  total: number;
  tags: string[];
  activeTag?: string;
  page: number;
  totalPages: number;
  query: string;
}) {
  const t = useTranslations("blog");
  const common = useTranslations("common");
  const pageHref = (value: number) => "/articles?" + new URLSearchParams({
    ...(activeTag ? { tag: activeTag } : {}),
    ...(query ? { q: query } : {}), page: String(value),
  }).toString();

  return (
    <main className="archive-page">
      <header className="archive-heading">
        <div>
          <h1>{t("title")}</h1>
          <span aria-live="polite">{t("count", { count: total })}</span>
        </div>
        <TagFilter tags={tags} activeTag={activeTag} allLabel={t("all")} ariaLabel={t("filterLabel")} />
        <ArticleSearch />
      </header>
      {articles.length === 0 ? (
        <div className="archive-empty">
          <p>{query || activeTag || page > 1 ? common("noResults") : t("noArticles")}</p>
          {query && <p>{t("unmatched", { query })}</p>}
          {(query || activeTag || page > 1) && <Link href="/articles">{t("reset")}</Link>}
        </div>
      ) : (
        <section aria-label={t("title")}>
          {articles.map(article => (
            <ArticleCard key={article.id} article={article} minReadLabel={t("minRead")} />
          ))}
        </section>
      )}
      {totalPages > 1 && (
        <nav className="archive-pages" aria-label={t("title")}>
          {page > 1 && <Link rel="prev" href={pageHref(page - 1)}>{t("newer")}</Link>}
          {page < totalPages && <Link rel="next" href={pageHref(page + 1)}>{t("older")}</Link>}
        </nav>
      )}
    </main>
  );
}
