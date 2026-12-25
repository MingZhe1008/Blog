"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronRight, Folder, LayoutGrid, BookOpen, List, FileText } from "lucide-react";
import { readDesktopNote } from "./read-desktop-note";
import { sitePath } from "@/lib/site-paths";
import type { NoteSummary } from "@/lib/notes";
import { SidebarToggle, useSidebarState } from "./sidebar-toggle";
import { NotesOrbit } from "./notes-orbit";
import "./desktop-notes.css";

export function useWindowsNotes() {
  const [desktop, set] = useState<boolean>();
  useEffect(() => {
    const platform =
      (navigator as Navigator & { userAgentData?: { platform: string } })
        .userAgentData?.platform ?? navigator.platform;
    if (!/^(Windows|Win32|Win64)$/i.test(platform)) return set(false);
    const query = matchMedia("(width > 800px)");
    const update = () => set(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

type Branch = {
  folders: Map<string, Branch>;
  notes: NoteSummary[];
  count: number;
};
function tree(notes: NoteSummary[]) {
  const branch = (): Branch => ({ folders: new Map(), notes: [], count: 0 });
  const root = branch();
  for (const note of notes) {
    let node = root;
    for (const part of note.path) {
      if (!node.folders.has(part)) node.folders.set(part, branch());
      node = node.folders.get(part)!;
      node.count++;
    }
    node.notes.push(note);
  }
  return root;
}

class ReadingBoundary extends Component<{
  children: ReactNode;
  fallback: ReactNode;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function DesktopNotes({
  notes,
  children,
  remember,
  directory,
}: {
  notes: NoteSummary[];
  children: ReactNode;
  remember: (href: string, article: ReactElement) => void;
  directory: ReturnType<typeof useSidebarState>;
}) {
  const en = useLocale() === "en",
    path = usePathname();
  const index = path === "/notes";
  const note = notes.find(
    (n) => path.replace(/^\/notes\/0+(?=\d)/, "/notes/") === "/notes/" + n.id,
  );
  const all = en ? "All notes" : "全部笔记";
  const [retry, setRetry] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    function cancel() {
      request.current?.abort();
      request.current = null;
      setPending(false);
      setRetry("");
    }
    window.addEventListener("popstate", cancel);
    return () => {
      window.removeEventListener("popstate", cancel);
      request.current?.abort();
    };
  }, []);
  const [high, setHigh] = useState(false);
  const [closed, setClosed] = useState<Set<string>>(
    () =>
      new Set(
        [...tree(notes).folders.keys()]
          .filter((name, i) => note ? name !== note.path[0] : i > 0)
          .map((name) => JSON.stringify([name])),
      ),
  );
  const body = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: Event) => {
      if (!sidebar.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);
  const [items, setItems] = useState<{ el: HTMLElement; depth: number }[]>([]);
  const [active, setActive] = useState("");
  const jump = useRef<() => void>(() => {});
  const current = note?.id;
  useEffect(() => {
    try {
      setHigh(sessionStorage.getItem("notes-high") === "1");
    } catch {}
  }, []);
  function filter(next: boolean) {
    setHigh(next);
    try {
      sessionStorage.setItem("notes-high", next ? "1" : "0");
    } catch {}
  }
  useLayoutEffect(() => {
    if (!note) return;
    setClosed((previous) => {
      const next = new Set(previous);
      note.path.forEach((_, i) =>
        next.delete(JSON.stringify(note.path.slice(0, i + 1))),
      );
      return next;
    });
  }, [note]);
  useEffect(() => {
    const box = nav.current,
      link = box?.querySelector('[aria-current="page"]');
    if (!box || !link || index) return;
    const rect = link.getBoundingClientRect(),
      outer = box.getBoundingClientRect();
    if (rect.top < outer.top) box.scrollTop += rect.top - outer.top;
    else if (rect.bottom > outer.bottom)
      box.scrollTop += rect.bottom - outer.bottom;
  }, [current, closed, index, directory.collapsed, menuOpen]);

  useLayoutEffect(() => {
    const container = body.current;
    if (!container || !note) {
      setItems([]);
      return;
    }
    const headings = Array.from(
      container.querySelectorAll<HTMLElement>(
        `article[data-note-id="${note.id}"] .prose :is(h1,h2,h3,h4,h5,h6)`,
      ),
    ).filter(
      (el) =>
        el.textContent?.trim() && el.textContent.trim() !== note.title.trim(),
    );
    const levels: number[] = [];
    const list = headings.map((el, i) => {
      if (!el.id) el.id = "notes-section-" + i;
      const level = Number(el.tagName[1]);
      while (levels.length && levels[levels.length - 1] >= level) levels.pop();
      levels.push(level);
      el.dataset.noteDepth = String(levels.length - 1);
      return { el, depth: levels.length - 1 };
    });
    setItems(list);
    const narrow = matchMedia("(max-width: 900px)");
    let lockedY = -1;
    function track() {
      if (Math.abs(window.scrollY - lockedY) < 1) return;
      lockedY = -1;
      // Short final sections cannot reach the normal tracking threshold.
      const maxScroll = document.documentElement.scrollHeight - innerHeight;
      if (maxScroll > 0 && maxScroll - scrollY <= 1 && headings.length) {
        setActive(headings[headings.length - 1].id);
        return;
      }
      let found = headings[0];
      for (const el of headings) {
        if (el.getBoundingClientRect().top > (narrow.matches ? 164 : 120)) break;
        found = el;
      }
      setActive(found?.id ?? "");
    }
    function locate() {
      let hash = "";
      try {
        hash = decodeURIComponent(location.hash.slice(1));
      } catch {}
      const target = headings.find((el) => el.id === hash);
      if (target) {
        target.scrollIntoView({ behavior: "instant", block: "start" });
        lockedY = window.scrollY;
        setActive(target.id);
      } else {
        lockedY = -1;
        track();
      }
    }
    jump.current = locate;
    // Layout changes after hydration (outline, fonts, history restoration).
    const initialHash = location.hash;
    let frame = 0;
    let stopped = false;
    const stop = () => {
      stopped = true;
      cancelAnimationFrame(frame);
    };
    locate();
    if (initialHash) {
      document.fonts.ready.then(() => {
        if (stopped) return;
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (!stopped && location.hash === initialHash) locate();
          });
        });
      });
    }
    window.addEventListener("wheel", stop, { once: true });
    window.addEventListener("pointerdown", stop, { once: true });
    window.addEventListener("keydown", stop, { once: true });
    window.addEventListener("hashchange", locate);
    window.addEventListener("scroll", track);
    return () => {
      stop();
      window.removeEventListener("wheel", stop);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
      window.removeEventListener("hashchange", locate);
      window.removeEventListener("scroll", track);
    };
  }, [note, children, path]);
  useEffect(() => {
    const a = document.querySelector(".nr-toc [aria-current]");
    if (a && a.parentElement) {
      const r = a.getBoundingClientRect(),
        b = a.parentElement.getBoundingClientRect();
      if (r.top < b.top || r.bottom > b.bottom)
        a.parentElement.scrollTop += r.top - b.top;
    }
  }, [active, menuOpen, directory.collapsed]);
  // Keep the visible paragraph in place when a column changes width.
  function resize(toggle: () => void) {
    const anchor = Array.from(
      body.current?.querySelectorAll(
        ".prose :is(h1,h2,h3,h4,h5,h6,p,pre,li)",
      ) ?? [],
    ).find((el) => el.getBoundingClientRect().bottom > 100);
    const top = anchor?.getBoundingClientRect().top;
    toggle();
    if (anchor && top !== undefined && window.scrollY > 0)
      requestAnimationFrame(() => {
        if (anchor.isConnected)
          window.scrollBy({
            top: anchor.getBoundingClientRect().top - top,
            behavior: "instant",
          });
      });
  }
  async function go(href: string, restore = false) {
    setMenuOpen(false);
    request.current?.abort();
    request.current = null;
    setPending(false);
    setRetry("");
    if (href !== "/notes" && path !== href && !navigator.onLine) {
      setRetry(href);
      return;
    }
    if (path === href && !restore) {
      history.replaceState(history.state, "", location.pathname);
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    // The index already has its summaries. For a detail, commit only a
    // complete, validated article; never hand a failed request to the router.
    if (href === "/notes") {
      history.pushState(null, "", sitePath(href));
      return;
    }
    const target = notes.find((n) => href === "/notes/" + n.id);
    if (!target) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const article = await readDesktopNote(target, controller.signal);
      if (controller.signal.aborted || request.current !== controller) return;
      remember(href, article);
      if (!restore) history.pushState(null, "", sitePath(href));
    } catch {
      if (!controller.signal.aborted) setRetry(href);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }
  const previous = useRef(path);
  useLayoutEffect(() => {
    if (previous.current !== path) {
      setMenuOpen(false);
      request.current?.abort();
      request.current = null;
      setPending(false);
    }
    if (previous.current !== path && !location.hash)
      window.scrollTo({ top: 0, behavior: "instant" });
    setRetry("");
    previous.current = path;
  }, [path]);
  // Back from another layout can restore a server slot for an older URL.
  // Recover the current entry without appending another history entry.
  useEffect(() => {
    if (!note || children !== null) return;
    // Let popstate cancel the previous click before starting this recovery.
    const timer = window.setTimeout(() => void go(path, true), 0);
    return () => window.clearTimeout(timer);
  }, [path, note, children]);
  function link(n: NoteSummary, row = false) {
    const href = "/notes/" + n.id;
    return (
      <Link
        key={n.id}
        prefetch={false}
        href={href}
        onNavigate={(e) => {
          e.preventDefault();
          go(href);
        }}
        aria-current={current === n.id ? "page" : undefined}
        className={row ? "nr-row" : "nr-leaf"}
      >
        {row && <BookOpen size={19} />}
        {!index && <FileText size={15} aria-hidden="true" />}
        <span>{n.title}</span>
        {row && (
          <small>
            {n.tags
              .filter(
                (t) => t !== "高频" && (t !== n.path[0] || n.path.length === 1),
              )
              .join("　·　")}
          </small>
        )}
      </Link>
    );
  }
  function render(node: Branch, parts: string[] = []): ReactNode {
    return (
      <>
        {[...node.folders].map(([name, folder]) => {
          const next = [...parts, name],
            key = JSON.stringify(next);
          const first = folder.notes[0];
          if (
            folder.count === 1 &&
            first &&
            (first.title === name ||
              (parts.length && first.title.includes(name)))
          )
            return (
              <div key={key} title={next.join(" / ")}>
                {link(first)}
              </div>
            );
          const own = folder.notes.find((n) => n.title === name);
          const open = !closed.has(key);
          return (
            <div key={key}>
              <div className="nr-folder">
                {own && link(own)}
                <button
                  aria-label={name}
                  aria-expanded={open}
                  onClick={() =>
                    setClosed((value) => {
                      const updated = new Set(value);
                      if (open) updated.add(key);
                      else updated.delete(key);
                      return updated;
                    })
                  }
                >
                  {!own && (
                    <>
                      <Folder size={16} />
                      <span>{name}</span>
                      <small>{folder.count}</small>
                    </>
                  )}
                  <ChevronRight size={14} />
                </button>
              </div>
              {open && (
                <div className="nr-branch">
                  {render(
                    { ...folder, notes: folder.notes.filter((n) => n !== own) },
                    next,
                  )}
                </div>
              )}
            </div>
          );
        })}
        {node.notes.map((n) => link(n))}
      </>
    );
  }
  const groups = new Map<string, NoteSummary[]>();
  for (const n of notes) {
    if (high && !n.tags.includes("高频")) continue;
    const key = n.path[0] ?? all;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(n);
  }
  const count = (n: number) =>
    en ? n + " " + (n === 1 ? "note" : "notes") : n + " 篇";
  const toggle = (
    <button
      className="nr-filter"
      aria-pressed={high}
      onClick={() => filter(!high)}
    >
      {en ? "High frequency only" : "只看高频"}
      <i />
    </button>
  );
  const home = (
    <Link
      prefetch={false}
      href="/notes"
      onNavigate={(e) => {
        e.preventDefault();
        go("/notes");
      }}
    >
      {index ? all : en ? "Notes" : "笔记"}
    </Link>
  );
  const section = items.findIndex(({ el }) => el.id === active);
  // Keep author-provided question or chapter numbers throughout the outline.
  const numbered = items.some(({ el }) =>
    /^\s*\d{1,3}(?:[、．)）]|\.(?!\d))/.test(el.textContent ?? ""),
  );
  return (
    <main
      className={`nr ${index ? "nr-index" : "nr-reader"} ${directory.collapsed ? "nr-fold" : ""}`}
      data-reading-surface={index ? undefined : ""}
    >
      {index && <NotesOrbit />}
      {index && (
        <div className="nr-title">
          <h1>{en ? "Notes" : "笔记"}</h1>
          {count(notes.length)}
        </div>
      )}
      <aside ref={sidebar} className="nr-nav">
        {!index && (
          <div className="nr-mobile">
            <span>{items.length > 0 && (en ? `${items.length} ${items.length === 1 ? "section" : "sections"}` : `共 ${items.length} 节`)}</span>
            <button
              ref={menuButton}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="note-directory"
              onClick={() => setMenuOpen(open => !open)}
            >
              <List size={16} aria-hidden="true" />
              {en ? "Directory" : "笔记目录"}
              <ChevronDown size={15} aria-hidden="true" />
            </button>
          </div>
        )}
        {index && !directory.collapsed && (
          <Link
            prefetch={false}
            className="nr-all"
            aria-current={index ? "page" : undefined}
            href="/notes"
            onNavigate={(e) => {
              e.preventDefault();
              go("/notes");
            }}
          >
            <LayoutGrid size={16} />
            {all}
            <small>{notes.length}</small>
          </Link>
        )}
        <div className="nr-label">
          {!directory.collapsed && (en ? "Directory" : index ? "目录" : "笔记目录")}
          <SidebarToggle
            collapsed={directory.collapsed}
            onClick={() => resize(directory.toggle)}
            controls={index ? "public-notes-tree" : "note-directory"}
            label={en ? "notes directory" : "笔记目录"}
          />
        </div>
        <div
          id="note-directory"
          className={menuOpen ? "nr-directory is-open" : "nr-directory"}
          hidden={index && directory.collapsed}
        >
          <nav
            ref={nav}
            id="public-notes-tree"
            aria-label={en ? "Directory" : "目录"}
          >
            {render(tree(notes))}
          </nav>
          {!index && items.length > 0 && (
            <>
              <div className="nr-outline-label">{en ? "On this page" : "本篇目录"}</div>
              <nav id="nr-outline" className="nr-toc" aria-label={en ? "On this page" : "本篇目录"}>
                {items.map(({ el, depth }, i) => (
                  <a
                    key={el.id}
                    href={"#" + encodeURIComponent(el.id)}
                    style={{ paddingInlineStart: 10 + Math.min(3, depth) * 12 }}
                    aria-current={active === el.id ? "location" : undefined}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      const hash = "#" + encodeURIComponent(el.id);
                      if (location.hash !== hash) history.pushState(null, "", hash);
                      setMenuOpen(false);
                      jump.current();
                    }}
                  >
                    {!numbered && (
                      <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    )}
                    {el.textContent}
                  </a>
                ))}
              </nav>
            </>
          )}
        </div>
      </aside>
      <div
        ref={body}
        className="nr-body"
        aria-busy={pending}
        style={items.length > 1 ? {
          "--nr-progress": `${100 * (section + 1) / items.length}%`,
        } as CSSProperties : undefined}
      >
        <div className="nr-feedback">
          {retry && (
            <div className="nr-status" role="alert">
              {retry === path || navigator.onLine
                ? en
                  ? "Could not load note."
                  : "笔记加载失败。"
                : en
                  ? "You are offline. Check your connection."
                  : "网络已断开，请检查连接。"}{" "}
              <button onClick={() => go(retry, retry === path)}>
                {en ? "Retry" : "重试"}
              </button>
            </div>
          )}
          {pending && (
            <div className="nr-status" role="status">
              {en ? "Loading…" : "加载中…"}
            </div>
          )}
        </div>
        {index ? (
          <>
            {[...groups].map(([key, rows], i) => (
              <section key={key}>
                <div className="nr-group">
                  <h2>{key}</h2>
                  {count(rows.length)}
                  {!i && toggle}
                </div>
                {rows.map((n) => link(n, true))}
              </section>
            ))}
            {!groups.size && (
              <div role="status">
                {en ? "No notes found" : "没有找到匹配的笔记"}{" "}
                {high && (
                  <button onClick={() => filter(false)}>
                    {en ? "Clear filters" : "清除筛选"}
                  </button>
                )}
              </div>
            )}
          </>
        ) : note ? (
          <ReadingBoundary
            key={current}
            fallback={
              <div role="alert">
                {en ? "Could not load note." : "笔记加载失败。"}{" "}
                <button onClick={() => location.reload()}>
                  {en ? "Retry" : "重试"}
                </button>{" "}
                {home}
              </div>
            }
          >
            <div className="nr-crumb">
              {home}
              {note.path.map((part, i) => (
                <span key={i}><ChevronRight size={14} aria-hidden="true" />{part}</span>
              ))}
            </div>
            {children}
          </ReadingBoundary>
        ) : (
          <div role="alert">
            {en ? "Note unavailable." : "笔记不存在或已下线。"} {home}
          </div>
        )}
      </div>
    </main>
  );
}
