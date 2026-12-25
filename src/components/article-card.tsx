import Link from "next/link";
import { Clock3 } from "lucide-react";
import { ArticleCover } from "./article-cover";
import { articleTagLabel } from "@/lib/article-tags";
import type { Article } from "@/lib/data";

export type ArticlePreview = Pick<Article,
  "id" | "title" | "slug" | "coverImage" | "createdAt" | "excerpt" | "tags"
> & { minutes: number };

const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai",
});

export function ArticleCard({ article, minReadLabel }: { article: ArticlePreview; minReadLabel: string }) {
  const date = dateFormat.format(new Date(article.createdAt)).replaceAll("-", ".");
  return (
    <article className="journal-card journal-card--list">
      <Link href={`/articles/${encodeURIComponent(article.slug)}`} className="journal-card__link">
        {article.coverImage && <ArticleCover key={article.coverImage} src={article.coverImage} />}
        <div className="journal-card__body">
          <div className="journal-card__meta">
            <time dateTime={article.createdAt}>{date}</time>
            <span><Clock3 size={13} aria-hidden="true" />{article.minutes} {minReadLabel}</span>
          </div>
          <h2>{article.title}</h2>
          {article.excerpt && <p>{article.excerpt}</p>}
          {!!article.tags?.length && (
            <div className="journal-card__tags">
              {article.tags.slice(0, 4).map(tag => <span key={tag}>{articleTagLabel(tag)}</span>)}
            </div>
          )}
        </div>
      </Link>
    </article>
  );
}
