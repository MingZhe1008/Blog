"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import { LocaleSwitcher } from "./locale-switcher";
import { GlobalSearch } from "./global-search";
import { ArticleSearch } from "./article-search";
export function Header() {
  const t = useTranslations("common");
  const pathname = usePathname();
  const revisit = pathname === "/" ? () => window.dispatchEvent(new Event("blog:home-revisit")) : undefined;
  return <header className="site-header"><div className="site-header__inner editorial-nav">
    <Link href="/" className="wordmark" aria-label="MingZhe" onNavigate={revisit}>MingZhe<span>.</span></Link>
    <nav className="text-navigation" aria-label={t("navLabel")}>{[["/", "home"], ["/articles", "articles"], ["/notes", "notes"], ["/projects", "projects"], ["/about", "about"]].map(([href, key]) => <Link key={href} href={href} onNavigate={href === "/" ? revisit : undefined} aria-current={(href === "/" ? pathname === href : pathname.startsWith(href)) ? "page" : undefined}>{t(key)}</Link>)}</nav>
    {pathname === "/articles" ? <ArticleSearch /> : <GlobalSearch />}
    <div className="celestial-tools"><LocaleSwitcher /><ThemeToggle /></div>
  </div></header>;
}
