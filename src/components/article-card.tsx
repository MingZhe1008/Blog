import { IntentLink as Link } from "./intent-link";
import { Clock3 } from "lucide-react";
import { ArticleCover } from "./article-cover";
import { articleTagLabel } from "@/lib/article-tags";
import { articleListPath } from "@/lib/article-path";
import type { Article } from "@/lib/data";

export type ArticlePreview = Pick<Article,
  "id" | "title" | "slug" | "coverImage" | "createdAt" | "excerpt" | "tags"
> & { minutes: number };

const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai",
});

export function ArticleCard({ article, minReadLabel, query, cancelFilter, remember }: {
  article: ArticlePreview;
  minReadLabel: string;
  query: string;
  cancelFilter: () => void;
  remember: (id: number) => void;
}) {
  const date = dateFormat.format(new Date(article.createdAt)).replaceAll("-", ".");
  return (
    <article className="journal-card journal-card--list">
      {article.coverImage && <ArticleCover key={article.coverImage} src={article.coverImage} />}
      <div className="journal-card__body">
        <div className="journal-card__meta">
          <time dateTime={article.createdAt}>{date}</time>
          <span><Clock3 size={14} strokeWidth={1.65} aria-hidden="true" />{article.minutes} {minReadLabel}</span>
        </div>
        <h2>
          <Link className="journal-card__link" id={`article-${article.id}`}
            href={`/articles/${encodeURIComponent(article.slug)}`} onNavigate={() => { cancelFilter(); remember(article.id); }}>
            {article.title}
          </Link>
        </h2>
        {article.excerpt && <p>{article.excerpt}</p>}
        {!!article.tags?.length && (
          <div className="journal-card__tags">
            {article.tags.slice(0, 4).map(tag => (
              <Link key={tag} href={articleListPath({ tag, query })} onNavigate={cancelFilter}>{articleTagLabel(tag)}</Link>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
