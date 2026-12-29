"use client";

import { useContext } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, Clock3 } from "lucide-react";
import { ArchiveContext } from "../archive-context";
import { IntentLink as Link } from "@/components/intent-link";
import { useLocale, useTranslations } from "next-intl";
import { GiscusComments } from "@/components/giscus";
import { TableOfContents } from "@/components/toc";
import { articleTagLabel } from "@/lib/article-tags";
import type { Article } from "@/lib/data";

type Neighbor = Pick<Article, "slug" | "title"> | null;

export function PostView({
  article,
  minutes,
  prev,
  next,
  children,
}: {
  article: Pick<Article, "title" | "createdAt" | "tags">;
  minutes: number;
  prev: Neighbor;
  next: Neighbor;
  children: React.ReactNode;
}) {
  const t = useTranslations("post");
  const locale = useLocale();
  const { href } = useContext(ArchiveContext)!;
  const back = (
    <Link href={href} className="essay-back">
      <ArrowLeft size={16} strokeWidth={1.65} aria-hidden="true" />
      {t(href === "/articles" ? "backToArticles" : "backToResults")}
    </Link>
  );

  return (
    <main className="reading-page essay-page" id="essay-top">
      <article className="reading-panel" data-reading-surface>
        <header className="essay-mast">
          <time dateTime={article.createdAt}>
            {new Date(article.createdAt).toLocaleDateString(locale, {
              timeZone: "Asia/Shanghai",
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </time>
          <h1>{article.title}</h1>
          <div className="essay-meta">
            {article.tags?.map(tag => (
              <Link key={tag} href={`/articles?tag=${encodeURIComponent(tag)}`}>
                <span aria-hidden="true">#</span>{articleTagLabel(tag)}
              </Link>
            ))}
            <span><Clock3 size={14} aria-hidden="true" />{minutes} {t("minRead")}</span>
          </div>
        </header>

        <TableOfContents>{back}</TableOfContents>
        {children}

        <div className="essay-exits">
          {back}
          <a href="#essay-top"><ArrowUp size={16} aria-hidden="true" />{t("top")}</a>
        </div>
        {(prev || next) && (
          <nav className="essay-neighbors">
            {prev && (
              <Link rel="prev" href={`/articles/${encodeURIComponent(prev.slug)}`}>
                <span><ArrowLeft size={14} aria-hidden="true" />{t("previous")}</span>
                <p>{prev.title}</p>
              </Link>
            )}
            {next && (
              <Link rel="next" href={`/articles/${encodeURIComponent(next.slug)}`}>
                <span>{t("next")}<ArrowRight size={14} aria-hidden="true" /></span>
                <p>{next.title}</p>
              </Link>
            )}
          </nav>
        )}

        <section className="essay-comments">
          <h2>{t("thoughts")}</h2>
          <GiscusComments />
        </section>
      </article>
    </main>
  );
}
