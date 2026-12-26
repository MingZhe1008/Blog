"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import {
  Component,
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronRight, Folder, LayoutGrid, BookOpen, List, FileText, PanelLeft } from "lucide-react";
import { readDesktopNote } from "./read-desktop-note";
import { sitePath } from "@/lib/site-paths";
import type { IndexNote as NoteSummary } from "@/lib/note-index";
import { isNoteSection, noteTitle, outlineLabel as splitHeading } from "@/lib/note-labels";
import { SidebarToggle, useSidebarState } from "./sidebar-toggle";
import { NoteRail, useNoteLayout, type Rail } from "./note-rail";
import { NotesOrbit } from "./notes-orbit";
import "./desktop-notes.css";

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

function revealCurrent(box: HTMLElement | null) {
  const link = box?.querySelector("[aria-current]");
  if (!box || !link) return;
  const rect = link.getBoundingClientRect();
  const outer = box.getBoundingClientRect();
  if (rect.top < outer.top) box.scrollTop += rect.top - outer.top;
  else if (rect.bottom > outer.bottom) box.scrollTop += rect.bottom - outer.bottom;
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
  const { layout, drawer, setDrawer } = useNoteLayout(index);
  const treeState = useSidebarState("notes-reader-tree");
  const outlineState = useSidebarState("notes-reader-outline");
  const treeFloats = layout !== "wide";
  const outlineFloats = layout === "mobile";
  const treeVisible = treeFloats ? drawer === "tree" : !treeState.collapsed;
  const outlineVisible = outlineFloats ? drawer === "outline" : !outlineState.collapsed;
  const treeLabel = en ? "Notes directory" : "笔记目录";
  const outlineLabel = en ? "On this page" : "本篇目录";
  const note = notes.find(
    (n) => path.replace(/^\/notes\/0+(?=\d)/, "/notes/") === "/notes/" + n.id,
  );
  const all = en ? "All notes" : "全部笔记";
  const [retry, setRetry] = useState("");
  const [pending, setPending] = useState("");
  const returnRow = useRef<{ id: number; scrollY: number } | null>(null);
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (retry) alert.current?.scrollIntoView({ block: "nearest" });
  }, [retry]);
  const request = useRef<AbortController | null>(null);
  const restoring = useRef(false);
  useEffect(() => {
    function cancel() {
      setDrawer(null);
      restoring.current = true;
      request.current?.abort();
      request.current = null;
      setPending("");
      setRetry("");
    }
    window.addEventListener("popstate", cancel);
    return () => {
      window.removeEventListener("popstate", cancel);
      request.current?.abort();
    };
  }, [setDrawer]);
  const [high, setHigh] = useState(false);
  const [closed, setClosed] = useState(() => {
    const activePath = note?.path ?? notes[0]?.path.slice(0, 1) ?? [];
    const initial = new Set<string>();
    for (const { path } of notes) {
      path.forEach((_, i) => {
        const branch = path.slice(0, i + 1);
        if (!branch.every((name, j) => name === activePath[j])) initial.add(JSON.stringify(branch));
      });
    }
    return initial;
  });
  useLayoutEffect(() => {
    try {
      const stored = sessionStorage.getItem("notes-branches");
      if (!stored) return;
      const names: unknown = JSON.parse(stored);
      if (Array.isArray(names) && names.every(name => typeof name === "string")) {
        setClosed(new Set(names));
      }
    } catch { /* The in-memory tree still works when storage is disabled. */ }
  }, []);
  function toggleBranch(key: string, open: boolean) {
    const next = new Set(closed);
    if (open) next.add(key);
    else next.delete(key);
    setClosed(next);
    try {
      sessionStorage.setItem("notes-branches", JSON.stringify([...next]));
    } catch { /* Keep the current selection in memory. */ }
  }
  const body = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const outlineNav = useRef<HTMLElement>(null);
  const anchorJump = useRef(false);
  const toolbar = useRef<HTMLDivElement>(null);
  function readingStart() {
    return (toolbar.current?.getBoundingClientRect().bottom ?? 100) + 24;
  }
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
    if (treeVisible && !index) revealCurrent(nav.current);
  }, [current, closed, index, treeVisible, layout]);

  useEffect(() => {
    if (outlineVisible) revealCurrent(outlineNav.current);
  }, [active, items, outlineVisible, layout]);

  // Header and controls can wrap at different widths or browser zoom levels.
  useLayoutEffect(() => {
    const bar = toolbar.current;
    const main = bar?.closest("main");
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!main || !bar || !header) return;
    const shell = main.closest<HTMLElement>(".public-site");
    const measure = () => {
      main.style.setProperty("--nr-header-height", header.offsetHeight + "px");
      main.style.setProperty("--nr-tools", bar.offsetHeight + "px");
    };
    let previousY = window.scrollY;
    function reveal() {
      shell?.removeAttribute("data-reading-compact");
    }
    function followScroll() {
      const y = Math.max(window.scrollY, 0);
      if (anchorJump.current) {
        previousY = y;
        anchorJump.current = false;
        return;
      }
      if (y <= 100 || y < previousY - 6) reveal();
      else if (y > previousY + 8 && !header?.contains(document.activeElement) && !document.querySelector("dialog[open]")) {
        shell?.setAttribute("data-reading-compact", "");
      } else return;
      previousY = y;
    }
    if (layout === "mobile") {
      window.addEventListener("scroll", followScroll, { passive: true });
      header.addEventListener("focusin", reveal);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(bar);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", followScroll);
      header.removeEventListener("focusin", reveal);
      reveal();
      main.style.removeProperty("--nr-header-height");
      main.style.removeProperty("--nr-tools");
    };
  }, [path, layout]);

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
        isNoteSection(el.textContent ?? "", note.title),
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
    let lockedY = -1;
    let pendingResize = 0;
    function track() {
      if (pendingResize || Math.abs(window.scrollY - lockedY) < 1) return;
      lockedY = -1;
      // Short final sections cannot reach the normal tracking threshold.
      const maxScroll = document.documentElement.scrollHeight - innerHeight;
      if (maxScroll > 0 && maxScroll - scrollY <= 1 && headings.length) {
        setActive(headings[headings.length - 1].id);
        return;
      }
      let found = headings[0];
      const threshold = readingStart();
      for (const el of headings) {
        if (el.getBoundingClientRect().top > threshold) break;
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
        anchorJump.current = true;
        target.scrollIntoView({ behavior: "instant", block: "start" });
        lockedY = window.scrollY;
        setActive(target.id);
      } else {
        lockedY = -1;
        track();
      }
    }
    jump.current = locate;
    // An open drawer may turn into a column on rotation. Re-align only
    // explicit anchor jumps, never snap a reader who has scrolled past one.
    let width = window.innerWidth;
    function realign() {
      if (width === window.innerWidth) return;
      width = window.innerWidth;
      if (lockedY === -1 && !pendingResize) return;
      cancelAnimationFrame(pendingResize);
      // Wait for ResizeObserver to record the new header and toolbar heights.
      pendingResize = requestAnimationFrame(() => {
        pendingResize = requestAnimationFrame(() => {
          pendingResize = 0;
          locate();
        });
      });
    }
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
    window.addEventListener("resize", realign);
    return () => {
      stop();
      cancelAnimationFrame(pendingResize);
      window.removeEventListener("resize", realign);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
      window.removeEventListener("hashchange", locate);
      window.removeEventListener("scroll", track);
    };
  }, [note, children, path]);
  // Keep the visible paragraph in place when a column changes width.
  function toggleRail(side: Rail) {
    const floating = side === "tree" ? treeFloats : outlineFloats;
    if (floating) {
      setDrawer(drawer === side ? null : side);
      return;
    }
    const state = side === "tree" ? treeState : outlineState;
    const threshold = readingStart();
    const anchor = Array.from(
      body.current?.querySelectorAll(
        ".prose :is(h1,h2,h3,h4,h5,h6,p,pre,li)",
      ) ?? [],
    ).find((el) => el.getBoundingClientRect().bottom > threshold);
    const top = anchor?.getBoundingClientRect().top;
    state.toggle();
    requestAnimationFrame(() => {
      const control = state.collapsed ? `#nr-${side}-rail button` : `#nr-${side}-trigger`;
      document.querySelector<HTMLElement>(control)?.focus({ preventScroll: true });
      if (anchor?.isConnected && top !== undefined && window.scrollY > 0) {
        window.scrollBy({
          top: anchor.getBoundingClientRect().top - top,
          behavior: "instant",
        });
      }
    });
  }
  async function go(href: string, restore = false) {
    setDrawer(null);
    request.current?.abort();
    request.current = null;
    setPending("");
    setRetry("");
    if (!restore) restoring.current = false;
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
    setPending(href);
    try {
      const article = await readDesktopNote(target, controller.signal);
      if (controller.signal.aborted || request.current !== controller) return;
      if (index) returnRow.current = { id: target.id, scrollY: window.scrollY };
      remember(href, article);
      if (!restore) history.pushState(null, "", sitePath(href));
    } catch {
      if (!controller.signal.aborted) setRetry(href);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending("");
      }
    }
  }
  const previous = useRef(path);
  useLayoutEffect(() => {
    if (previous.current !== path) {
      setDrawer(null);
      request.current?.abort();
      request.current = null;
      setPending("");
    }
    if (previous.current !== path && !location.hash) {
      const origin = index && returnRow.current;
      if (origin) {
        const row = body.current?.querySelector<HTMLElement>(`[data-index-id="${origin.id}"]`);
        window.scrollTo({ top: origin.scrollY, behavior: "instant" });
        row?.focus({ preventScroll: true });
      } else if (!restoring.current) window.scrollTo({ top: 0, behavior: "instant" });
    }
    setRetry("");
    restoring.current = false;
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
        data-index-id={row ? n.id : undefined}
        className={row ? "nr-row" : "nr-leaf"}
      >
        {row ? <>
          <BookOpen size={17} aria-hidden="true" />
          <span>{noteTitle(n.title)}</span>
          <small className="nr-details">
            {[
              ...n.tags.filter(tag => tag !== "高频" && !n.path.includes(tag) && !n.title.toLowerCase().includes(tag.toLowerCase())),
              n.sections ? en ? `${n.sections} ${n.sections === 1 ? "section" : "sections"}` : n.sections + " 节" : "",
              n.tags.includes("高频") ? en ? "Frequent" : "高频" : "",
            ].filter(Boolean).join(" · ") || n.path.slice(1).join(" / ")}
          </small>
          {n.minutes && <time dateTime={`PT${n.minutes}M`}>{n.minutes}{en ? " min" : " 分钟"}</time>}
        </> : <>
          {!index && <FileText size={15} aria-hidden="true" />}
          <span>{noteTitle(n.title)}</span>
        </>}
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
                  onClick={() => toggleBranch(key, open)}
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
      {en ? "Frequent only" : "只看高频"}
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
  const treeNav = (
    <nav ref={nav} id="public-notes-tree" aria-label={en ? "Directory" : "目录"}>
      {render(tree(notes))}
    </nav>
  );
  const longPath = note && (note.path.length > 3 || note.path.join(" / ").length > 32);
  const crumbs = note && (
    <div className="nr-crumb">
      {home}
      {longPath ? (
        <details key={note.id} className="nr-path-details"
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary aria-label={en ? "Full folder path" : "完整目录路径"}>
            <ChevronRight size={14} aria-hidden="true" />
            <span>{note.path.length > 2 ? note.path[0] + " / … / " + note.path.at(-1) : note.path.join(" / ")}</span>
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <div tabIndex={0}>{note.path.join(" / ")}</div>
        </details>
      ) : note.path.map((part, i) => (
        <span key={i}><ChevronRight size={14} aria-hidden="true" />{part}</span>
      ))}
    </div>
  );
  const feedbackRow = index && (retry || pending)
    ? notes.find(n => (!high || n.tags.includes("高频")) && "/notes/" + n.id === (retry || pending))
    : undefined;
  const feedback = (retry || pending) && (
    <div className="nr-feedback">
      {retry ? (
        <div className="nr-status" role="alert" ref={alert}>
          {retry === path || navigator.onLine
            ? en ? "Could not load note." : "笔记加载失败。"
            : en ? "You are offline. Check your connection." : "网络已断开，请检查连接。"}
          <button type="button" onClick={() => go(retry, retry === path)}>
            {en ? "Retry" : "重试"}
          </button>
        </div>
      ) : (
        <div className="nr-status" role="status">{en ? "Loading…" : "加载中…"}</div>
      )}
    </div>
  );
  const showOutline = items.length > 0 && !outlineFloats && outlineVisible;
  const showTree = !treeFloats && treeVisible;
  return (
    <main
      className={index
        ? `nr nr-index ${directory.collapsed && !treeFloats ? "nr-fold" : ""}`
        : `nr nr-reader ${showTree ? "nr-with-tree" : ""} ${showOutline ? "nr-with-outline" : ""}`}
      data-reading-surface={index ? undefined : ""}
      style={!index && items.length > 1 ? {
        "--nr-progress": `${100 * (section + 1) / items.length}%`,
      } as CSSProperties : undefined}
    >
      {index && <NotesOrbit />}
      {index && (
        <div className="nr-title">
          <h1>{en ? "Notes" : "笔记"}</h1>
          <small>{count(notes.length)}</small>
          {treeFloats && <button
            type="button"
            id="nr-tree-trigger"
            aria-controls="nr-tree-rail"
            aria-expanded={treeVisible}
            aria-haspopup="dialog"
            onClick={() => toggleRail("tree")}
          >
            <PanelLeft size={17} aria-hidden="true" />
            {en ? "Directory" : "目录"}
          </button>}
        </div>
      )}
      {index && !treeFloats ? (
        <aside className="nr-nav">
          {!directory.collapsed && (
            <Link
              prefetch={false}
              className="nr-all"
              aria-current="page"
              href="/notes"
              onNavigate={e => {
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
            {!directory.collapsed && (en ? "Directory" : "目录")}
            <SidebarToggle
              collapsed={directory.collapsed}
              onClick={directory.toggle}
              controls="public-notes-tree"
              label={en ? "notes directory" : "笔记目录"}
            />
          </div>
          <div id="note-directory" className="nr-directory" hidden={directory.collapsed}>
            {treeNav}
          </div>
        </aside>
      ) : (
        <NoteRail
          side="tree"
          label={treeLabel}
          floating={treeFloats}
          visible={treeVisible}
          dismiss={() => toggleRail("tree")}
        >
          {index && <div className="nr-all"><LayoutGrid size={16} aria-hidden="true" />{home}<small>{notes.length}</small></div>}
          {treeNav}
        </NoteRail>
      )}
      <div ref={body} className="nr-body" aria-busy={!!pending}>
        {!index && (
          <div className="nr-toolbar" ref={toolbar}>
            {!showTree && (
              <button
                id="nr-tree-trigger"
                type="button"
                aria-controls="nr-tree-rail"
                aria-expanded={treeVisible}
                aria-haspopup={treeFloats ? "dialog" : undefined}
                onClick={() => toggleRail("tree")}
              >
                <PanelLeft size={16} aria-hidden="true" />
                {en ? "Switch note" : "切换笔记"}
              </button>
            )}
            {!outlineFloats && crumbs}
            {!showOutline && items.length > 0 && (
              <button
                id="nr-outline-trigger"
                type="button"
                aria-controls="nr-outline-rail"
                aria-expanded={outlineVisible}
                aria-haspopup={outlineFloats ? "dialog" : undefined}
                onClick={() => toggleRail("outline")}
              >
                <List size={16} aria-hidden="true" />
                {outlineLabel}
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
        {!feedbackRow && feedback}
        {index ? (
          <>
            {[...groups].map(([key, rows], i) => (
              <section key={key}>
                <div className="nr-group">
                  <h2>{key}</h2>
                  <small>{count(rows.length)}</small>
                  {!i && toggle}
                </div>
                {rows.map(n => (
                  <Fragment key={n.id}>
                    {link(n, true)}
                    {feedbackRow === n && feedback}
                  </Fragment>
                ))}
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
            {outlineFloats && crumbs}
            {children}
          </ReadingBoundary>
        ) : (
          <div role="alert">
            {en ? "Note unavailable." : "笔记不存在或已下线。"} {home}
          </div>
        )}
      </div>
      {!index && items.length > 0 && (
        <NoteRail
          side="outline"
          label={outlineLabel}
          floating={outlineFloats}
          visible={outlineVisible}
          dismiss={() => toggleRail("outline")}
        >
          {items.length > 1 && (
            <div className="nr-position" aria-hidden="true">
              {String(section + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
              <i />
            </div>
          )}
          <nav ref={outlineNav} id="nr-outline" className="nr-toc" aria-label={outlineLabel}>
            {items.map(({ el, depth }) => {
              const title = el.textContent?.trim() ?? "";
              const { number, label } = splitHeading(title);
              return (
                <a
                  key={el.id}
                  data-depth={depth}
                  href={"#" + encodeURIComponent(el.id)}
                  style={{ paddingInlineStart: 12 + Math.min(3, depth) * 12 }}
                  aria-current={active === el.id ? "location" : undefined}
                  aria-label={title}
                  onClick={event => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    const hash = "#" + encodeURIComponent(el.id);
                    if (location.hash !== hash) history.pushState(null, "", hash);
                    setDrawer(null);
                    requestAnimationFrame(() => {
                      jump.current();
                      el.tabIndex = -1;
                      el.focus({ preventScroll: true });
                    });
                  }}
                >
                  {number && <span aria-hidden="true">{number}</span>}
                  {label}
                </a>
              );
            })}
          </nav>
        </NoteRail>
      )}
    </main>
  );
}
