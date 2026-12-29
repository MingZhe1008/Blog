"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import { LocaleSwitcher } from "./locale-switcher";
import { GlobalSearch } from "./global-search";
import { LinkProgress, useMenuPrefetch } from "./intent-link";
import { sectionOf } from "./section-transition";

const items = [
  ["/", "home"], ["/articles", "articles"], ["/notes", "notes"],
  ["/projects", "projects"], ["/about", "about"],
] as const;
const paths = items.map(([href]) => href);

export function Header() {
  const t = useTranslations("common");
  const pathname = usePathname();
  const section = sectionOf(pathname);
  const warm = useMenuPrefetch(paths);
  function revisitHome() {
    if (pathname === "/") window.dispatchEvent(new Event("blog:home-revisit"));
  }
  return <header className="site-header" data-articles={section === "articles" || undefined}><div className="site-header__inner editorial-nav">
    <Link href="/" prefetch={false} className="wordmark" aria-label="MingZhe" onNavigate={revisitHome}>MingZhe<span>.</span><LinkProgress /></Link>
    <nav className="text-navigation" aria-label={t("navLabel")} onPointerEnter={warm} onFocus={warm}>
      {items.map(([href, key]) => {
        const active = sectionOf(href) === section;
        return <Link key={href} href={href} prefetch={false} onNavigate={href === "/" ? revisitHome : undefined} aria-current={active ? "page" : undefined}>
          {t(key)}{active && <span className="navigation-line" aria-hidden="true" />}
          <LinkProgress />
        </Link>;
      })}
    </nav>
    <GlobalSearch />
    <div className="celestial-tools"><LocaleSwitcher /><ThemeToggle /></div>
  </div></header>;
}
