"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { GitHubLink } from "@/components/github-link";
import { CatTerminal } from "@/components/cat-terminal";
import { ReadingExcerpt } from "@/components/reading-excerpt";
import type { ReadingExcerpt as Excerpt } from "@/lib/reading-excerpts";
import { useHeroEntrance } from "@/components/use-hero-entrance";
import { useSectionNavigate } from "@/components/section-transition";

export function HomeView({ topics, excerpts }: { topics: string[]; excerpts: Excerpt[] }) {
  const heroRef = useHeroEntrance();
  const navigate = useSectionNavigate();
  const t = useTranslations("home");
  return <main className="editorial-page">
    <section ref={heroRef} className="editorial-hero">
      <div>
        <h1>Ming<span>Zhe.</span></h1>
        <p className="hero-intro">{t("bio")}</p>
        <div className="hero-actions"><Link className="primary-link" href="/articles" onNavigate={e => navigate("/articles", e)}>{t("articles")}</Link><GitHubLink /></div>
      </div>
      <CatTerminal />
    </section>
    <ReadingExcerpt key={JSON.stringify(excerpts)} excerpts={excerpts} />
    {topics.length > 0 && <section className="topics-section"><p className="eyebrow">{t("topics")}</p><div className="topic-links">{topics.map(tag => <Link key={tag} href={`/articles?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</div></section>}
  </main>;
}
