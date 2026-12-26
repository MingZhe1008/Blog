"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, FileText, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { appPath, sitePath } from "@/lib/site-paths";
import { noteTitle } from "@/lib/note-labels";

type SearchResult = { type: "article" | "note"; title: string; description: string; href: string };
type SearchState = "loading" | "ready" | "failed";

export function openSiteSearch() {
  window.dispatchEvent(new Event("blog:search"));
}

export function GlobalSearch() {
  const t = useTranslations("search");
  const router = useRouter();
  const path = usePathname();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<SearchState>("ready");
  const [attempt, setAttempt] = useState(0);
  const term = query.trim();

  useEffect(() => {
    const show = () => { setOpen(true); input.current?.focus(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blog:search", show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blog:search", show);
    };
  }, []);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    const modal = dialog.current;
    if (!open || !modal) return;
    const origin = document.activeElement;
    const previous = origin instanceof HTMLElement && origin !== document.body ? origin : trigger.current;
    modal.showModal();
    input.current?.focus();
    return () => {
      modal.close();
      (previous?.isConnected ? previous : trigger.current)?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    setResults([]);
    setActive(0);
    if (!open || !term) { setStatus("ready"); return; }
    const controller = new AbortController();
    setStatus("loading");
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(sitePath(`/api/search?q=${encodeURIComponent(term)}`), { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data?.results)) throw new Error();
        if (controller.signal.aborted) return;
        setResults(data.results);
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("failed");
      }
    }, 150);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, term, attempt]);

  useEffect(() => {
    dialog.current?.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  }, [active, results]);

  function choose(result: SearchResult) {
    setOpen(false);
    setQuery("");
    router.push(appPath(result.href));
  }

  return <>
    <button type="button" className="search-trigger" ref={trigger} onClick={openSiteSearch}
      aria-haspopup="dialog" aria-label={t("open")}>
      <Search size={17} aria-hidden="true" /><span>{t("label")}</span><kbd>Ctrl F</kbd>
    </button>
    {open && <dialog ref={dialog} className="search-dialog" role="dialog" aria-modal="true" aria-label={t("label")}
      onCancel={event => { event.preventDefault(); setOpen(false); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setOpen(false);
      }}>
      <div className="search-dialog__input">
        <Search size={20} aria-hidden="true" />
        <input ref={input} value={query} onChange={event => setQuery(event.target.value)} placeholder={t("placeholder")}
          aria-label={t("placeholder")} autoComplete="off" type="search"
          role="combobox" aria-controls="site-results" aria-expanded={!!results.length}
          aria-activedescendant={results[active] ? "match-" + active : undefined}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
            if (!results.length) return;
            if (event.key === "ArrowDown") { event.preventDefault(); setActive(i => Math.min(i + 1, results.length - 1)); }
            if (event.key === "ArrowUp") { event.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
            if (event.key === "Enter" && results[active]) { event.preventDefault(); choose(results[active]); }
          }} />
        <button type="button" className="search-dialog__esc" aria-label={t("exit")} onClick={() => setOpen(false)}>
          <span>Esc</span><span>{t("close")}</span>
        </button>
      </div>
      <div className="search-feedback" role="status">
        {!term ? <p className="search-status">{t("prompt")}</p>
          : status === "loading" ? <p className="search-status">{t("loading")}</p>
          : status === "failed" || !results.length ? (
            <div className="search-message">
              <strong>{status === "failed" ? t("failed") : t("empty", { query: term })}</strong>
              <p>{t(status === "failed" ? "check" : "suggest")}</p>
              <button type="button" className="primary-link" onClick={() => {
                if (status === "failed") setAttempt(v => v + 1);
                else setQuery("");
                input.current?.focus();
              }}>{t(status === "failed" ? "retry" : "clear")}</button>
            </div>
          ) : <div className="result-count"><span>{t("label")}</span><span>{t("results", { count: results.length })}</span></div>}
      </div>
      <div id="site-results" className="search-results" role="listbox" aria-label={t("label")}>
        {results.map((result, index) => {
          const Icon = result.type === "note" ? BookOpen : FileText;
          return <button type="button" key={result.href} role="option" aria-selected={index === active} id={"match-" + index}
            tabIndex={-1} className={index === active ? "is-active" : ""}
            onPointerMove={() => setActive(index)} onClick={() => choose(result)}>
            <Icon size={18} aria-hidden="true" />
            <span>
              <strong>{result.type === "note" ? noteTitle(result.title) : result.title}</strong>
              {result.description && <small>{result.description}</small>}
            </span>
            <em>{t(result.type)}</em>
          </button>;
        })}
      </div>
      {!!results.length && <div className="result-foot">
        <span><kbd>↑ ↓</kbd>{t("select")}</span>
        <span><kbd>Enter</kbd>{t("go")}</span>
        <span><kbd>Esc</kbd>{t("exit")}</span>
      </div>}
    </dialog>}
  </>;
}
