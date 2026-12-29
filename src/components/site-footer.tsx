"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { GitHubLink } from "./github-link";
import { useSectionNavigate } from "./section-transition";
export function SiteFooter() {
  const t = useTranslations("common");
  const navigate = useSectionNavigate();
  return <footer className="editorial-footer"><Link href="/" className="wordmark" onNavigate={e => navigate("/", e)}>MingZhe<span>.</span></Link><p>© {new Date().getFullYear()} · {t("poweredBy")}</p><GitHubLink /></footer>;
}
