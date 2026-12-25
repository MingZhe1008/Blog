"use client";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { GiscusComments } from "@/components/giscus";
import { TableOfContents } from "@/components/toc";
import type { Article } from "@/lib/data";
import { sitePath } from "@/lib/site-paths";
import { articleTagLabel } from "@/lib/article-tags";

export function PostView({
  article,
  minutes,
  prev,
  next,
  children,
}: {
  article: Article;
  minutes: number;
  prev: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
  children: React.ReactNode;
}) {
  const t = useTranslations("post");
  const locale = useLocale();

  return (
    <main className="reading-page min-h-screen">
      <div className="max-w-5xl mx-auto px-6 pt-8 pb-24">
        <Link
          href="/articles"
          className="inline-block font-ui text-xs text-text-muted hover:text-accent transition-colors mb-12"
        >
          {t("backToArticles")}
        </Link>

        <div className="flex gap-10 lg:gap-16">
          <article className="reading-panel flex-1 min-w-0">
            <header className="mb-12">
              <p className="font-ui text-xs text-text-muted tracking-wide uppercase mb-3">
                {new Date(article.createdAt).toLocaleDateString(locale, {
                  timeZone: "Asia/Shanghai",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </p>
              <h1 className="font-display text-4xl md:text-5xl font-black text-text-primary leading-tight mb-4">
                {article.title}
              </h1>
              <div className="flex items-center gap-3 flex-wrap">
                {(article.tags ?? []).map((tag) => (
                  <a
                    key={tag}
                    href={sitePath(`/articles?tag=${encodeURIComponent(tag)}`)}
                    className="font-ui text-xs text-accent bg-accent/10 px-2.5 py-0.5 rounded-full hover:bg-accent/20 transition-colors"
                  >
                    {articleTagLabel(tag)}
                  </a>
                ))}
                <span className="font-ui text-xs text-text-muted ml-auto">
                  ~{minutes}{" "}
                  {t("minRead")}
                </span>
              </div>
            </header>

            {/* Server-rendered MDX content */}
            {children}

            <hr className="my-16" />

            <nav className="grid grid-cols-2 gap-8">
              {prev ? (
                <Link
                  href={`/articles/${encodeURIComponent(prev.slug)}`}
                  className="group p-4 rounded-lg border border-border hover:border-border-hover transition-colors"
                >
                  <span className="font-ui text-xs text-text-muted">← {t("previous")}</span>
                  <p className="font-ui text-sm text-text-secondary group-hover:text-accent transition-colors mt-1 line-clamp-1">
                    {prev.title}
                  </p>
                </Link>
              ) : (
                <div />
              )}
              {next ? (
                <Link
                  href={`/articles/${encodeURIComponent(next.slug)}`}
                  className="group p-4 rounded-lg border border-border hover:border-border-hover transition-colors text-right"
                >
                  <span className="font-ui text-xs text-text-muted">{t("next")} →</span>
                  <p className="font-ui text-sm text-text-secondary group-hover:text-accent transition-colors mt-1 line-clamp-1">
                    {next.title}
                  </p>
                </Link>
              ) : (
                <div />
              )}
            </nav>

            <section className="mt-16 pt-12 border-t border-border">
              <h2 className="font-display text-lg font-bold mb-6">{t("thoughts")}</h2>
              <GiscusComments />
            </section>
          </article>

          <aside className="hidden lg:block w-56 shrink-0">
            <TableOfContents content={article.content} />
          </aside>
        </div>
      </div>
    </main>
  );
}
