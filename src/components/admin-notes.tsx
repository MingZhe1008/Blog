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
  ShellContext,
  useLibrary,
} from "./admin-ui";
import { DeleteMessage, useConfirm } from "./admin-confirmation";
import { NoteRenameDialog } from "./note-rename-dialog";
import { useSidebarPreference } from "./sidebar-toggle";
import { IntentLink as Link } from "./intent-link";
import { useContext, useEffect, useRef, useState, useTransition } from "react";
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
import { isSessionExpired } from "@/lib/admin-session";
type TreeSelection = { selected: NoteTreeChange; label: string; affected: NoteSummary[] };
type Branch = { path: string[]; folders: Map<string, Branch>; notes: NoteSummary[]; count: number };
const key = (path: string[]) => JSON.stringify(path);
const starts = (path: string[], prefix: string[]) => prefix.every((p, i) => path[i] === p);
export function AdminNotes({ notes }: { notes: NoteSummary[] }) {
  const t = useTranslations("notes"),
    en = useLocale() === "en";
  const router = useRouter();
  const ask = useConfirm();
  const [renaming, setRenaming] = useState<TreeSelection>();
  const [renameError, setRenameError] = useState("");
  const memory = useContext(ShellContext).lists.notes;
  const lib = useLibrary(memory);
  const [scope, select] = useState<string[]>(memory.folder ?? []);
  const { collapsed: hidden, change: setHidden } = useSidebarPreference("admin-note-folders", false);
  const [picker, setPicker] = useState(false);
  useEffect(() => { memory.folder = scope; }, [memory, scope]);
  const [menu, setMenu] = useState<{ x: number; y: number; target: NoteTreeChange | null } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const { scrollX, scrollY } = window;
    const close = (event: Event) => {
      // A scroll that brought the trigger into view can arrive after the opening click.
      if (event.type === "scroll" && event.target === document &&
          window.scrollX === scrollX && window.scrollY === scrollY) return;
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      setMenu(null);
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
    const rect = event.currentTarget.getBoundingClientRect();
    menuTrigger.current = event.currentTarget.closest("button") ??
      event.currentTarget.querySelector("button.node-more, button.icon");
    setMenu({
      x: Math.max(8, Math.min(event.clientX || rect.left, window.innerWidth - 232)),
      y: Math.max(8, Math.min(event.clientY || rect.bottom, window.innerHeight - 290)),
      target,
    });
  }
  const [collapsed, setCollapsed] = useState(() => new Set(memory.collapsed));
  useEffect(() => { memory.collapsed = collapsed; }, [memory, collapsed]);
  const pressed = useRef<HTMLElement | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragFolder, setDragFolder] = useState<string[] | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<NoteSummary | string[]>();
  const [moveError, setMoveError] = useState("");
  const returnFocus = useRef<NoteTreeChange | null>(null);
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (pending || !returnFocus.current) return;
    const target = returnFocus.current;
    returnFocus.current = null;
    const selector = target.kind === "note"
      ? `[data-note-id="${target.id}"] .icon`
      : `[data-folder="${CSS.escape(key(target.path))}"] .node-name`;
    const button = document.querySelector<HTMLElement>(selector);
    const focus = button?.getClientRects().length ? button : document.querySelector<HTMLElement>(".scope-btn");
    focus?.focus({ preventScroll: true });
    focus?.scrollIntoView({ block: "nearest" });
  }, [pending, moving]);
  useEffect(() => {
    if (memory.saved) {
      const id = memory.saved;
      memory.saved = undefined;
      const saved = document.querySelector<HTMLElement>(`[data-note-id="${id}"] .note-title`);
      if (saved) saved.focus();
      else setMessage(en ? "Saved note is outside the current view." : "已保存的笔记不在当前目录或筛选范围内。");
    }
  }, [memory, en]);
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
  function treeProblem(code: string) {
    if (code === "unauthorized" || code === "duplicateFolder") return t(code);
    if (code === "conflict") return t("treeConflict");
    if (code === "moveFailed") return en
      ? "Move not confirmed. Refresh and check the folders before retrying."
      : "移动未确认，请刷新核对目录后再重试。";
    return t("operationFailed");
  }
  function moveProblem(code: string) {
    const text = treeProblem(code);
    if (moving) setMoveError(text);
    else setMessage(text);
  }
  function move(note: NoteSummary | undefined, path: string[]) {
    if (!note || pending || key(note.path) === key(path)) return;
    setMoveError("");
    if (!moving) setMessage(en ? "Moving…" : "正在移动…");
    startTransition(async () => {
      try {
        const result = await moveNote(note.id, path, note.path);
        if (result.error) return moveProblem(result.error);
        if (moving) {
          if (!starts(path, current)) choose(path);
          if (!lib.matches(note.title, path.join(" / "), ...note.tags)) lib.setQuery("");
          returnFocus.current = { kind: "note", id: note.id };
        }
        router.refresh();
        setMoving(undefined);
        setMessage(result.refreshPending ? t("refreshPending") : en ? `Moved to ${path.join(" / ")}` : `已移动到 ${path.join(" / ")}`);
      } catch (error) {
        moveProblem(isSessionExpired(error) ? "unauthorized" : "moveFailed");
      }
    });
  }
  // Drag and menu moves must offer the same valid destinations.
  const source = Array.isArray(moving) ? moving : dragFolder;
  const names = new Set(folders.map(f => key(f.path)));
  const depth = source ? notes.reduce((max, n) =>
    starts(n.path, source) ? Math.max(max, n.path.length - source.length + 1) : max, 0) : 0;
  function validTarget(parent: string[]) {
    if (source) return !starts(parent, source) && parent.length + depth <= 12 &&
      !names.has(key([...parent, source[source.length - 1]]));
    const note = moving && !Array.isArray(moving) ? moving : notes.find(n => n.id === dragId);
    return !!note && parent.length > 0 && key(parent) !== key(note.path);
  }
  function moveBranch(source: string[], parent: string[]) {
    if (pending || !validTarget(parent)) return;
    setMoveError("");
    if (!moving) setMessage(en ? "Moving folder…" : "正在移动文件夹…");
    const expected = notes.filter((n) => starts(n.path, source)).map((n) => ({ id: n.id, path: n.path }));
    startTransition(async () => {
      try {
        const result = await moveFolder(source, parent, expected);
        if (result.error) return moveProblem(result.error);
        router.refresh();
        const path = [...parent, source[source.length - 1]];
        if (starts(current, source)) select([...path, ...current.slice(source.length)]);
        setCollapsed(prev => {
          const next = new Set<string>();
          for (const item of prev) {
            const old: string[] = JSON.parse(item);
            if (starts(old, source)) next.add(key([...path, ...old.slice(source.length)]));
            else if (!starts(parent, old)) next.add(item);
          }
          return next;
        });
        if (moving) returnFocus.current = { kind: "folder", path };
        setMoving(undefined);
        setMessage(result.refreshPending ? t("refreshPending") : en ? "Folder and all notes moved." : "文件夹及全部子目录、笔记已移动。");
      } catch (error) {
        moveProblem(isSessionExpired(error) ? "unauthorized" : "moveFailed");
      }
    });
  }
  function endDrag() {
    pressed.current = null;
    setDragFolder(null);
    setDragId(null);
    setOver(null);
  }
  function dragProps(item: NoteTreeChange) {
    return {
      draggable: !pending,
      onPointerDown: (event: React.PointerEvent<HTMLElement>) => { pressed.current = event.currentTarget; },
      onPointerUp: () => { pressed.current = null; },
      onDragStart(event: React.DragEvent<HTMLElement>) {
        // Scrolling between pointerdown and dragstart can put a different row under the pointer.
        if (pressed.current !== event.currentTarget || pending) {
          event.preventDefault();
          endDrag();
          if (!pending) setMessage(en
            ? "The item under the pointer changed. Drag again or choose Move to…"
            : "拖动时行位置发生变化，已取消移动。请重新拖动或使用“移动到…”。");
          return;
        }
        setDragFolder(item.kind === "folder" ? item.path : null);
        setDragId(item.kind === "note" ? item.id : null);
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", item.kind === "folder" ? key(item.path) : String(item.id));
      },
      onDragEnd: endDrag,
    };
  }
  function drop(parent: string[]) {
    if (dragFolder) moveBranch(dragFolder, parent);
    else if (dragId !== null) move(notes.find(n => n.id === dragId), parent);
    endDrag();
  }
  async function contextAction(operation: "new" | "edit" | "rename" | "delete" | "move") {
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
    const trigger = menuTrigger.current;
    const focus = trigger?.isConnected ? trigger : document.querySelector<HTMLElement>(".scope-btn");
    focus?.focus({ preventScroll: true });
    if (operation === "move") {
      setMessage("");
      setMoveError("");
      setMoving(note ?? path);
      setTarget("");
      return;
    }
    const affected =
      selected.kind === "note"
        ? notes.filter((n) => n.id === selected.id)
        : notes.filter((n) => starts(n.path, path));
    const label = note?.title ?? path.at(-1) ?? "";
    const selection = { selected, label, affected };
    if (operation === "rename") {
      setRenameError("");
      setMessage("");
      setRenaming(selection);
      return;
    }
    if (operation !== "delete") return;
    const folder = selected.kind === "folder";
    const descendants = folders.filter((f) => f.path.length > path.length && starts(f.path, path)).length;
    if (await ask({
      title: folder ? (en ? "Delete folder?" : "删除文件夹？") : (en ? "Delete note?" : "删除笔记？"),
      message: <DeleteMessage
        name={label}
        warning={folder ? t("confirmDeleteFolder", { descendants, count: affected.length }) : undefined}
      />,
      action: en ? "Delete" : "删除",
      danger: true,
    })) applyChange(selection, "delete");
  }

  function applyChange({ selected, affected }: TreeSelection, operation: "rename" | "delete", name = "") {
    if (pending) return;
    const rename = operation === "rename";
    const fail = (code: string) => rename ? setRenameError(code) : setMessage(treeProblem(code));
    if (!rename) setMessage(en ? "Deleting…" : "正在删除…");
    startTransition(async () => {
      try {
        // Use the snapshot taken when the menu action opened, even after a list refresh.
        const result = await manageNoteTree(selected, operation, name, affected);
        if (!("success" in result)) return fail(result.error);
        router.refresh();
        if (selected.kind === "folder") {
          const { path } = selected;
          const next = [...path.slice(0, -1), name];
          if (starts(current, path)) select(rename ? [...next, ...current.slice(path.length)] : []);
          setCollapsed((prev) => {
            const updated = new Set(prev);
            for (const item of prev) {
              const old: string[] = JSON.parse(item);
              if (!starts(old, path)) continue;
              updated.delete(item);
              if (rename) updated.add(key([...next, ...old.slice(path.length)]));
            }
            return updated;
          });
          if (rename) returnFocus.current = { kind: "folder", path: next };
        } else if (rename) returnFocus.current = selected;
        setRenaming(undefined);
        setMessage(result.refreshPending ? t("refreshPending") : rename
          ? (en ? "Renamed." : "已重命名。")
          : (en ? "Deleted." : "已删除。"));
      } catch (error) {
        fail(isSessionExpired(error) ? "unauthorized" : "operationFailed");
      }
    });
  }
  const destinations = moving ? [root, ...folders].filter(f => validTarget(f.path)) : [];
  const destination = destinations.find(f => key(f.path) === target);
  function cancelMove() {
    if (!moving) return;
    returnFocus.current = Array.isArray(moving) ? { kind: "folder", path: moving } : { kind: "note", id: moving.id };
    setMoving(undefined);
  }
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
              {...dragProps({ kind: "folder", path })}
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
        unit="note"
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
      {message && (
        <div className="admin-note-feedback spread" role="status">
          <span>{message}</span>
          {!pending && <button className="textlink sm" onClick={() => setMessage("")}>{en ? "Dismiss" : "关闭"}</button>}
        </div>
      )}
      {renaming && (
        <NoteRenameDialog
          folder={renaming.selected.kind === "folder"}
          original={renaming.label}
          busy={pending}
          error={renameError ? treeProblem(renameError) : ""}
          blocked={!!renameError && renameError !== "duplicateFolder"}
          clearError={() => setRenameError("")}
          close={() => setRenaming(undefined)}
          rename={(name) => applyChange(renaming, "rename", name)}
        />
      )}
      {moving && (
        <Dialog
          title={Array.isArray(moving) ? (en ? "Move folder" : "移动文件夹") : (en ? "Move note" : "移动笔记")}
          close={cancelMove}
          busy={pending}
        >
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!destination || pending) return;
              if (Array.isArray(moving)) moveBranch(moving, destination.path);
              else move(moving, destination.path);
            }}
          >
            <div>
              <strong>{Array.isArray(moving) ? moving.at(-1) : moving.title}</strong>
              <p className="sub">
                {en ? "Current folder: " : "当前目录　"}
                {(Array.isArray(moving) ? moving.slice(0, -1) : moving.path).join(" / ") || (en ? "Top level" : "顶层目录")}
              </p>
            </div>
            <label className="field">
              {en ? "Destination" : "目标目录"}
              <select
                id={Array.isArray(moving) ? "folder-move-target" : "note-move-target"}
                value={target}
                onChange={(e) => { setTarget(e.target.value); setMoveError(""); }}
                disabled={pending || !destinations.length}
                data-initial-focus
              >
                <option value="" disabled>{en ? "Choose folder" : "选择目标目录"}</option>
                {destinations.map((f) => (
                  <option key={key(f.path)} value={key(f.path)}>
                    {f.path.join(" / ") || (en ? "Top level" : "顶层目录")}
                  </option>
                ))}
              </select>
            </label>
            {!destinations.length && <p className="sub">{en ? "No other available folders." : "暂无其他可用目录。"}</p>}
            {moveError && <p role="alert">{moveError}</p>}
            <div className="tools form-actions">
              <button type="button" className="pill" disabled={pending} onClick={cancelMove}>
                {en ? "Cancel" : "取消"}
              </button>
              <button className="major" type="submit" disabled={pending || !destination}>
                {pending ? (en ? "Moving…" : "正在移动…") : (en ? "Move" : "确认移动")}
              </button>
            </div>
          </form>
        </Dialog>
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
                        {...dragProps({ kind: "note", id: n.id })}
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
