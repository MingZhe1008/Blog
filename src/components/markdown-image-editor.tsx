"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useImageError } from "./i18n-provider";
import { useConfirm } from "./admin-confirmation";
import { isSessionExpired } from "@/lib/admin-session";
import { MAX_IMAGE_BYTES } from "@/lib/admin-fields";
import type { Editor, TextMarker } from "codemirror";
import { getMarkdownImages } from "@/lib/markdown-images";
import { normalizeUri } from "micromark-util-sanitize-uri";
import { markdownPresentation, type PresentationTable } from "@/lib/markdown-presentation";
import { previewImageSrc } from "@/lib/site-paths";
import { uploadImageFile, type ImageFailure } from "@/server-actions/upload";
import { markdownEdit, type MarkdownCommand } from "@/lib/markdown-formatting";
import { orderedListNumber } from "@/lib/markdown-list-indent";
import { Bold, Italic, Underline, Strikethrough, Code, Code2, Quote, List, ListOrdered, ListTodo, Link, Minus, Table, Undo2, Redo2 } from "lucide-react";

export interface MarkdownSession {
  value: string;
  history: ReturnType<Editor["getHistory"]>;
  selections: ReturnType<Editor["listSelections"]>;
  top: number;
  sourceMode: boolean;
}
export interface MarkdownImageEditorHandle {
  focus: () => void;
  refresh: () => void;
  busy: () => boolean;
  read: () => string | undefined;
  insertImage: (url: string) => void;
  snapshot: () => MarkdownSession | undefined;
}

// CodeMirror 5 delays contenteditable reads. A save that immediately sets
// readOnly would discard the last native input. Flush only an outstanding read,
// using the same input adapter as CodeMirror's keyboard/composition handlers.
function readMarkdown(cm: Editor | null) {
  if (!cm) return;
  type NativeInput = {
    composing?: object | null;
    readDOMTimeout?: number | null;
    ensurePolled: () => void;
    updateFromDOM: () => void;
  };
  const input = (cm as Editor & { display?: { input?: NativeInput } }).display?.input;
  if (input?.composing) input.ensurePolled();
  if (input?.readDOMTimeout != null) input.updateFromDOM();
  return cm.getValue();
}

