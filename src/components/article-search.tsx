"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { sitePath } from "@/lib/site-paths";
import { articleListPath } from "@/lib/article-path";

export function useArticleFilter(query: string, tag?: string) {
  const router = useRouter();
  const [value, setValue] = useState(query);
  const [pending, navigate] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    if (document.activeElement !== input.current) setValue(query);
  }, [query, tag]);
  useEffect(() => () => window.clearTimeout(timer.current), [tag]);

  const cancel = () => window.clearTimeout(timer.current);

  function update(next: string, mode: "composing" | "debounce" | "now" = "debounce") {
    setValue(next);
    cancel();
    if (mode === "composing") return;
    const apply = () => navigate(() => router.replace(articleListPath({ tag, query: next }), { scroll: false }));
    if (mode === "now") apply();
    else timer.current = window.setTimeout(apply, 180);
  }

  // A tag click can happen before the debounce fires. Combine it with the current input.
  function select(nextTag?: string) {
    cancel();
    navigate(() => router.push(articleListPath({ tag: nextTag, query: value })));
  }

  return { value, tag, input, update, cancel, select, pending };
}

export function ArticleSearch({ filter }: { filter: ReturnType<typeof useArticleFilter> }) {
  const t = useTranslations("blog");
  const { value, tag, input, update, cancel } = filter;
  return (
    <form className="archive-lookup" role="search" action={sitePath("/articles")}
      aria-label={t("search")} onSubmit={event => {
        event.preventDefault();
        update(value, "now");
      }}>
      <SlidersHorizontal size={16} strokeWidth={1.65} aria-hidden="true" />
      {tag && <input type="hidden" name="tag" value={tag} />}
      <label className="archive-lookup__field">
        <input ref={input} type="search" name="q" value={value} autoComplete="off" aria-label={t("searchHint")}
          onChange={event => update(event.currentTarget.value,
            (event.nativeEvent as InputEvent).isComposing ? "composing" : "debounce")}
          onCompositionStart={cancel}
          onCompositionEnd={event => update(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              update("", "now");
            }
          }} />
        {!value && <span aria-hidden="true"><span>{t("searchHint")}</span><span>{t("search")}</span><span>{t("shortSearch")}</span></span>}
      </label>
      {value && <button type="button" aria-label={t("clear")} onClick={() => {
        update("", "now");
        input.current?.focus();
      }}><X size={16} aria-hidden="true" /></button>}
    </form>
  );
}
