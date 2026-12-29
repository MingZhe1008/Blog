"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Folder, List, FileText, PanelLeft } from "lucide-react";
import { NoteChanged, readDesktopNote } from "./read-desktop-note";
import { canPrefetch, IntentLink } from "./intent-link";
import { sitePath } from "@/lib/site-paths";
import { sortedFolders } from "@/lib/note-index";
import type { NoteSummary } from "@/lib/notes";
import { useSidebarState } from "./sidebar-toggle";
import { NoteRail, useNoteLayout, type Rail } from "./note-rail";
import { NotesOverview, useNoteIndex } from "./notes-overview";
import { NoteScrollTop } from "./note-scroll-top";

type Branch = {
  folders: Map<string, Branch>;
  notes: NoteSummary[];
  count: number;
};
export const noteLifetime = 30_000;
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
  recentRead,
}: {
  notes: NoteSummary[];
  children: ReactNode;
  remember: (href: string, article: ReactElement, expires: number) => void;
  recentRead: (href: string) => boolean;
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
  const catalog = useNoteIndex(notes);
  const [recentIds, setRecentIds] = useState<number[]>([]);
  const recent = recentIds.flatMap(id => notes.find(n => n.id === id) ?? []);
  const listPosition = useRef({ top: 0, id: 0 });
  const sequence = catalog.listing.rows;
  const rowIndex = sequence.findIndex(n => n.id === note?.id);
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [retry, setRetry] = useState<{ href: string; changed?: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const prepared = useRef<{
    target: NoteSummary;
    controller: AbortController;
    result: Promise<ReactElement>;
    expires: number;
  } | null>(null);
  function clearPrepared() {
    prepared.current?.controller.abort();
    prepared.current = null;
  }
  function prepare(target: NoteSummary) {
    const href = "/notes/" + target.id;
    if (request.current || path === href || recentRead(href)) return;
    if (prepared.current?.target === target && prepared.current.expires > Date.now()) return;
    clearPrepared();
    const controller = new AbortController();
    const result = readDesktopNote(target, controller.signal);
    prepared.current = { target, controller, result, expires: Date.now() + noteLifetime };
    // A speculative failure must not poison the next explicit attempt.
    result.catch(() => {
      if (prepared.current?.controller === controller) prepared.current = null;
    });
  }
  const restoring = useRef(false);
  useEffect(() => {
    function cancel() {
      clearPrepared();
      setDrawer(null);
      restoring.current = true;
      request.current?.abort();
      request.current = null;
      setPending(false);
      setRetry(null);
    }
    window.addEventListener("popstate", cancel);
    return () => {
      window.removeEventListener("popstate", cancel);
      clearPrepared();
      request.current?.abort();
    };
  }, [setDrawer]);

  // A response to an old filter or directory must not open a stale result.
  useEffect(() => {
    clearPrepared();
    request.current?.abort();
    request.current = null;
    setPending(false);
    setRetry(null);
  }, [catalog.filters, notes]);
  // Skip quick menu crossings and defer to any explicit reader intent.
  useEffect(() => {
    if (!index || !sequence.length || catalog.filters.query || pending || retry) return;
    const timer = window.setTimeout(() => {
      if (!prepared.current && canPrefetch()) prepare(sequence[0]);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [index, sequence, catalog.filters.query, pending, retry]);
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
  const outlineNav = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  function readingStart() {
    const bar = toolbar.current;
    const top = bar && getComputedStyle(bar).position === "fixed"
      ? document.querySelector(".site-header") : bar;
    return (top?.getBoundingClientRect().bottom ?? 100) + 24;
  }
  const [items, setItems] = useState<{ el: HTMLElement; depth: number }[]>([]);
  const [active, setActive] = useState("");
  const jump = useRef<() => void>(() => {});
  const current = note?.id;
  useLayoutEffect(() => {
    if (!note) return;
    // Only titles are offered as shortcuts. Opening a note starts at the top.
    setRecentIds(previous => [note.id, ...previous.filter(id => id !== note.id)].slice(0, 3));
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
    const measure = () => {
      const docked = getComputedStyle(bar).position === "fixed";
      main.style.setProperty("--nr-head", header.offsetHeight + "px");
      main.style.setProperty("--nr-tools", docked ? "0px" : bar.offsetHeight + "px");
      main.style.setProperty("--nr-bottom", docked ? bar.offsetHeight + "px" : "0px");
    };
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(bar);
    measure();
    return () => {
      observer.disconnect();
      main.style.removeProperty("--nr-head");
      main.style.removeProperty("--nr-tools");
      main.style.removeProperty("--nr-bottom");
    };
  }, [path]);

  useLayoutEffect(() => {
    const container = body.current;
    if (!container || !note) {
      setItems(previous => previous.length ? [] : previous);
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
    setPending(false);
    setRetry(null);
    if (!restore) restoring.current = false;
    if (path === href && !restore) {
      history.replaceState(history.state, "", location.pathname);
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    // The index already has its summaries. For a detail, commit only a
    // complete, validated article; never hand a failed request to the router.
    if (href === "/notes") {
      clearPrepared();
      history.pushState(null, "", sitePath(href));
      return;
    }
    const target = restore ? note : notes.find((n) => href === "/notes/" + n.id);
    if (!target) return;
    if (!restore && recentRead(href)) {
      clearPrepared();
      if (index) listPosition.current = { top: window.scrollY, id: target.id };
      history.pushState(null, "", sitePath(href));
      return;
    }
    if (!navigator.onLine) {
      setRetry({ href });
      return;
    }
    const ready = prepared.current?.target === target && prepared.current.expires > Date.now() ? prepared.current : null;
    if (!ready) clearPrepared();
    prepared.current = null;
    const controller = ready?.controller ?? new AbortController();
    request.current = controller;
    setPending(true);
    try {
      const article = await (ready?.result ?? readDesktopNote(target, controller.signal));
      if (controller.signal.aborted || request.current !== controller) return;
      if (index) listPosition.current = { top: window.scrollY, id: target.id };
      remember(href, article, ready?.expires ?? Date.now() + noteLifetime);
      if (!restore) history.pushState(null, "", sitePath(href));
    } catch (error) {
      if (!controller.signal.aborted) setRetry({ href, changed: error instanceof NoteChanged });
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
      setDrawer(null);
      request.current?.abort();
      request.current = null;
      setPending(false);
    }
    if (previous.current !== path && !location.hash) {
      if (index) {
        const { top, id } = listPosition.current;
        window.scrollTo({ top, behavior: "instant" });
        document.getElementById("note-row-" + id)?.focus({ preventScroll: true });
      } else if (!restoring.current) {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }
    setRetry(null);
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
  function link(n: NoteSummary) {
    const href = "/notes/" + n.id;
    return (
      <IntentLink
        key={n.id}
        onIntent={() => prepare(n)}
        href={href}
        onNavigate={(e) => {
          e.preventDefault();
          go(href);
        }}
        aria-current={current === n.id ? "page" : undefined}
        className="nr-leaf"
        title={n.title}
      >
        <FileText size={15} aria-hidden="true" />
        <span>{n.title}</span>
      </IntentLink>
    );
  }
  function render(node: Branch, parts: string[] = []): ReactNode {
    return (
      <>
        {sortedFolders(node).map(([name, folder]) => {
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
                      <span title={name}>{name}</span>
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
  const feedback = (
    <div className="nr-feedback">
      {retry && (
        <div className="nr-status" role="alert">
          {retry.changed
            ? (en ? "This note may have changed or been removed." : "笔记可能已改名或下线。")
            : navigator.onLine
              ? (en ? "Could not load note." : "笔记加载失败。")
              : (en ? "You are offline. Check your connection." : "网络已断开，请检查连接。")}{" "}
          <button disabled={refreshing} onClick={() => go(retry.href, retry.href === path)}>
            {en ? "Retry" : "重试"}
          </button>
          {retry.changed && (
            <button disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
              {refreshing ? (en ? "Refreshing…" : "刷新中…") : (en ? "Refresh directory" : "刷新目录")}
            </button>
          )}
        </div>
      )}
      {pending && (
        <div className="nr-status" role="status">
          {en ? "Loading…" : "加载中…"}
        </div>
      )}
    </div>
  );

  if (index) {
    return (
      <NotesOverview
        total={notes.length}
        index={catalog}
        mobile={layout === "mobile"}
        drawerOpen={drawer === "tree"}
        showDrawer={open => setDrawer(open ? "tree" : null)}
        open={n => go("/notes/" + n.id)}
        prepare={prepare}
        recent={recent}
        pending={pending}
        feedback={feedback}
      />
    );
  }

  const home = (
    <Link
      prefetch={false}
      href="/notes"
      className="nr-return"
      aria-label={en ? "Back to notes" : "返回笔记列表"}
      onNavigate={e => {
        e.preventDefault();
        go("/notes");
      }}
    >
      <ChevronLeft size={16} aria-hidden="true" />{en ? "Notes" : "列表"}
    </Link>
  );
  const section = items.findIndex(({ el }) => el.id === active);
  const treeNav = (
    <nav ref={nav} id="public-notes-tree" aria-label={en ? "Directory" : "目录"}>
      {render(tree(notes))}
    </nav>
  );
  const crumbs = note && (
    <div className="nr-crumb">
      {note.path.map((part, i) => (
        <span key={i}>
          {i > 0 && <ChevronRight size={14} aria-hidden="true" />}
          <button type="button" title={part} onClick={() => {
            catalog.update({ query: "", high: false, folder: note.path.slice(0, i + 1) });
            listPosition.current = { top: 0, id: 0 };
            go("/notes");
          }}>{part}</button>
        </span>
      ))}
    </div>
  );
  const showOutline = items.length > 0 && !outlineFloats && outlineVisible;
  const showTree = !treeFloats && treeVisible;
  return (
    <main
      className={`nr nr-reader ${showTree ? "nr-with-tree" : ""} ${showOutline ? "nr-with-outline" : ""}`}
      data-reading-surface=""
      style={items.length > 1 ? {
        "--nr-progress": `${100 * (section + 1) / items.length}%`,
      } as CSSProperties : undefined}
    >
      <NoteRail
        side="tree"
        label={treeLabel}
        floating={treeFloats}
        visible={treeVisible}
        dismiss={() => toggleRail("tree")}
      >
        {treeNav}
      </NoteRail>
      <div ref={body} className="nr-body" aria-busy={pending}>
        <div className="nr-toolbar" ref={toolbar}>
          {home}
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
        {feedback}
        {note ? (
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
            {children && rowIndex >= 0 && sequence.length > 1 && (
              <nav className="nr-adjacent" aria-label={en ? "Adjacent notes" : "相邻笔记"}>
                {[-1, 1].map(step => {
                  const next = sequence[rowIndex + step];
                  if (!next) return null;
                  const href = "/notes/" + next.id;
                  return (
                    <IntentLink key={next.id} onIntent={() => prepare(next)} rel={step < 0 ? "prev" : "next"} href={href}
                      onNavigate={e => { e.preventDefault(); go(href); }}>
                      <small>{step < 0 ? (en ? "Previous" : "上一篇") : (en ? "Next" : "下一篇")}</small>
                      {next.title}
                    </IntentLink>
                  );
                })}
              </nav>
            )}
          </ReadingBoundary>
        ) : (
          <div role="alert" data-note-unavailable="">
            {en ? "Note unavailable." : "笔记不存在或已下线。"} {home}
          </div>
        )}
      </div>
      {note && <NoteScrollTop key={note.id} reading />}
      {items.length > 0 && (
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
            {items.map(({ el, depth }, i) => {
              const title = el.textContent?.trim() ?? "";
              const prefix = title.match(/^(\d{1,3})(?:[、．)）]|\.(?!\d))\s*(?=.)/);
              const number = String(i + 1);
              return (
                <a
                  key={el.id}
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
                    requestAnimationFrame(() => jump.current());
                  }}
                >
                  <span aria-hidden="true">{number.padStart(2, "0")}</span>
                  {prefix ? title.slice(prefix[0].length) : title}
                </a>
              );
            })}
          </nav>
        </NoteRail>
      )}
    </main>
  );
}
