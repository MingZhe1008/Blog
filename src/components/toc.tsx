"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, List, PanelRightClose } from "lucide-react";
import { useSidebarPreference } from "./sidebar-toggle";

export function TableOfContents({ children }: { children: ReactNode }) {
  const t = useTranslations("post");
  const { collapsed, change } = useSidebarPreference("article-toc", false);
  const [wide, setWide] = useState(false);
  const [open, setOpen] = useState(false);
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  const [active, setActive] = useState(0);
  const nav = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<HTMLUListElement>(null);
  const expanded = wide ? !collapsed : open;

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1220px)");
    const update = () => {
      setWide(media.matches);
      setOpen(false);
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const bar = nav.current;
    const prose = bar?.closest("article")?.querySelector<HTMLElement>(":scope > .prose");
    if (!bar || !prose) return;
    // Use the actual rendered IDs including suffixes on duplicate headings.
    const sections = Array.from(prose.querySelectorAll<HTMLElement>("h2[id], h3[id]")).filter(h => h.id);
    setHeadings(sections);
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = bar.getBoundingClientRect().bottom;
      const body = prose.getBoundingClientRect();
      const distance = Math.max(1, body.height - (window.innerHeight - top));
      const progress = Math.min(1, Math.max(0, (top - body.top) / distance));
      bar.style.setProperty("--reading-progress", String(progress));
      let index = 0;
      for (let i = 1; i < sections.length; i++) {
        if (sections[i].getBoundingClientRect().top > top + 40) break;
        index = i;
      }
      setActive(index);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    observer.observe(prose);
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!nav.current?.contains(event.target as Node)) setOpen(false);
    };
    items.current?.querySelector<HTMLAnchorElement>("[aria-current]")?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    const list = items.current;
    const item = list?.children[active] as HTMLElement | undefined;
    if (!expanded || !list || !item) return;
    const offset = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0 || offset + item.offsetHeight > list.clientHeight) {
      list.scrollTop += offset - list.clientHeight / 2;
    }
  }, [active, expanded, headings]);

  return (
    <nav className="article-toc" ref={nav} aria-label={t("toc")}
      onBlur={event => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (!open) return;
        if (event.key === "Escape") {
          event.preventDefault();
          setOpen(false);
          button.current?.focus();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const links = Array.from(items.current?.querySelectorAll("a") ?? []);
          const current = links.indexOf(document.activeElement as HTMLAnchorElement);
          const next = (current + (event.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
          links[next]?.focus();
        }
      }}>
      {children}
      {headings.length > 0 && <>
        {wide && expanded && <span>{t("section", { current: active + 1, count: headings.length })}</span>}
        <div className="article-toc__panel" data-docked={wide && expanded}>
          <button type="button" ref={button} onClick={() => wide ? change(!collapsed) : setOpen(!open)}
            aria-expanded={expanded} aria-controls="article-toc-items"
            aria-label={wide ? t(collapsed ? "expand" : "collapse") : t("toc")}
            title={wide ? t(collapsed ? "expand" : "collapse") : undefined}>
            <List size={16} aria-hidden="true" />{t("toc")}
            {wide && expanded ? <PanelRightClose size={17} aria-hidden="true" /> : <>
              <span>{active + 1} / {headings.length}</span><ChevronDown size={15} aria-hidden="true" />
            </>}
          </button>
          <ul ref={items} id="article-toc-items" hidden={!expanded}>
            {headings.map((heading, index) => (
              <li key={heading.id}>
                <a className={heading.tagName === "H3" ? "subheading" : undefined}
                  href={`#${encodeURIComponent(heading.id)}`}
                  aria-current={active === index ? "location" : undefined}
                  onClick={event => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    setOpen(false);
                    heading.tabIndex = -1;
                    heading.focus({ preventScroll: true });
                  }}>
                  <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  {heading.textContent}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </>}
    </nav>
  );
}
