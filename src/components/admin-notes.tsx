"use client";
import {
  Heading,
  Create,
  IconButton,
  Filters,
  Sort,
  Status,
  Tags,
  Dialog,
  DateLabel,
  Empty,
  useLibrary,
} from "./admin-ui";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Ellipsis,
  NotebookPen,
  ListTree,
  PanelLeftOpen,
  PanelLeftClose,
  ChevronsDownUp,
} from "lucide-react";
import type { NoteSummary, NoteTreeChange } from "@/lib/notes";
import { moveNote, moveFolder, manageNoteTree } from "@/server-actions/notes";
type Branch = { path: string[]; folders: Map<string, Branch>; notes: NoteSummary[]; count: number };
const key = (path: string[]) => JSON.stringify(path);
export function AdminNotes({ notes }: { notes: NoteSummary[] }) {
  const t = useTranslations("notes"),
    en = useLocale() === "en";
  const router = useRouter();
  const [menu, setMenu] = useState<{ x: number; y: number; target: NoteTreeChange | null } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(null);
        menuTrigger.current?.focus();
      }
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);
  function openMenu(event: React.MouseEvent<HTMLElement>, target: NoteTreeChange | null) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    setPicker(false);
    setMoving(null);
    setFolderMoving(null);
    const rect = event.currentTarget.getBoundingClientRect();
    menuTrigger.current = event.currentTarget;
    setMenu({
      x: Math.max(8, Math.min(event.clientX || rect.left, window.innerWidth - 232)),
      y: Math.max(8, Math.min(event.clientY || rect.bottom, window.innerHeight - 290)),
      target,
    });
  }
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragFolder, setDragFolder] = useState<string[] | null>(null);
  const [folderMoving, setFolderMoving] = useState<string[] | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const root: Branch = { path: [], folders: new Map(), notes: [], count: notes.length },
    folders: Branch[] = [];
  for (const note of notes) {
    let branch = root;
    for (const name of note.path) {
      if (!branch.folders.has(name)) {
        const child: Branch = { path: [...branch.path, name], folders: new Map(), notes: [], count: 0 };
        branch.folders.set(name, child);
        folders.push(child);
      }
      branch = branch.folders.get(name)!;
      branch.count++;
    }
    branch.notes.push(note);
  }
  folders.sort((a, b) => a.path.join(" / ").localeCompare(b.path.join(" / "), "zh-CN"));
  function move(id: number, path: string[]) {
    const note = notes.find((n) => n.id === id);
    if (!note || pending || key(note.path) === key(path)) return;
    setMessage(en ? "Moving…" : "正在移动…");
    startTransition(async () => {
      try {
        const result = await moveNote(id, path, note.path);
        if ("error" in result) {
          setMessage(en ? "Move failed. Refresh and try again." : "移动失败，请刷新页面后重试。");
          return;
        }
        router.refresh();
        setMoving(null);
        setCollapsed(new Set());
        setMessage(en ? `Moved to ${path.join(" / ")}` : `已移动到 ${path.join(" / ")}`);
      } catch {
        setMessage(en ? "Move failed. Please retry." : "移动失败，请重试。");
      }
    });
  }
  const starts = (path: string[], prefix: string[]) => prefix.every((p, i) => path[i] === p);
  function validTarget(parent: string[]) {
    if (!dragFolder) return dragId !== null && parent.length > 0;
    const destination = [...parent, dragFolder[dragFolder.length - 1]];
    return (
      !starts(parent, dragFolder) &&
      !folders.some((f) => key(f.path) === key(destination)) &&
      !notes.some((n) => starts(n.path, dragFolder) && parent.length + 1 + n.path.length - dragFolder.length > 12)
    );
  }
  function moveBranch(source: string[], parent: string[]) {
    if (pending) return;
    setMessage(en ? "Moving folder…" : "正在移动文件夹…");
    const expected = notes.filter((n) => starts(n.path, source)).map((n) => ({ id: n.id, path: n.path }));
    startTransition(async () => {
      try {
        const result = await moveFolder(source, parent, expected);
        if ("error" in result) {
          setMessage(
            en ? "Move failed. Check for conflicts and refresh." : "移动失败，请检查同名目录、层级或刷新后重试。",
          );
          return;
        }
        router.refresh();
        if (starts(current, source))
          select([...parent, source[source.length - 1], ...current.slice(source.length)]);
        setFolderMoving(null);
        setCollapsed(new Set());
        setMessage(en ? "Folder and all notes moved." : "文件夹及全部子目录、笔记已移动。");
      } catch {
        setMessage(en ? "Move failed. Please retry." : "移动失败，请重试。");
      }
    });
  }
  function drop(parent: string[]) {
    if (dragFolder) moveBranch(dragFolder, parent);
    else if (dragId !== null) move(dragId, parent);
    setDragFolder(null);
    setDragId(null);
    setOver(null);
  }
  function contextAction(operation: "new" | "edit" | "rename" | "delete" | "move") {
    if (!menu || pending) return;
    const selected = menu.target;
    setMenu(null);
    const note = selected?.kind === "note" ? notes.find((n) => n.id === selected.id) : undefined;
    const path = selected?.kind === "folder" ? selected.path : (note?.path ?? []);
    if (operation === "new") {
      router.push(`/admin/notes/new${path.length ? `?path=${encodeURIComponent(key(path))}` : ""}`);
      return;
    }
    if (!selected) return;
    if (operation === "edit" && note) {
      router.push(`/admin/notes/${note.id}`);
      return;
    }
    if (operation === "move") {
      if (note) {
        setMoving(note.id);
        setTarget(key(note.path));
      } else {
        setFolderMoving(path);
        setTarget(key(path.slice(0, -1)));
      }
      return;
    }
    const affected =
      selected.kind === "note"
        ? notes.filter((n) => n.id === selected.id)
        : notes.filter((n) => starts(n.path, path));
    const label = note?.title ?? path.at(-1) ?? "";
    let name = "";
    if (operation === "rename") {
      const answer = window.prompt(en ? "Enter a new name" : "请输入新名称", label);
      if (answer === null || !answer.trim() || answer.trim() === label) return;
      name = answer.trim();
    } else if (operation === "delete") {
      const descendants = folders.filter((f) => f.path.length > path.length && starts(f.path, path)).length;
      const warning =
        selected.kind === "folder"
          ? en
            ? `Delete folder “${label}”, ${descendants} subfolders and ${affected.length} notes? This cannot be undone.`
            : `确认删除文件夹“${label}”？将同时删除 ${descendants} 个子目录和 ${affected.length} 篇笔记，此操作不可撤销。`
          : en
            ? `Delete note “${label}”? This cannot be undone.`
            : `确认删除笔记“${label}”？此操作不可撤销。`;
      if (!window.confirm(warning)) return;
    } else return;
    setMessage(en ? "Processing…" : "正在处理…");
    startTransition(async () => {
      try {
        const result = await manageNoteTree(selected, operation, name, affected);
        if ("success" in result) router.refresh();
        if ("success" in result && operation === "rename" && selected.kind === "folder" && starts(current, path))
          select([...path.slice(0, -1), name, ...current.slice(path.length)]);
        setMessage(
          "error" in result
            ? en
              ? "Operation failed. Refresh and check for name conflicts."
              : "操作失败，请刷新页面并检查名称是否重复。"
            : en
              ? "Done."
              : "操作已完成。",
        );
      } catch {
        setMessage(en ? "Operation failed. Please retry." : "操作失败，请重试。");
      }
    });
  }
  const lib = useLibrary();
  const [scope, select] = useState<string[]>([]);
  const [hidden, setHidden] = useState(false),
    [picker, setPicker] = useState(false);
  const current = folders.some((f) => key(f.path) === key(scope)) ? scope : [];
  const matching = notes.filter((n) => lib.matches(n.title, n.path.join(" / "), ...n.tags));
  const pool = matching.filter((n) => starts(n.path, current));
  const published = pool.filter((n) => n.status === "published").length;
  const candidates = matching.filter((n) => !lib.filter || lib.filter === (n.status === "draft" ? 1 : 2));
  const rows = candidates.filter((n) => starts(n.path, current));
  if (lib.oldest) rows.reverse();
  const counts = new Map<string, number>();
  for (const note of candidates)
    note.path.forEach((_, i) => {
      const k = key(note.path.slice(0, i + 1));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    });
  function choose(path: string[]) {
    select(path);
    setPicker(false);
    setCollapsed((prev) => new Set([...prev].filter((p) => !starts(path, JSON.parse(p)))));
  }
  function more(target: NoteTreeChange, label: string) {
    return (
      <IconButton
        label={(en ? "Actions for " : "更多操作 · ") + label}
        disabled={pending}
        className={target.kind === "folder" ? "node-more sm" : "icon sm"}
        onClick={(e) => openMenu(e, target)}
      >
        <Ellipsis />
      </IconButton>
    );
  }
  function render(branch: Branch): React.ReactNode {
    return [...branch.folders.values()]
      .sort((a, b) => a.path.at(-1)!.localeCompare(b.path.at(-1)!, "zh-CN"))
      .map((folder) => {
        const path = folder.path,
          k = key(path),
          closed = collapsed.has(k),
          name = path.at(-1)!,
          parent = !!folder.folders.size;
        const active = k === key(current);
        return (
          <li key={k}>
            <div
              data-folder={k}
              className={`dir-row ${active ? "active" : closed && starts(current, path) ? "ancestor" : ""} ${parent ? "" : "leaf"} ${over === k ? "is-drop-target" : ""}`}
              style={{ "--level": Math.min(path.length - 1, 3) } as React.CSSProperties}
              onContextMenu={(e) => openMenu(e, { kind: "folder", path })}
              draggable={!pending}
              onDragStart={(e) => {
                setDragId(null);
                setDragFolder(path);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", k);
              }}
              onDragEnd={() => {
                setDragFolder(null);
                setOver(null);
              }}
              onDragOver={(e) => {
                if (validTarget(path) && !pending) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setOver(k);
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (validTarget(path) && !pending) drop(path);
              }}
            >
              {parent && (
                <IconButton
                  className="node-arrow sm"
                  label={(closed ? (en ? "Expand " : "展开") : en ? "Collapse " : "收起") + name}
                  aria-expanded={!closed}
                  onClick={() =>
                    setCollapsed((prev) => {
                      const next = new Set(prev);
                      if (closed) next.delete(k);
                      else next.add(k);
                      return next;
                    })
                  }
                >
                  {closed ? <ChevronRight /> : <ChevronDown />}
                </IconButton>
              )}
              <button
                className="node-name"
                aria-current={active ? "true" : undefined}
                onClick={() => choose(path)}
              >
                {parent && !closed ? <FolderOpen /> : <Folder />}
                <span>{name}</span>
                <small>{counts.get(k) ?? 0}</small>
              </button>
              {more({ kind: "folder", path }, name)}
            </div>
            {!closed && parent && <ul>{render(folder)}</ul>}
          </li>
        );
      });
  }
  const directory = (popup = false) => (
    <nav className="dir-nav" aria-label={t("directory")}>
      <div className="dir-title">
        <h3>{popup ? (en ? "Folders" : "目录层级") : t("directory")}</h3>
        <div>
          {folders.some((f) => f.folders.size > 0) && (
            <IconButton
              className="icon sm"
              label={collapsed.size ? (en ? "Expand all" : "展开所有目录") : en ? "Collapse all" : "折叠所有目录"}
              onClick={() => setCollapsed(collapsed.size ? new Set() : new Set(folders.map((f) => key(f.path))))}
            >
              {collapsed.size ? <ListTree /> : <ChevronsDownUp />}
            </IconButton>
          )}
          {!popup && (
            <IconButton
              label={en ? "Hide folders" : "隐藏目录栏"}
              className="icon sm"
              onClick={() => setHidden(true)}
            >
              <PanelLeftClose />
            </IconButton>
          )}
        </div>
      </div>
      <ul>
        <li>
          <div
            className={`dir-row leaf all-notes ${current.length ? "" : "active"} ${over === "root" ? "is-drop-target" : ""}`}
            onDragOver={(e) => {
              if (validTarget([]) && !pending) {
                e.preventDefault();
                setOver("root");
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (validTarget([]) && !pending) drop([]);
            }}
            onDragLeave={() => setOver(null)}
          >
            <button
              className="node-name"
              aria-current={current.length ? undefined : "true"}
              onClick={() => choose([])}
            >
              <NotebookPen />
              <span>{dragFolder ? (en ? "Move to top" : "移到顶层") : en ? "All notes" : "全部笔记"}</span>
              <small>{candidates.length}</small>
            </button>
          </div>
        </li>
        {render(root)}
      </ul>
    </nav>
  );
  return (
    <>
      <Heading
        lib={lib}
        title={t("manage")}
        count={notes.length}
        unit={en ? "notes" : "篇"}
        placeholder={en ? "Search title, folder or tags" : "搜索标题、目录或标签"}
        action={
          <Create
            label={t("new")}
            href={"/admin/notes/new" + (current.length ? "?path=" + encodeURIComponent(key(current)) : "")}
          />
        }
      />
      {menu && (
        <div
          ref={menuRef}
          className="admin-tree-context"
          role="menu"
          aria-label={en ? "Quick actions" : "快捷操作"}
          style={{ left: menu.x, top: menu.y }}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
            const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
            if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
              e.preventDefault();
              buttons[
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                    ? buttons.length - 1
                    : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
              ]?.focus();
            }
            if (e.key === "Tab") setMenu(null);
          }}
        >
          <span>
            {menu.target?.kind === "folder"
              ? menu.target.path.at(-1)
              : menu.target?.kind === "note"
                ? notes.find((n) => menu.target?.kind === "note" && n.id === menu.target.id)?.title
                : en
                  ? "Notes"
                  : "笔记管理"}
          </span>
          <button role="menuitem" onClick={() => contextAction("new")}>
            {en ? "New note here" : "在此新增笔记"}
          </button>
          {menu.target && (
            <>
              <button
                role="menuitem"
                onClick={() => contextAction(menu.target?.kind === "note" ? "edit" : "rename")}
              >
                {menu.target.kind === "note"
                  ? en
                    ? "Edit note"
                    : "编辑笔记"
                  : en
                    ? "Rename folder"
                    : "重命名文件夹"}
              </button>
              {menu.target.kind === "note" && (
                <button role="menuitem" onClick={() => contextAction("rename")}>
                  {en ? "Rename" : "重命名"}
                </button>
              )}
              <button role="menuitem" onClick={() => contextAction("move")}>
                {en ? "Move to…" : "移动到…"}
              </button>
              <button role="menuitem" className="admin-context-delete" onClick={() => contextAction("delete")}>
                {en ? "Delete…" : "删除…"}
              </button>
            </>
          )}
        </div>
      )}
      <p className="admin-note-feedback" role="status" aria-live="polite">
        {message}
      </p>
      {folderMoving && (
        <form
          className="admin-note-move"
          onSubmit={(e) => {
            e.preventDefault();
            moveBranch(folderMoving, JSON.parse(target));
          }}
        >
          <label htmlFor="folder-move-target">
            {en ? "Move folder:" : "移动文件夹："} {folderMoving.join(" / ")}
          </label>
          <select
            id="folder-move-target"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={pending}
          >
            <option value="[]">{en ? "Top level" : "顶层目录"}</option>
            {folders
              .filter((f) => !starts(f.path, folderMoving))
              .map((f) => (
                <option key={key(f.path)} value={key(f.path)}>
                  {f.path.join(" / ")}
                </option>
              ))}
          </select>
          <button type="submit" disabled={pending || target === key(folderMoving.slice(0, -1))}>
            {en ? "Move" : "确认移动"}
          </button>
          <button type="button" disabled={pending} onClick={() => setFolderMoving(null)}>
            {en ? "Cancel" : "取消"}
          </button>
        </form>
      )}

      {moving !== null && (
        <form
          className="admin-note-move"
          onSubmit={(e) => {
            e.preventDefault();
            if (target) move(moving, JSON.parse(target));
          }}
        >
          <label htmlFor="note-move-target">
            {en ? "Move note:" : "移动笔记："} {notes.find((n) => n.id === moving)?.title}
          </label>
          <select
            id="note-move-target"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={pending}
          >
            {folders.map((f) => (
              <option key={key(f.path)} value={key(f.path)}>
                {f.path.join(" / ")}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={pending || target === key(notes.find((n) => n.id === moving)?.path ?? [])}
          >
            {en ? "Move" : "确认移动"}
          </button>
          <button type="button" disabled={pending} onClick={() => setMoving(null)}>
            {en ? "Cancel" : "取消"}
          </button>
        </form>
      )}

      <div className="note-space" onContextMenu={(e) => openMenu(e, null)}>
        <div className={"note-panes" + (hidden ? " focus-list" : "")}>
          {!hidden && <aside className="glass note-folders">{directory()}</aside>}
          <section className="glass note-list" aria-label={t("title")} aria-busy={pending}>
            <div className="choose-folder">
              {hidden && (
                <IconButton
                  className="icon sm restore-dir"
                  label={en ? "Show folders" : "显示目录栏"}
                  onClick={() => setHidden(false)}
                >
                  <PanelLeftOpen />
                </IconButton>
              )}
              <button className="scope-btn sm" onClick={() => setPicker(true)}>
                <Folder />
                <span>{current.join(" / ") || (en ? "All notes" : "全部笔记")}</span>
                <ChevronDown />
              </button>
              {!!current.length && more({ kind: "folder", path: current }, current.join(" / "))}
            </div>
            <div className="note-actions">
              <Filters lib={lib} counts={[pool.length, pool.length - published, published]} />
              <Sort lib={lib} />
            </div>
            <div className="note-rows" aria-live="polite">
              {!rows.length ? (
                <Empty lib={lib} message={en ? "No notes yet" : "暂无笔记"} />
              ) : (
                <>
                  <div className="note-columns">
                    <span>{en ? "Title & tags" : "标题与标签"}</span>
                    <span className="note-path">{en ? "Folder" : "所在目录"}</span>
                    <span>{en ? "Status" : "状态"}</span>
                    <span className="when">{en ? "Updated" : "更新"}</span>
                  </div>
                  {rows.map((n) => (
                    <div
                      key={n.id}
                      className="note-row"
                      data-note-id={n.id}
                      onContextMenu={(e) => openMenu(e, { kind: "note", id: n.id })}
                    >
                      <Link
                        href={`/admin/notes/${n.id}`}
                        className="note-title"
                        draggable={!pending}
                        onDragStart={(e) => {
                          setDragFolder(null);
                          setDragId(n.id);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(n.id));
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setOver(null);
                        }}
                      >
                        <FileText />
                        <span className="note-text">
                          <span className="item-title">{n.title}</span>
                          <span className="note-meta">
                            <span className="inline-path">{n.path.join(" / ")}</span>
                            <Tags tags={n.tags} dirs={n.path} />
                          </span>
                        </span>
                      </Link>
                      <button className="note-path" onClick={() => choose(n.path)}>
                        {n.path.join(" / ")}
                      </button>
                      <Status live={n.status === "published"} />
                      <DateLabel value={n.updatedAt} />
                      {more({ kind: "note", id: n.id }, n.title)}
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>
        </div>
      </div>
      {picker && (
        <Dialog title={en ? "Choose folder" : "选择目录"} close={() => setPicker(false)}>
          {directory(true)}
        </Dialog>
      )}
    </>
  );
}
