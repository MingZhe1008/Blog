"use client";

import { IntentLink } from "./intent-link";
import { useLocale } from "next-intl";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownWideNarrow, BookOpen, ChevronDown, FileSearch, History,
  PanelLeftOpen, Search, X,
} from "lucide-react";
import type { NoteSummary } from "@/lib/notes";
import { noteIndex, updatedDay, type NoteFilters, type NoteOrder } from "@/lib/note-index";
import { NoteRail } from "./note-rail";
import { NoteScrollTop } from "./note-scroll-top";
import { NotesOrbit } from "./notes-orbit";
import { NotesTree } from "./notes-tree";
import { SidebarToggle, useSidebarState } from "./sidebar-toggle";

const initial: NoteFilters = { query: "", folder: [], high: false, order: "directory" };

// Kept in the notes layout so switching into the reader doesn't lose the list.
export function useNoteIndex(notes: NoteSummary[]) {
  const [filters, setFilters] = useState(initial);
  const listing = useMemo(() => noteIndex(notes, filters), [notes, filters]);
  const [expanded, setExpanded] = useState(() =>
    new Set(notes.length ? [JSON.stringify(notes[0].path.slice(0, 1))] : []),
  );

  useEffect(() => {
    try {
      if (sessionStorage.getItem("notes-high") === "1") {
        setFilters(value => ({ ...value, high: true }));
      }
    } catch {}
  }, []);

  function update(change: Partial<NoteFilters>) {
    setFilters(value => ({ ...value, ...change }));
    if (change.high !== undefined) {
      try {
        sessionStorage.setItem("notes-high", change.high ? "1" : "0");
      } catch {}
    }
    if (change.folder?.length) {
      const folder = change.folder;
      setExpanded(previous => {
        const next = new Set(previous);
        folder.forEach((_, i) => next.add(JSON.stringify(folder.slice(0, i + 1))));
        return next;
      });
    }
  }

  function toggle(path: string[]) {
    const key = JSON.stringify(path);
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return { filters, listing, expanded, toggle, update };
}

type Props = {
  total: number;
  index: ReturnType<typeof useNoteIndex>;
  mobile: boolean;
  drawerOpen: boolean;
  showDrawer: (open: boolean) => void;
  open: (note: NoteSummary) => void;
  prepare: (note: NoteSummary) => void;
  recent: NoteSummary[];
  pending: boolean;
  feedback: ReactNode;
};

export function NotesOverview({
  total, index, mobile, drawerOpen, showDrawer, open, prepare, recent, pending, feedback,
}: Props) {
  const en = useLocale() === "en";
  const directory = useSidebarState("notes-sidebar");
  const input = useRef<HTMLInputElement>(null);
  const [cursor, setCursor] = useState(-1);
  const { listing: { root, rows, groups }, filters, expanded, toggle, update } = index;
  const { folder, query, high, order } = filters;
  const filtered = !!(folder.length || query.trim() || high);
  const count = (n: number) => en ? n + (n === 1 ? " note" : " notes") : n + " 篇";
  const directoryLabel = en ? "Notes directory" : "笔记目录";
  const clear = en ? "Clear filters" : "清除筛选";
  const orderLabels = {
    directory: en ? "By folder" : "按目录",
    updated: en ? "Updated" : "最近更新",
    title: en ? "By title" : "按标题",
  };

  useEffect(() => {
    function focusSearch(e: KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.altKey || e.metaKey || e.isComposing ||
          document.querySelector("dialog[open]") ||
          (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]"))) return;
      e.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  function change(next: Partial<NoteFilters>) {
    setCursor(-1);
    update(next);
  }
  function choose(next: Partial<NoteFilters>) {
    change(next);
    showDrawer(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function reset() {
    choose({ query: "", folder: [], high: false });
  }

  const nav = (
    <div className="ni-directory">
      <NotesTree root={root} expanded={expanded} toggle={toggle}
        selected={folder} select={folder => choose({ folder })} reset={reset} />
      {recent.length > 0 && (
        <div className="ni-recent">
          <p>{en ? "Recently read" : "最近阅读"}</p>
          {recent.map(n => (
            <IntentLink key={n.id} href={"/notes/" + n.id} onIntent={() => prepare(n)}
              onNavigate={e => { e.preventDefault(); open(n); }}>
              <History size={15} aria-hidden="true" /><span title={n.title}>{n.title}</span>
            </IntentLink>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <main className={"nr nr-index" + (directory.collapsed && !mobile ? " nr-fold" : "")}>
      <div className="nr-title">
        <h1>{en ? "Notes" : "笔记"}</h1>
        <span>{filtered && rows.length + " / "}{count(total)}</span>
        <NotesOrbit />
      </div>
      {mobile ? (
        <NoteRail side="tree" label={directoryLabel} floating visible={drawerOpen}
          dismiss={() => showDrawer(false)}>{nav}</NoteRail>
      ) : (
        <aside className="nr-nav">
          <div className="nr-label">
            {!directory.collapsed && directoryLabel}
            <SidebarToggle collapsed={directory.collapsed} onClick={directory.toggle}
              controls="note-directory" label={directoryLabel} />
          </div>
          <div hidden={directory.collapsed}>{nav}</div>
        </aside>
      )}
      <div className="nr-body" aria-busy={pending}>
        <div className="ni-tools">
          <div className="nr-find" role="search">
            <Search size={18} aria-hidden="true" />
            <input
              ref={input}
              aria-label={en ? "Filter notes" : "筛选笔记"}
              aria-controls="note-results"
              placeholder={en ? "Title, folder or tag" : "搜索标题、目录或标签"}
              autoComplete="off"
              value={query}
              onChange={e => change({ query: e.target.value })}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") {
                  change({ query: "" });
                } else if (e.key === "Enter" && rows.length) {
                  e.preventDefault();
                  open(rows[Math.max(0, cursor)]);
                } else if (rows.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                  e.preventDefault();
                  const next = Math.max(0, Math.min(rows.length - 1, cursor + (e.key === "ArrowDown" ? 1 : -1)));
                  setCursor(next);
                  document.getElementById("note-row-" + rows[next].id)?.scrollIntoView({ block: "nearest", behavior: "instant" });
                }
              }}
              onBlur={() => setCursor(-1)}
            />
            {query ? (
              <button type="button" aria-label={en ? "Clear keywords" : "清除关键词"}
                onClick={() => { change({ query: "" }); input.current?.focus(); }}>
                <X size={16} aria-hidden="true" />
              </button>
            ) : <kbd aria-hidden="true">/</kbd>}
          </div>
          <div className="nr-options">
            <button type="button" className="ni-menu" aria-haspopup="dialog"
              aria-expanded={drawerOpen} aria-controls="nr-tree-rail" onClick={() => showDrawer(true)}>
              <PanelLeftOpen size={17} aria-hidden="true" />{en ? "Folders" : "目录"}
            </button>
            <button type="button" className="nr-filter" aria-pressed={high} onClick={() => change({ high: !high })}>
              {en ? "High frequency" : "只看高频"}<i aria-hidden="true" />
            </button>
            <label className="ni-order">
              <ArrowDownWideNarrow size={17} aria-hidden="true" />
              {orderLabels[order]}<ChevronDown size={13} aria-hidden="true" />
              <select value={order} aria-label={en ? "Sort notes" : "排序方式"}
                onChange={e => change({ order: e.target.value as NoteOrder })}>
                {Object.entries(orderLabels).map(([value, text]) =>
                  <option key={value} value={value}>{text}</option>
                )}
              </select>
            </label>
          </div>
        </div>
        {feedback}
        {filtered && (
          <div className="ni-applied">
            <span role="status">{en ? "Showing" : "匹配"} {rows.length} / {count(total)}</span>
            {folder.length > 0 && (
              <button type="button" onClick={() => choose({ folder: [] })} className="ni-chip">
                <span title={folder.join(" / ")}>{folder.join(" / ")}</span><X size={13} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="ni-reset" onClick={reset}>{clear}</button>
          </div>
        )}
        <div id="note-results">
          {[...groups].map(([name, entries]) => (
            <section key={name}>
              <div className="nr-group">
                <h2>{name || folder.at(-1) || (en ? "All notes" : "全部笔记")}</h2>
                <small>{count(entries.length)}</small>
                {order === "directory" && (
                  <time dateTime={entries[0].updatedAt}>{en ? "Updated" : "最近更新"} {updatedDay(entries[0].updatedAt)}</time>
                )}
              </div>
              {entries.map(n => {
                const location = n.path.slice(order === "directory" ? 1 : 0).join(" / ") ||
                  n.tags.filter(t => t !== "高频" && t !== name).join(" · ");
                return (
                  <IntentLink
                    key={n.id}
                    id={"note-row-" + n.id}
                    href={"/notes/" + n.id}
                    onIntent={() => prepare(n)}
                    className={"nr-row" + (rows[cursor] === n ? " is-active" : "")}
                    onNavigate={e => { e.preventDefault(); open(n); }}
                  >
                    <BookOpen size={19} aria-hidden="true" />
                    <strong title={n.title}>{n.title}</strong>
                    <span className="nr-location" title={location}>{location}</span>
                    {order === "updated" ? (
                      <time dateTime={n.updatedAt}>{updatedDay(n.updatedAt)}</time>
                    ) : n.tags.includes("高频") && (
                      <span className="nr-badge">
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                          <path d="M8 0Q8.7 7.1 15.7 8Q8.7 8.7 8 16Q7.3 8.7.3 8Q7.3 7.1 8 0Z" />
                        </svg>
                        {en ? "High frequency" : "高频"}
                      </span>
                    )}
                  </IntentLink>
                );
              })}
            </section>
          ))}
          {!rows.length && (
            <div className="ni-empty" role="status">
              <FileSearch size={33} aria-hidden="true" />
              <h2>{!total ? (en ? "No published notes yet." : "还没有发布笔记。") :
                (en ? "No matching notes" : "没有找到匹配的笔记")}</h2>
              {total > 0 && <>
                <p>{en ? "Try a different keyword or fewer filters." : "试试其他关键词，或放宽筛选条件。"}</p>
                <button type="button" onClick={reset}>{en ? "View all notes" : "查看全部笔记"}</button>
              </>}
            </div>
          )}
        </div>
      </div>
      <NoteScrollTop reading={false} />
    </main>
  );
}
