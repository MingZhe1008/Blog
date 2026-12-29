"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import { LocaleSwitcher } from "./locale-switcher";
import { GlobalSearch } from "./global-search";
import { sectionOf, useSectionNavigate } from "./section-transition";

const items = [
  ["/", "home"], ["/articles", "articles"], ["/notes", "notes"],
  ["/projects", "projects"], ["/about", "about"],
] as const;

export function Header() {
  const t = useTranslations("common");
  const pathname = usePathname();
  const navigate = useSectionNavigate();
  const section = sectionOf(pathname);
  function visit(href: string, event: { preventDefault(): void }) {
    if (href === "/" && pathname === "/") window.dispatchEvent(new Event("blog:home-revisit"));
    navigate(href, event);
  }
  return <header className="site-header" data-articles={section === "articles" || undefined}><div className="site-header__inner editorial-nav">
    <Link href="/" className="wordmark" aria-label="MingZhe" onNavigate={e => visit("/", e)}>MingZhe<span>.</span></Link>
    <nav className="text-navigation" aria-label={t("navLabel")}>
      {items.map(([href, key]) => {
        const active = sectionOf(href) === section;
        // Fetch the destination as well as its layout before taking the page snapshot.
        return <Link key={href} href={href} prefetch={!active} onNavigate={e => visit(href, e)} aria-current={active ? "page" : undefined}>
          {t(key)}{active && <span className="navigation-line" aria-hidden="true" />}
        </Link>;
      })}
    </nav>
    <GlobalSearch />
    <div className="celestial-tools"><LocaleSwitcher /><ThemeToggle /></div>
  </div></header>;
}
