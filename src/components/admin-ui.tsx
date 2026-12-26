"use client";
import { createContext, useContext, useState, useRef, useEffect, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@heroui/react/button";
import { SearchField } from "@heroui/react/search-field";
import { ToggleButtonGroup } from "@heroui/react/toggle-button-group";
import { ToggleButton } from "@heroui/react/toggle-button";
import { ArrowDownWideNarrow, ArrowUpWideNarrow, Menu, Search, X, Sun, Moon, SearchX, Plus } from "lucide-react";
import Link from "next/link";
export { Button };

type Tone = "dark" | "light" | "system";
export const ShellContext = createContext({
  open: () => {},
  tone: "light" as Tone,
  dark: false,
  setTone: (_tone: Tone) => {},
});
export const useEnglish = () => useLocale() === "en";
export function Surface({ children, open = () => {} }: { children: ReactNode; open?: () => void }) {
  const [tone, set] = useState<Tone>("light"),
    [system, sync] = useState(false),
    [error, report] = useState(false);
  const en = useEnglish();
  useEffect(() => {
    const m = matchMedia("(prefers-color-scheme:dark)");
    function load() {
      sync(m.matches);
      try {
        const v = localStorage.getItem("admin-appearance");
        if (v === "dark" || v === "light" || v === "system") set(v);
      } catch {}
    }
    load();
    m.addEventListener("change", load);
    return () => m.removeEventListener("change", load);
  }, []);
  function setTone(v: Tone) {
    try {
      localStorage.setItem("admin-appearance", v);
      set(v);
      report(false);
    } catch {
      report(true);
    }
  }
  const dark = tone === "system" ? system : tone === "dark";
  return (
    <ShellContext.Provider value={{ tone, dark, setTone, open }}>
      <div className="mz-root" data-tone={dark ? "dark" : "light"}>
        <div className="mz-stage">
          {error && (
            <p role="alert">
              {en ? "Enable browser storage to save appearance." : "无法保存外观，请检查浏览器存储权限。"}
            </p>
          )}
          {children}
        </div>
      </div>
    </ShellContext.Provider>
  );
}
export function IconButton({
  label,
  children,
  className = "icon",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={className} title={label} aria-label={label} {...props}>
      {children}
    </button>
  );
}
export function ThemeButton() {
  const en = useEnglish(),
    { dark, setTone } = useContext(ShellContext);
  return (
    <IconButton
      className="round theme-light"
      label={dark ? (en ? "Light mode" : "切换为浅色") : en ? "Dark mode" : "切换为深色"}
      onClick={() => setTone(dark ? "light" : "dark")}
    >
      {dark ? <Sun /> : <Moon />}
    </IconButton>
  );
}
export function Dialog({
  title,
  children,
  close,
  busy = false,
  large = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
  large?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    en = useEnglish();
  useEffect(() => {
    const el = ref.current!;
    const opener = document.activeElement;
    el.showModal();
    const viewport = window.visualViewport;
    const measure = () => {
      if (!viewport || viewport.scale !== 1) return;
      el.style.setProperty("--dialog-space", Math.max(0, viewport.height - 16) + "px");
      el.style.setProperty("--dialog-top", viewport.offsetTop + "px");
      el.style.setProperty("--dialog-bottom", Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px");
      if (el.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: "nearest" });
    };
    measure();
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    return () => {
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
      el.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className="mz-dialog"
      data-size={large ? "large" : undefined}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="spread">
        <h2>{title}</h2>
        <IconButton label={en ? "Close" : "关闭"} disabled={busy} onClick={close}>
          <X />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
export function useLibrary() {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(0),
    [search, toggle] = useState(false),
    [oldest, sort] = useState(false);
  const term = query.trim().toLowerCase();
  return {
    query,
    setQuery,
    filter,
    setFilter,
    search,
    toggle,
    oldest,
    sort,
    reset() {
      setFilter(0);
      setQuery("");
      toggle(false);
    },
    matches(...values: string[]) {
      return values.some((v) => v.toLowerCase().includes(term));
    },
  };
}
type Library = ReturnType<typeof useLibrary>;
export function Heading({
  title,
  count,
  unit,
  action,
  lib,
  placeholder,
}: {
  title: string;
  count: number;
  unit: string;
  action: ReactNode;
  lib: Library;
  placeholder: string;
}) {
  const en = useEnglish(),
    ctx = useContext(ShellContext);
  const searchTools = useRef<HTMLDivElement>(null);
  function close() {
    lib.toggle(false);
    lib.setQuery("");
    searchTools.current?.querySelector("button")?.focus({ preventScroll: true });
  }
  return (
    <>
      <div className="top">
        <div className="title">
          <IconButton label={en ? "Open menu" : "展开主菜单"} className="icon mobile" onClick={ctx.open}>
            <Menu />
          </IconButton>
          <h1>{title}</h1>
          <span>
            {count} {unit}
          </span>
        </div>
        <div className="tools" ref={searchTools}>
          <IconButton
            label={placeholder}
            className="round"
            aria-expanded={lib.search}
            onClick={() => (lib.search ? close() : lib.toggle(true))}
          >
            <Search />
          </IconButton>
          <ThemeButton />
          {action}
        </div>
      </div>
      {lib.search && (
        <SearchField
          className="searchbox h"
          aria-label={placeholder}
          value={lib.query}
          onChange={lib.setQuery}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
        >
          <Search />
          <SearchField.Input autoFocus placeholder={placeholder} />
          <IconButton className="icon sm" label={en ? "Close search" : "关闭搜索"} onClick={close}>
            <X />
          </IconButton>
        </SearchField>
      )}
    </>
  );
}
export function Filters({ lib, counts, labels }: { lib: Library; counts: number[]; labels?: string[] }) {
  const en = useEnglish(),
    t = useTranslations("admin");
  return (
    <ToggleButtonGroup
      aria-label={en ? "Filter by status" : "按状态筛选"}
      selectionMode="single"
      disallowEmptySelection
      className={"segments" + (counts.length > 3 ? " many" : "")}
      selectedKeys={[String(lib.filter)]}
      onSelectionChange={(keys) => {
        const key = Array.from(keys)[0];
        if (key !== undefined) lib.setFilter(Number(key));
      }}
    >
      {(labels ?? [en ? "All" : "全部", t("draft"), t("published")]).map((v, i) => (
        <ToggleButton id={String(i)} key={i}>
          {v}
          <small>{counts[i]}</small>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
export function Sort({ lib }: { lib: Library }) {
  const en = useEnglish(),
    name = lib.oldest ? (en ? "Oldest first" : "最早更新") : en ? "Latest first" : "最近更新";
  return (
    <IconButton className="textlink sm note-sort" label={name} onClick={() => lib.sort(!lib.oldest)}>
      {lib.oldest ? <ArrowUpWideNarrow /> : <ArrowDownWideNarrow />}
      <span className="sort-name">{name}</span>
    </IconButton>
  );
}
export function Status({ live, children }: { live: boolean; children?: ReactNode }) {
  const t = useTranslations("admin");
  return <span className={live ? "state live" : "state"}>{children ?? t(live ? "published" : "draft")}</span>;
}
export function Tags({ tags, dirs = [] }: { tags: string[]; dirs?: string[] }) {
  const path = new Set(dirs.map(name => name.toLowerCase()));
  const labels = [...new Set(tags)].filter(tag => !path.has(tag.toLowerCase()));
  return labels.length ? (
    <span className="byline">
      {labels.slice(0, 3).map(v => (
        <span key={v}>
          {v}
        </span>
      ))}
    </span>
  ) : null;
}
export function DateLabel({ value, full = false }: { value: string; full?: boolean }) {
  const date = new Date(value).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
  return (
    <time dateTime={value} title={date} className={full ? "" : "when"}>
      {full ? date : date.slice(5).replace("-", "/")}
    </time>
  );
}
export function Create({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="major sm">
      <Plus />
      {label}
    </Link>
  );
}
export function Empty({ lib, message }: { lib: Library; message: string }) {
  const en = useEnglish(),
    filtered = !!lib.query || !!lib.filter;
  return (
    <div className="empty">
      <SearchX />
      <h3>{filtered ? (en ? "No matching items" : "没有匹配的内容") : message}</h3>
      {filtered && (
        <button className="soft" onClick={lib.reset}>
          {en ? "Clear filters" : "清除筛选"}
        </button>
      )}
    </div>
  );
}
export function useUnsaved(dirty: boolean) {
  const saved = useRef(false);
  const en = useEnglish();
  useEffect(() => {
    if (!dirty) return;
    const discard = () => confirm(en ? "Discard unsaved changes?" : "放弃未保存的修改？");
    const unload = (e: BeforeUnloadEvent) => {
      if (!saved.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    function traverse(e: Event) {
      const event = e as Event & { navigationType?: string; destination?: { sameDocument?: boolean } };
      if (
        !saved.current &&
        event.cancelable &&
        event.navigationType === "traverse" &&
        event.destination?.sameDocument &&
        !discard()
      )
        event.preventDefault();
    }
    const leave = (e: MouseEvent) => {
      const link = (e.target as Element)?.closest?.("a");
      if (
        saved.current ||
        !link ||
        link.target === "_blank" ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.button !== 0
      )
        return;
      if (!discard()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    navigation?.addEventListener("navigate", traverse);
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => {
      navigation?.removeEventListener("navigate", traverse);
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty, en]);
  return saved;
}
