"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, List } from "lucide-react";
import { useSidebarPreference } from "./sidebar-toggle";

export function TableOfContents() {
  const t = useTranslations("post");
  const en = useLocale() === "en";
  const { collapsed, change } = useSidebarPreference("article-toc", true);
  const nav = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [headings, setHeadings] = useState<HTMLElement[]>();
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    // Use rehype-slug's actual IDs, including duplicate suffixes and punctuation.
    const prose = nav.current?.closest("article")?.querySelector(":scope > .prose");
    setHeadings(Array.from(prose?.querySelectorAll<HTMLElement>("h2[id], h3[id]") ?? []).filter(h => h.id));
  }, []);

  useEffect(() => {
    if (collapsed || !headings?.length) return;
    const outside = (event: PointerEvent) => {
      if (!nav.current?.contains(event.target as Node)) change(true);
    };
    const update = () => {
      const top = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
      let active = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top > top + 50) break;
        active = heading;
      }
      setActiveId(active.id);
    };
    update();
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", update);
    };
  }, [collapsed, headings, change]);

  if (headings?.length === 0) return null;
  const count = headings?.length ?? 0;

  return (
    <nav
      ref={nav}
      className="article-toc"
      style={headings ? undefined : { visibility: "hidden" }}
      aria-label={t("toc")}
      onKeyDown={event => {
        if (event.key === "Escape" && !collapsed) {
          change(true);
          button.current?.focus();
        }
      }}
      onBlur={event => {
        if (!collapsed && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) change(true);
      }}
    >
      <span>{en ? `${count} ${count === 1 ? "section" : "sections"}` : `共 ${count} 节`}</span>
      <button type="button" ref={button} onClick={() => change(!collapsed)} aria-expanded={!collapsed} aria-controls="article-toc-items">
        <List size={16} aria-hidden="true" />
        {t("toc")}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <ul id="article-toc-items" hidden={collapsed}>
        {headings?.map(heading => (
          <li key={heading.id}>
            <a
              className={heading.tagName === "H3" ? "subheading" : undefined}
              href={`#${encodeURIComponent(heading.id)}`}
              aria-current={activeId === heading.id ? "location" : undefined}
              onClick={event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                change(true);
                heading.tabIndex = -1;
                heading.focus({ preventScroll: true });
              }}
            >
              {heading.textContent}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