export const MarkdownImageEditor = forwardRef<MarkdownImageEditorHandle, {
  value: string;
  note?: boolean;
  onChange: (value: string) => void;
  onReadyChange: (ready: boolean) => void;
  placeholder?: string;
  resume?: MarkdownSession;
  disabled?: boolean;
  id?: string;
}>(function MarkdownImageEditor({ value, note, onChange, onReadyChange, placeholder, resume, disabled = false, id }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<Editor | null>(null);
  const imageError = useImageError();
  const ask = useConfirm();
  const callbacks = useRef({ onChange, disabled, value });
  callbacks.current = { onChange, disabled, value };
  const [sourceMode, setSourceMode] = useState(resume?.sourceMode ?? false);
  const sourceModeRef = useRef(sourceMode);
  const redraw = useRef<() => void>(() => {});
  const uploadBusy = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | ImageFailure>("");
  const importInput = useRef<HTMLInputElement>(null);
  const importBusy = useRef(false);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => onReadyChange(ready), [ready, onReadyChange]);
  const [headingLevel, setHeadingLevel] = useState(0);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [editingTable, setEditingTable] = useState<PresentationTable | null>(null);
  const [tableValues, setTableValues] = useState<string[][]>([]);
  const tableDialog = useRef<HTMLDialogElement>(null);
  const en = useLocale() === "en";
  const language = useRef(en);
  language.current = en;

  async function importMarkdown(file: File) {
    if (importBusy.current || callbacks.current.disabled || !editor.current) return;
    setError(""); setImportMessage("");
    if (!/\.mdx?$/i.test(file.name) || file.size > 2 * 1024 * 1024) {
      setError(en ? "Choose a Markdown file (.md/.mdx) up to 2 MB." : "请选择不超过 2MB 的 Markdown 文件（.md/.mdx）。"); return;
    }
    importBusy.current = true; setImporting(true);
    const before = editor.current.getValue();
    try {
      const text = (await file.text()).replace(/^\uFEFF/, "");
      const cm = editor.current;
      if (!cm || callbacks.current.disabled) return;
      if (!text.trim()) { setError(en ? "The file is empty." : "文件为空，未导入。"); return; }
      if (cm.getValue() !== before) { setError(en ? "Content changed while reading. Import again." : "读取期间正文已变化，请重新导入。"); return; }
      if (before.trim()) {
        if (!(await ask({
          title: en ? "Replace current content?" : "替换当前正文？",
          message: en ? `Replace the text with “${file.name}”? You can undo this change.` : `将用“${file.name}”替换当前正文，导入后可撤销。`,
          action: en ? "Replace" : "替换正文",
        }))) return;
        if (editor.current !== cm || callbacks.current.disabled) return;
        if (cm.getValue() !== before) { setError(en ? "Content changed. Import again." : "正文已变化，请重新导入。"); return; }
      }
      cm.operation(() => {
        cm.replaceRange(text, { line: 0, ch: 0 }, cm.posFromIndex(before.length), "markdown-import");
        cm.setCursor({ line: 0, ch: 0 });
      });
      cm.focus();
      setImportMessage(en ? `Imported ${file.name}.` : `已导入 ${file.name}。`);
    } catch { setError(en ? "Could not read the file. Please retry." : "文件读取失败，请重试。"); }
    finally { importBusy.current = false; setImporting(false); }
  }

  function format(command: MarkdownCommand | "undo" | "redo") {
    const cm = editor.current;
    if (!cm || callbacks.current.disabled) return;
    if (command === "undo") cm.undo();
    else if (command === "redo") cm.redo();
    else {
      let from = cm.indexFromPos(cm.getCursor("from")), to = cm.indexFromPos(cm.getCursor("to"));
      if (!sourceModeRef.current && ["bold", "italic", "underline", "strike", "inline-code", "link"].includes(command)) {
        const hidden = markdownPresentation(cm.getValue()).marks.filter(mark => mark.kind === "hide");
        if (from === to) { const opening = hidden.find(mark => mark.opening && mark.from === from); if (opening) from = to = opening.to; }
        else for (const mark of hidden) { if (mark.from === from && mark.to <= to) from = mark.to; if (mark.to === to && mark.from >= from) to = mark.from; }
      }
      const change = markdownEdit(cm.getValue(), from, to, command, language.current);
      cm.operation(() => {
        cm.replaceRange(change.text, cm.posFromIndex(change.from), cm.posFromIndex(change.to), "markdown-format");
        cm.setSelection(cm.posFromIndex(change.selectionFrom), cm.posFromIndex(change.selectionTo));
      });
    }
    cm.focus();
  }

  function insertImage(url: string) {
    const cm = editor.current;
    if (!cm || callbacks.current.disabled) return;
    cm.replaceSelection(`![image](<${url.replace(/[<>\n\r]/g, "")}>)\n`, "end", "+input");
    cm.focus();
  }
  useImperativeHandle(ref, () => ({
    insertImage,
    read: () => readMarkdown(editor.current),
    focus: () => editor.current?.focus(),
    refresh: () => editor.current?.refresh(),
    busy: () => uploadBusy.current || importBusy.current,
    snapshot: () => {
      const cm = editor.current;
      if (!cm) return;
      return {
        value: cm.getValue(), history: cm.getHistory(), selections: cm.listSelections(),
        top: cm.getScrollInfo().top, sourceMode: sourceModeRef.current,
      };
    },
  }));

  useEffect(() => {
    let disposed = false;
    let marks: TextMarker[] = [];
    let inputBoundaries: { from: number; to: number }[] = [];
    let cm: Editor | null = null;
    async function init() {
      const { default: CodeMirror } = await import("./codemirror-runtime");
      if (disposed || !host.current) return;
      cm = CodeMirror(host.current, {
        value: callbacks.current.value, mode: { name: "markdown", taskLists: true, strikethrough: true }, lineWrapping: true,
        viewportMargin: 10, readOnly: callbacks.current.disabled, tabSize: 4, indentUnit: 4, indentWithTabs: false, styleSelectedText: true,
        extraKeys: { Enter: "newlineAndIndentContinueMarkdownList", Tab: instance => indentList(instance, "add"), "Shift-Tab": instance => indentList(instance, "subtract") },
        inputStyle: "contenteditable", screenReaderLabel: language.current ? "Markdown content" : "正文编辑",
      });
      editor.current = cm;
      if (resume && resume.value === cm.getValue()) {
        cm.setSelections(resume.selections);
        cm.setHistory(resume.history);
        cm.scrollTo(null, resume.top);
      }
      function indentList(instance: Editor, direction: "add" | "subtract") {
        if (callbacks.current.disabled) return;
        const lines = new Set<number>();
        for (const selection of instance.listSelections()) {
          const from = Math.min(selection.anchor.line, selection.head.line);
          let to = Math.max(selection.anchor.line, selection.head.line);
          const end = selection.anchor.line > selection.head.line ? selection.anchor : selection.head;
          if (to > from && end.ch === 0) to--;
          for (let line = from; line <= to; line++) lines.add(line);
        }
        const previousIndent = new Map([...lines].map(line => [line, instance.getLine(line).match(/^[\t ]*/)?.[0]]));
        instance.operation(() => {
          instance.indentSelection(direction);
          for (const line of [...lines].sort((a, b) => a - b)) {
            const raw = instance.getLine(line);
            const match = raw.match(/^([\t ]*)(\d+)([.)])(?:[\t ]|$)/);
            if (!match || match[1] === previousIndent.get(line)) continue;
            const number = orderedListNumber(instance.getValue(), line);
            if (number !== null && String(number) !== match[2]) instance.replaceRange(String(number),
              { line, ch: match[1].length }, { line, ch: match[1].length + match[2].length }, "+input");
          }
        });
      }
      cm.getInputField().setAttribute("role", "textbox");
      cm.getInputField().setAttribute("aria-multiline", "true");
      const updateToolbar = (instance: Editor) => {
        setHeadingLevel(instance.getLine(instance.getCursor().line).match(/^ {0,3}(#{1,6})(?:[\t ]+|$)/)?.[1].length || 0);
        setHistory(instance.historySize());
      };
      cm.on("cursorActivity", updateToolbar);
      cm.on("beforeChange", (instance, change) => {
        if (sourceModeRef.current || !["+input", "paste"].includes(change.origin || "") || change.from.line !== change.to.line || change.from.ch !== change.to.ch) return;
        const offset = instance.indexFromPos(change.from);
        const boundary = inputBoundaries.find(mark => mark.from === offset);
        if (boundary) { const position = instance.posFromIndex(boundary.to); change.update?.(position, position, change.text); }
      });
      cm.on("keydown", (_instance, event) => {
        if ((!event.ctrlKey && !event.metaKey) || callbacks.current.disabled) return;
        const key = event.key.toLowerCase();
        let command: MarkdownCommand | undefined;
        if (/^[0-6]$/.test(key) && !event.shiftKey) command = `heading-${Number(key) as 0 | 1 | 2 | 3 | 4 | 5 | 6}`;
        else if (!event.altKey) {
          if (!event.shiftKey) command = ({ b: "bold", i: "italic", u: "underline", e: "inline-code", k: "link" } as Record<string, MarkdownCommand>)[key];
          else command = ({ s: "strike", k: "code-block", q: "quote", "8": "unordered-list", "*": "unordered-list", "7": "ordered-list", "&": "ordered-list", "9": "task-list", "(": "task-list" } as Record<string, MarkdownCommand>)[key];
        }
        if (command) { event.preventDefault(); event.stopPropagation(); format(command); }
      });
      redraw.current = () => {
        if (!cm || disposed) return;
        const instance = cm;
        instance.operation(() => {
          marks.forEach(mark => mark.clear());
          marks = [];
          inputBoundaries = [];
          if (sourceModeRef.current) return;
          const source = instance.getValue();
          const presentation = markdownPresentation(source);
          inputBoundaries = presentation.marks.filter(mark => mark.kind === "hide" && mark.opening);
          for (const decoration of presentation.marks) {
            const start = instance.posFromIndex(decoration.from), end = instance.posFromIndex(decoration.to);
            if (decoration.kind === "hide") marks.push(instance.markText(start, end, { collapsed: true, atomic: true, clearOnEnter: false }));
            else if (decoration.kind === "style") marks.push(instance.markText(start, end, { className: decoration.className }));
            else {
              const widget = document.createElement("span"); widget.contentEditable = "false";
              widget.className = `mdv-${decoration.kind}`;
              if (decoration.kind === "task") {
                const input = document.createElement("input"); input.type = "checkbox"; input.checked = !!decoration.checked;
                input.disabled = callbacks.current.disabled; input.setAttribute("aria-label", language.current ? "Task completed" : "任务完成状态");
                input.onmousedown = event => event.stopPropagation();
                input.onchange = () => {
                  if (callbacks.current.disabled) return;
                  const raw = instance.getRange(start, end).replace(/\[[ xX]\]/, input.checked ? "[x]" : "[ ]");
                  instance.replaceRange(raw, start, end, "markdown-format");
                };
                widget.appendChild(input);
              } else if (decoration.kind === "rule") widget.appendChild(document.createElement("hr"));
              else widget.textContent = decoration.text || "";
              marks.push(instance.markText(start, end, { replacedWith: widget, atomic: true, clearOnEnter: false, handleMouseEvents: true }));
            }
          }
          for (const table of presentation.tables) {
            const wrapper = document.createElement("span"); wrapper.className = "mdv-table"; wrapper.contentEditable = "false";
            const view = document.createElement("table");
            for (const [rowIndex, row] of table.cells.entries()) {
              const tr = document.createElement("tr");
              for (const cell of row) { const td = document.createElement(rowIndex ? "td" : "th"); td.textContent = cell.text; tr.appendChild(td); }
              view.appendChild(tr);
            }
            const button = document.createElement("button"); button.type = "button";
            button.textContent = language.current ? "Edit table" : "编辑表格"; button.disabled = callbacks.current.disabled;
            button.onmousedown = event => event.stopPropagation();
            button.onclick = () => { setTableValues(table.cells.map(row => row.map(cell => cell.text))); setEditingTable(table); };
            wrapper.append(view, button);
            marks.push(instance.markText(instance.posFromIndex(table.from), instance.posFromIndex(table.to), { replacedWith: wrapper, atomic: true, clearOnEnter: false, handleMouseEvents: true }));
          }
          for (const image of getMarkdownImages(source).filter(image => !presentation.tables.some(table => image.from >= table.from && image.to <= table.to))) {
            const wrapper = document.createElement("span");
            wrapper.className = "markdown-inline-image";
            wrapper.contentEditable = "false";
            const img = document.createElement("img");
            img.src = previewImageSrc(normalizeUri(image.url), note);
            img.alt = image.alt || (language.current ? "Image" : "正文图片");
            img.draggable = false;
            const mark = instance.markText(instance.posFromIndex(image.from), instance.posFromIndex(image.to), {
              replacedWith: wrapper, atomic: true, clearOnEnter: false, handleMouseEvents: true,
            });
            img.onload = () => { if (!disposed) mark.changed(); };
            img.onerror = () => {
              img.hidden = true;
              wrapper.textContent = language.current ? "Image unavailable · edit in source mode" : "图片加载失败，可切换源码修改";
              mark.changed();
            };
            wrapper.appendChild(img);
            marks.push(mark);
          }
        });
      };
      cm.on("change", instance => {
        setImportMessage("");
        callbacks.current.onChange(instance.getValue());
        redraw.current();
        updateToolbar(instance);
      });
      const upload = async (file: File, event: Event) => {
        event.preventDefault();
        if (uploadBusy.current || callbacks.current.disabled || !cm) return;
        if (file.size > MAX_IMAGE_BYTES) return setError({ error: "tooLarge" });
        uploadBusy.current = true; setUploading(true); setError("");
        // Bookmarks track the insertion point if text changes while the upload is in flight.
        const bookmark = cm.setBookmark(cm.getCursor(), { insertLeft: true });
        try {
          const data = new FormData(); data.set("file", file);
          const result = await uploadImageFile(data);
          if (disposed) return;
          if ("error" in result) setError(result);
          else {
            const at = bookmark.find();
            if (at) cm.setCursor(at);
            insertImage(result.url);
          }
        } catch (error) {
          if (!disposed) setError({ error: isSessionExpired(error) ? "unauthorized" : "uploadUnconfirmed" });
        }
        finally { bookmark.clear(); uploadBusy.current = false; if (!disposed) setUploading(false); }
      };
      cm.on("paste", (_instance, event) => {
        const file = Array.from(event.clipboardData?.files ?? []).find(file => file.type.startsWith("image/"));
        if (file) void upload(file, event);
      });
      cm.on("drop", (instance, event) => {
        const file = Array.from(event.dataTransfer?.files ?? []).find(file => file.type.startsWith("image/"));
        if (file) {
          instance.setCursor(instance.coordsChar({ left: event.clientX, top: event.clientY }, "window"));
          void upload(file, event);
        }
      });
      redraw.current();
      updateToolbar(cm);
      setReady(true);
    }
    void init().catch(() => {
      if (disposed) return;
      setReady(false);
      setLoadFailed(true);
    });
    return () => { disposed = true; marks.forEach(mark => mark.clear()); editor.current = null; host.current?.replaceChildren(); };
  }, [note, attempt]);

  useEffect(() => {
    const cm = editor.current;
    if (cm && cm.getValue() !== value) { cm.setValue(value); redraw.current(); }
  }, [value]);
  useEffect(() => { editor.current?.setOption("readOnly", disabled); redraw.current(); }, [disabled]);
  useEffect(() => { if (editingTable) tableDialog.current?.showModal(); }, [editingTable]);

  const [formatOpen,setFormatOpen] = useState(false);
  const groups = [
    [{ command: "bold", label: en ? "Bold" : "加粗", key: "Ctrl+B", icon: Bold }, { command: "italic", label: en ? "Italic" : "斜体", key: "Ctrl+I", icon: Italic }, { command: "underline", label: en ? "Underline" : "下划线", key: "Ctrl+U", icon: Underline }, { command: "strike", label: en ? "Strikethrough" : "删除线", key: "Ctrl+Shift+S", icon: Strikethrough }],
    [{ command: "quote", label: en ? "Quote" : "引用", key: "Ctrl+Shift+Q", icon: Quote }, { command: "unordered-list", label: en ? "Bullet list" : "无序列表", key: "Ctrl+Shift+8", icon: List }, { command: "ordered-list", label: en ? "Numbered list" : "有序列表", key: "Ctrl+Shift+7", icon: ListOrdered }, { command: "task-list", label: en ? "Task list" : "任务列表", key: "Ctrl+Shift+9", icon: ListTodo }],
    [{ command: "link", label: en ? "Link" : "链接", key: "Ctrl+K", icon: Link }, { command: "inline-code", label: en ? "Inline code" : "行内代码", key: "Ctrl+E", icon: Code }, { command: "code-block", label: en ? "Code block" : "代码块", key: "Ctrl+Shift+K", icon: Code2 }, { command: "table", label: en ? "Table" : "表格", key: "", icon: Table }, { command: "rule", label: en ? "Horizontal rule" : "分隔线", key: "", icon: Minus }],
    [{ command: "undo", label: en ? "Undo" : "撤销", key: "Ctrl+Z", icon: Undo2 }, { command: "redo", label: en ? "Redo" : "重做", key: "Ctrl+Y", icon: Redo2 }],
  ];
  function applyTable() {
    const cm = editor.current; if (!cm || !editingTable || callbacks.current.disabled) return;
    if (cm.getValue().slice(editingTable.from, editingTable.to) !== editingTable.raw) { setError(en ? "Content changed. Please reopen the table." : "正文已变化，请重新打开表格。"); tableDialog.current?.close(); return; }
    const edits = editingTable.cells.flatMap((row, rowIndex) => row.flatMap((cell, column) => tableValues[rowIndex][column] === cell.text ? [] : [{ ...cell, value: tableValues[rowIndex][column].replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ") }]));
    cm.operation(() => { for (const edit of edits.sort((a, b) => b.from - a.from)) cm.replaceRange(edit.value, cm.posFromIndex(edit.from), cm.posFromIndex(edit.to), "markdown-format"); });
    tableDialog.current?.close(); cm.focus();
  }

  return <div className="markdown-image-editor" id={id}>
    <button type="button" className="format-toggle" aria-expanded={formatOpen} onClick={()=>setFormatOpen(!formatOpen)}>{en?"Formatting":"格式工具"} {formatOpen?"−":"+"}</button>
    <div className="markdown-format-toolbar" role="toolbar" aria-label={en ? "Markdown formatting" : "Markdown 编辑工具栏"}>
      <select aria-label={en ? "Heading level" : "标题级别"} title={en ? "Ctrl+1–6: headings; Ctrl+0: paragraph" : "Ctrl+1–6：标题；Ctrl+0：正文"} value={headingLevel} disabled={disabled || !ready} onChange={event => format(`heading-${Number(event.target.value) as 0 | 1 | 2 | 3 | 4 | 5 | 6}`)}>
        <option value={0}>{en ? "Paragraph" : "正文"}</option>{[1, 2, 3, 4, 5, 6].map(level => <option value={level} key={level}>H{level} · {en ? `Heading ${level}` : `${level} 级标题`}</option>)}
      </select>
      {groups.map((group, index) => <div className="markdown-format-group" key={index}>{group.map(({ command, label, key, icon: Icon }) => <button type="button" key={command} aria-label={label} title={label + (key ? ` (${key})` : "")} disabled={disabled || !ready || (command === "undo" && !history.undo) || (command === "redo" && !history.redo)} onMouseDown={event => event.preventDefault()} onClick={() => format(command as MarkdownCommand | "undo" | "redo")}><Icon size={16} strokeWidth={1.7} /></button>)}</div>)}
    </div>
    <div className="markdown-image-editor-bar">
      {loadFailed ? (
        <span role="alert">
          {en ? "Editor unavailable. " : "编辑器加载失败。"}
          <button type="button" onClick={() => { setLoadFailed(false); setAttempt(n => n + 1); }}>
            {en ? "Retry" : "重试"}
          </button>
        </span>
      ) : !ready ? <span role="status">{en ? "Loading…" : "加载中…"}</span> :
        <span>{uploading ? (en ? "Uploading image…" : "图片上传中…") : (en ? "Visual editing" : "可视化编辑")}</span>}
      <div className="markdown-editor-mode-actions">
      <input ref={importInput} type="file" accept=".md,.mdx" hidden aria-label={en ? "Import Markdown file" : "导入 Markdown 文件"} onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ""; if (file) void importMarkdown(file);
      }} />
      <button type="button" disabled={disabled || !ready || importing} onClick={() => importInput.current?.click()}>{importing ? (en ? "Importing…" : "导入中…") : (en ? "Import" : "导入")}</button>
      <button type="button" disabled={!ready} aria-pressed={sourceMode} onClick={() => {
        sourceModeRef.current = !sourceMode; setSourceMode(!sourceMode); redraw.current();
      }}>{sourceMode ? (en ? "Visual editing" : "可视化编辑") : (en ? "Markdown source" : "Markdown 源码")}</button>
      </div>
    </div>
    <div className="markdown-image-editor-body">
      {!value && <span className="markdown-editor-placeholder">{placeholder}</span>}
      <div ref={host} />
    </div>
    {error && <p role="alert">{imageError(error)}</p>}
    {importMessage && <p role="status" aria-live="polite">{importMessage}</p>}
    <dialog ref={tableDialog} className="markdown-table-dialog" onClose={() => setEditingTable(null)} aria-label={en ? "Edit table" : "编辑表格"} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); applyTable(); } }}>
      <div>
        <h2>{en ? "Edit table" : "编辑表格"}</h2><div className="markdown-table-inputs">{tableValues.map((row, rowIndex) => <div key={rowIndex}>{row.map((value, column) => <input key={column} aria-label={en ? `Row ${rowIndex + 1} column ${column + 1}` : `第 ${rowIndex + 1} 行第 ${column + 1} 列`} value={value} onChange={event => setTableValues(current => current.map((row, index) => index === rowIndex ? row.map((value, index) => index === column ? event.target.value : value) : row))} />)}</div>)}</div>
        <div className="hero-actions"><button type="button" onClick={applyTable}>{en ? "Apply" : "应用"}</button><button type="button" onClick={() => tableDialog.current?.close()}>{en ? "Cancel" : "取消"}</button></div>
      </div>
    </dialog>
  </div>;
});
