"use client";

import { IntentLink as Link, useRoutePrefetch } from "@/components/intent-link";
import { useTranslations } from "next-intl";
import { RotateCcw, Search, SearchX } from "lucide-react";
import { ArticleCard, type ArticlePreview } from "@/components/article-card";
import { ArticleSearch, useArticleFilter } from "@/components/article-search";
import { searchSite } from "@/components/global-search";
import { TagFilter } from "@/components/tag-filter";
import { articleListPath } from "@/lib/article-path";
import { useArchivePosition } from "./archive-context";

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
  const filter = useArticleFilter(query, activeTag);
  const pageHref = (value: number) => articleListPath({ tag: activeTag, query, page: value });
  const remember = useArchivePosition(pageHref(page));
  const filtered = !!(query || activeTag);
  const first = articles[0];
  useRoutePrefetch(filtered || page > 1 ? "/articles"
    : first && !filter.value ? `/articles/${encodeURIComponent(first.slug)}` : undefined);

  return (
    <main className="archive-page" aria-busy={filter.pending}>
      <header className="archive-heading">
        <div className="archive-title">
          <h1>{t("title")}</h1>
          <span aria-live="polite">{filter.pending ? common("loading") : t("count", { count: total })}</span>
        </div>
        <ArticleSearch filter={filter} />
        <div className="archive-filters">
          <TagFilter tags={tags} activeTag={activeTag} ariaLabel={t("filterLabel")}
            query={filter.value} onSelect={filter.select} />
          {filtered && <Link href="/articles" className="archive-reset" onNavigate={filter.cancel}>
            <RotateCcw size={14} aria-hidden="true" />{t("resetShort")}
          </Link>}
        </div>
      </header>
      {!articles.length ? (
        <div className="archive-empty" role="status">
          <SearchX size={28} strokeWidth={1.65} aria-hidden="true" />
          <h2>{filtered ? common("noResults") : t("noArticles")}</h2>
          {filtered && <>
            <p>{t("emptyHint")}</p>
            <div>
              <Link href="/articles" onNavigate={filter.cancel}>{t("reset")}</Link>
              {query && <button type="button" onClick={() => searchSite(query)}>
                {t("expandSearch")}<Search size={15} aria-hidden="true" />
              </button>}
            </div>
          </>}
        </div>
      ) : (
        <section aria-label={t("title")}>
          {articles.map(article => (
            <ArticleCard key={article.id} article={article} minReadLabel={t("minRead")}
              query={filter.value} cancelFilter={filter.cancel} remember={remember} />
          ))}
        </section>
      )}
      {totalPages > 1 && (
        <nav className="archive-pages" aria-label={t("title")}>
          {page > 1 && <Link rel="prev" href={pageHref(page - 1)} onNavigate={filter.cancel}>{t("newer")}</Link>}
          <span>{page} / {totalPages}</span>
          {page < totalPages && <Link rel="next" href={pageHref(page + 1)} onNavigate={filter.cancel}>{t("older")}</Link>}
        </nav>
      )}
    </main>
  );
}
