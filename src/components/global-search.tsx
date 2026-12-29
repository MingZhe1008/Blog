"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LoaderCircle, RotateCcw, Search, X } from "lucide-react";
import { sitePath, appPath } from "@/lib/site-paths";
import { searchQuery } from "@/lib/search-query";
import { useRoutePrefetch } from "./intent-link";
import "./global-search.css";

type SearchResult = {
  type: "article" | "note";
  title: string;
  description: string;
  bodyMatch?: boolean;
  href: string;
};

type SearchState =
  | { status: "idle" | "loading" | "failed" }
  | { status: "ready"; results: SearchResult[] };

export function searchSite(query: string) {
  window.dispatchEvent(new CustomEvent("blog:search", { detail: query }));
}

function Match({ text, term }: { text: string; term: string }) {
  const start = text.toLowerCase().indexOf(term.toLowerCase());
  if (start === -1 || !term) return text;
  const end = start + term.length;
  return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

export function GlobalSearch() {
  const t = useTranslations("search");
  const common = useTranslations("common");
  const router = useRouter();
  const [opening, navigate] = useTransition();
  const inArticles = usePathname().startsWith("/articles");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const [active, setActive] = useState(0);
  const term = searchQuery(query);
  const results = state.status === "ready" ? state.results : [];
  const destination = results[active]?.href;

  useRoutePrefetch(destination ? appPath(destination) : undefined);

  function open(value = "") {
    if (!dialog.current?.open) {
      opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement : trigger.current;
      setQuery(value);
      dialog.current?.showModal();
    }
    input.current?.focus();
    input.current?.select();
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === "f" && !event.isComposing) {
        event.preventDefault();
        open();
      }
    };
    const fromArchive = (event: Event) => open((event as CustomEvent<string>).detail);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blog:search", fromArchive);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blog:search", fromArchive);
    };
  }, []);

  useEffect(() => {
    if (!term || composing) return;
    const controller = new AbortController();
    const { signal } = controller;
    setState({ status: "loading" });
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(sitePath(`/api/search?q=${encodeURIComponent(term)}`), { signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data?.results) || !data.results.every((item: SearchResult) =>
          typeof item?.title === "string" && typeof item.description === "string" &&
          typeof item.href === "string" && (item.type === "note" || item.type === "article") &&
          item.href.startsWith(sitePath(item.type === "note" ? "/notes/" : "/articles/"))
        )) throw new Error();
        if (!signal.aborted) {
          setState({ status: "ready", results: data.results });
          setActive(0);
        }
      } catch {
        if (!signal.aborted) setState({ status: "failed" });
      }
    }, 120);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [term, attempt, composing]);

  function retry() {
    setAttempt(n => n + 1);
    input.current?.focus();
  }

  function choose(result: SearchResult) {
    dialog.current?.close();
    navigate(() => router.push(appPath(result.href)));
  }

  return <>
    <button type="button" ref={trigger} className="search-trigger" onClick={() => open()}
      aria-label={t("open")} aria-haspopup="dialog" aria-keyshortcuts="Control+f">
      {opening ? <LoaderCircle className="motion-safe:animate-spin" size={18} aria-hidden="true" />
        : <Search size={18} strokeWidth={1.65} aria-hidden="true" />}
      <span>{opening ? common("loading") : t(inArticles ? "siteSearch" : "placeholder")}</span><kbd>Ctrl F</kbd>
    </button>
    {opening && <span className="sr-only" role="status">{common("loading")}</span>}
    <dialog ref={dialog} className="search-dialog search-overlay" role="dialog" aria-modal="true" aria-label={t("open")}
      onClose={() => {
        setQuery("");
        setComposing(false);
        setState({ status: "idle" });
        opener.current?.focus({ preventScroll: true });
      }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.current?.close();
      }}>
      <div className="search-dialog__input">
        <Search size={22} strokeWidth={1.65} aria-hidden="true" />
        <input ref={input} type="search" role="combobox" autoComplete="off" value={query}
          placeholder={t("input")} aria-label={t("input")} aria-controls="search-hits"
          aria-expanded={!!results.length} aria-autocomplete="list"
          aria-activedescendant={results[active] ? `search-hit-${active}` : undefined}
          onCompositionStart={() => { setComposing(true); setState({ status: "idle" }); }}
          onCompositionEnd={() => setComposing(false)}
          onChange={event => {
            const value = event.currentTarget.value;
            if (searchQuery(value) !== term) setState({ status: "idle" });
            setQuery(value);
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              dialog.current?.close();
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (results[active]) choose(results[active]);
              else if (state.status === "failed") retry();
            } else if (results.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              const next = (active + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
              setActive(next);
              document.getElementById(`search-hit-${next}`)?.scrollIntoView({ block: "nearest" });
            }
          }} />
        <button type="button" className="search-dialog__esc" onClick={() => dialog.current?.close()} aria-label={t("close")}>
          <kbd>Esc</kbd><X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="search-results">
        <div role="status">
          {!term && <p className="search-status">{t("prompt")}</p>}
          {state.status === "loading" && <p className="search-status">{t("loading")}</p>}
          {state.status === "failed" && <div className="search-status">
            <strong>{t("failed")}</strong><p>{t("retained")}</p>
            <button type="button" onClick={retry}><RotateCcw size={15} aria-hidden="true" />{t("retry")}</button>
          </div>}
          {state.status === "ready" && (!results.length
            ? <p className="search-status">{t("empty")}</p>
            : <span className="sr-only">{t("count", { count: results.length })}</span>)}
        </div>
        <div id="search-hits" role="listbox" aria-label={t("results")}>
          {results.map((result, index) => <button type="button" role="option" key={result.href}
            tabIndex={-1} aria-selected={index === active} id={`search-hit-${index}`}
            onPointerMove={() => setActive(index)} onClick={() => choose(result)}>
            <span><strong><Match text={result.title} term={term} /></strong>
              <small>{result.bodyMatch && t("body") + " · "}<Match text={result.description} term={term} /></small>
            </span>
            <em>{t(result.type)}</em>
          </button>)}
        </div>
      </div>
      {!!term && <div className="search-dialog__help">
        {t("prompt")}
        {results.length > 0 && <span><kbd>↑ ↓</kbd>{t("select")} <kbd>Enter</kbd>{t("enter")}</span>}
      </div>}
    </dialog>
  </>;
}
