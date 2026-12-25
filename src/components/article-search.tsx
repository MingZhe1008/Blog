"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { sitePath } from "@/lib/site-paths";
import { GlobalSearch } from "./global-search";

export function ArticleSearch() {
  const t = useTranslations("blog");
  const params = useSearchParams();
  const router = useRouter();
  const query = params.get("q") ?? "";
  const tag = params.get("tag");
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    if (input.current && input.current !== document.activeElement) input.current.value = query;
  }, [query, tag]);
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

  return (
    <div className="archive-lookup">
      <GlobalSearch />
      <form role="search" action={sitePath("/articles")} onSubmit={event => {
        event.preventDefault();
        search(input.current?.value ?? "");
      }}>
        {tag && <input type="hidden" name="tag" value={tag} />}
        <input
          ref={input} type="search" name="q" defaultValue={query}
          aria-label={t("search")} placeholder={t("search")}
          onChange={event => {
            if (!(event.nativeEvent as InputEvent).isComposing) search(event.target.value, 180);
          }}
          onCompositionEnd={event => search(event.currentTarget.value, 180)}
          onKeyDown={event => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              event.currentTarget.value = "";
              search("");
            }
          }}
        />
      </form>
    </div>
  );
}
