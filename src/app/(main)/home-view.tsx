"use client";
import { IntentLink as Link } from "@/components/intent-link";
import { useTranslations } from "next-intl";
import { GitHubLink } from "@/components/github-link";
import { CatTerminal } from "@/components/cat-terminal";
import { ReadingExcerpt } from "@/components/reading-excerpt";
import type { ReadingExcerpt as Excerpt } from "@/lib/reading-excerpts";
import { useInitialIntro } from "@/components/section-transition";

export function HomeView({ topics, excerpts }: { topics: string[]; excerpts: Excerpt[] }) {
  const intro = useInitialIntro();
  const t = useTranslations("home");
  return <main className="editorial-page">
    <section className="editorial-hero" data-intro={intro || undefined}>
      <div>
        <h1>Ming<span>Zhe.</span></h1>
        <p className="hero-intro">{t("bio")}</p>
        <div className="hero-actions"><Link className="primary-link" href="/articles">{t("articles")}</Link><GitHubLink /></div>
      </div>
      <CatTerminal />
    </section>
    <ReadingExcerpt key={JSON.stringify(excerpts)} excerpts={excerpts} />
    {topics.length > 0 && <section className="topics-section"><p className="eyebrow">{t("topics")}</p><div className="topic-links">{topics.map(tag => <Link key={tag} href={`/articles?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</div></section>}
  </main>;
}
