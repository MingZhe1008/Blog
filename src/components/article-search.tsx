"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { sitePath } from "@/lib/site-paths";

export function ArticleSearch() {
  const t = useTranslations("blog");
  const params = useSearchParams();
  const router = useRouter();
  const query = params.get("q") ?? "";
  const tag = params.get("tag");
  const [expanded, setExpanded] = useState(!!query);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    if (input.current && input.current !== document.activeElement) input.current.value = query;
    if (query) setExpanded(true);
  }, [query]);
  useEffect(() => () => window.clearTimeout(timer.current), [tag]);

  function search(value: string, delay = 0) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const next = new URLSearchParams();
      if (tag) next.set("tag", tag);
      if (value.trim()) next.set("q", value.trim());
      router.replace("/articles" + (next.size ? "?" + next : ""), { scroll: false });
    }, delay);
  }

  function clear() {
    if (input.current) {
      input.current.value = "";
      input.current.focus();
    }
    search("");
  }

  return <>
    <button className="archive-filter" type="button" aria-expanded={expanded} ref={trigger}
      aria-controls="article-filter" onClick={() => {
        setExpanded(!expanded);
        if (!expanded) requestAnimationFrame(() => input.current?.focus());
      }}>
      <Search size={17} aria-hidden="true" />
      {expanded ? t("closeFilter") : t("filter")}{!expanded && query ? " · 1" : ""}
    </button>
    <form id="article-filter" className="article-filter" role="search" hidden={!expanded}
      action={sitePath("/articles")} onSubmit={event => {
        event.preventDefault();
        search(input.current?.value ?? "");
      }}>
      <label htmlFor="filter-query">{t("only")}</label>
      {tag && <input type="hidden" name="tag" value={tag} />}
      <input ref={input} id="filter-query" type="search" name="q" defaultValue={query}
        autoComplete="off" placeholder={t("search")}
        onChange={event => {
          if (!(event.nativeEvent as InputEvent).isComposing) search(event.target.value, 180);
        }}
        onCompositionEnd={event => search(event.currentTarget.value, 180)}
        onKeyDown={event => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (event.currentTarget.value) clear();
          else { setExpanded(false); trigger.current?.focus(); }
        }} />
      <button type="button" onClick={clear}>{t("clear")}</button>
    </form>
  </>;
}
