"use client";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { articleTagLabel } from "@/lib/article-tags";
import type { Article } from "@/lib/data";
import { GitHubLink } from "@/components/github-link";
import { CatTerminal } from "@/components/cat-terminal";
import { ReadingExcerpt } from "@/components/reading-excerpt";
import type { ReadingExcerpt as Excerpt } from "@/lib/reading-excerpts";
import { useHeroEntrance } from "@/components/use-hero-entrance";

export function HomeView({ articles, excerpts, demo }: { articles: Article[]; excerpts: Excerpt[]; demo?: "preview" | "replay" }) {
  const en = useLocale() === "en";
  const heroRef = useHeroEntrance(demo);
  const t = useTranslations("home");
  const topics = [...new Set(articles.flatMap(a => a.tags ?? []))].slice(0, 8);
  return <main className="editorial-page home-page">
    <section ref={heroRef} className="editorial-hero">
      <div>
        <h1>Ming<span>Zhe.</span></h1>
        <p className="hero-intro">{t("bio")}{en && " "}<span>{t("practice")}</span></p>
        <div className="hero-actions"><Link className="primary-link" href="/articles">{t("articles")}</Link><GitHubLink label="GitHub" /></div>
      </div>
      <CatTerminal />
    </section>
    <ReadingExcerpt key={JSON.stringify(excerpts)} excerpts={excerpts} />
    {topics.length > 0 && <section className="topics-section"><p className="eyebrow">{t("topics")}</p><div className="topic-links">{topics.map(tag => <Link key={tag} href={`/articles?tag=${encodeURIComponent(tag)}`}>{articleTagLabel(tag)}</Link>)}</div></section>}
  </main>;
}
