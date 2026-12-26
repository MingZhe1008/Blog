"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, ChevronDown, Ellipsis, Upload } from "lucide-react";
import { MarkdownImageEditor, type MarkdownImageEditorHandle } from "./markdown-image-editor";
import { ImageUploadButton } from "./image-upload-button";
import { Button, Dialog, IconButton, Status, ThemeButton, useEnglish, useUnsaved } from "./admin-ui";
import { renderMarkdown } from "@/server-actions/preview";
import { splitTags } from "@/lib/admin-fields";

type Draft = { title: string; content: string; tags: string[]; status: "published" | "draft" };
type Problem = { id: string; error: string };
type Mode = "edit" | "source" | "preview";
type Props = {
  initial?: Omit<Draft, "tags"> & { tags: string[] | null };
  note?: boolean;
  dirty: boolean;
  uploading?: boolean;
  fields: (title: string, disabled: boolean, problem?: Problem) => ReactNode;
  validate: () => Problem | undefined;
  save: (data: Draft) => Promise<string | Problem | undefined>;
};

function MoreAction({ label, action, onSelect, disabled }: {
  label: string;
  action: string;
  onSelect: () => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  function close() {
    setOpen(false);
    trigger.current?.querySelector("button")?.focus({ preventScroll: true });
  }
  return (
    <div className="editor-more" ref={trigger}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => { if (event.key === "Escape" && open) close(); }}>
      <IconButton className="round" label={label} disabled={disabled} aria-expanded={open}
        onClick={() => setOpen(!open)}><Ellipsis /></IconButton>
      {open && <div className="editor-more-list">
        <button type="button" disabled={disabled} onClick={() => { close(); onSelect(); }}>{action}</button>
      </div>}
    </div>
  );
}

export function WritingEditor({ initial, note, dirty, uploading, fields, validate, save }: Props) {
  const en = useEnglish();
  const admin = useTranslations("admin");
  const t = useTranslations("notes");
  const router = useRouter();
  const home = note ? "/admin/notes" : "/admin";
  const heading = note ? t(initial ? "edit" : "new") : admin(initial ? "editPost" : "newPost");
  const propertiesLabel = en ? "Properties" : note ? "笔记属性" : "博客属性";
  const [title, setTitle] = useState(initial?.title ?? "");
  const [content, change] = useState(initial?.content ?? "");
  const [tags, setTags] = useState(initial?.tags?.join(", ") ?? "");
  const [saving, setSaving] = useState<Draft["status"]>();
  const [error, fail] = useState("");
  const [problem, setProblem] = useState<Problem>();
  const [saved, done] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [properties, setProperties] = useState(false);
  const [format, setFormat] = useState(false);
  const [source, setSource] = useState(false);
  const [html, preview] = useState<string>();
  const [loading, wait] = useState(false);
  const [inserting, busy] = useState(false);
  const [working, setWorking] = useState(false);
  const [ready, setReady] = useState(false);
  const editor = useRef<MarkdownImageEditorHandle>(null);
  const live = initial?.status === "published";
  const show = html !== undefined;
  const mode: Mode = show ? "preview" : source ? "source" : "edit";
  const changed = dirty || title !== (initial?.title ?? "") || content !== (initial?.content ?? "") ||
    tags !== (initial?.tags?.join(", ") ?? "");
  const allow = useUnsaved(changed);
  const locked = !!saving || !!uploading || inserting || loading || working;
  const fromPreview = useSearchParams().get("preview") === "1";
  const started = useRef(false);
  const cache = useRef<{ source: string; html: string } | null>(null);

  function edit(next: boolean) {
    preview(undefined);
    setSource(next);
    requestAnimationFrame(() => editor.current?.refresh());
  }

  async function switchMode(next: Mode) {
    if (next === mode || locked || editor.current?.busy()) return;
    if (next !== "preview") return edit(next === "source");
    wait(true);
    fail("");
    try {
      const result = cache.current?.source === content ? cache.current.html : await renderMarkdown(content, !!note);
      cache.current = { source: content, html: result };
      preview(result);
    } catch {
      fail(admin("previewFailed"));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (fromPreview && !started.current) {
      started.current = true;
      void switchMode("preview");
    }
  }, [fromPreview]);

  const focusIssue = useRef(false);
  function reject(issue: Problem) {
    fail("");
    focusIssue.current = true;
    setProblem(issue);
    if (issue.id === "body") edit(source);
    else if (issue.id !== "write-title") setProperties(true);
  }

  // Wait for the commit that re-enables fields after a server response.
  useLayoutEffect(() => {
    if (!focusIssue.current || !problem || saving) return;
    focusIssue.current = false;
    if (problem.id === "body") editor.current?.focus();
    else document.getElementById(problem.id)?.focus();
  }, [problem, saving, properties, show]);

  const titleError = en ? "Enter a title." : "请填写标题。";
  const tagError = en ? "Each tag must be 100 characters or less." : "单个标签不能超过 100 个字符。";
  const values = initial?.tags && tags === initial.tags.join(", ") ? initial.tags : splitTags(tags);
  const invalidTags = note && values.some(v => v.length > 100);

  useEffect(() => {
    // Folder picker and level removal also change the path without an input event.
    if (problem?.id.startsWith("level-") && validate()?.id !== problem.id) setProblem(undefined);
  }, [problem, validate]);

  async function submit(status: Draft["status"], confirmed = false) {
    if (locked || !ready || editor.current?.busy()) return;
    if (!title.trim()) return reject({ id: "write-title", error: titleError });
    if (!content.trim()) return reject({ id: "body", error: en ? "Enter the body." : "请填写正文。" });
    const issue = validate();
    if (issue) return reject(issue);
    if (invalidTags) return reject({ id: "write-tags", error: tagError });
    if (live && status === "draft" && !confirmed) {
      setConfirming(true);
      return;
    }
    setSaving(status);
    setProblem(undefined);
    fail("");
    try {
      const message = await save({ title, content, tags: values, status });
      if (message) {
        setSaving(undefined);
        if (typeof message === "string") fail(message);
        else reject(message);
        return;
      }
      done(true);
      allow.current = true;
      router.push(home);
    } catch {
      fail(en ? "Save not confirmed. Check the list before retrying." : "保存结果未确认，请先核对列表再重试。");
      setSaving(undefined);
    }
  }

  function toggleProperties() {
    setProperties(!properties);
    if (properties && !show) requestAnimationFrame(() => {
      editor.current?.refresh();
      editor.current?.focus();
    });
  }

  const unsaved = en ? "Unsaved changes" : "有未保存的修改";
  const unpublish = en ? "Unpublish" : "转为草稿";
  const importLabel = en ? "Import Markdown" : "导入 Markdown";
  const pickFile = () => editor.current?.importFile();
  const switchDraft = () => void submit("draft");
  const cannotSave = locked || !ready;
  const modes: [Mode, string][] = [
    ["edit", en ? "Edit" : "编辑"],
    ["source", en ? "Source" : "源码"],
    ["preview", loading ? (en ? "Loading…" : "加载中…") : en ? "Preview" : "预览"],
  ];

  return (
    <>
      <div className="top editor-head">
        <div className="title">
          <Link className="round" href={home} aria-label={en ? "Back to list" : "返回列表"}><ArrowLeft /></Link>
          <h1>{heading}</h1>
          {changed && !saved && <span className="changed">{unsaved}</span>}
        </div>
        <div className="tools">
          <ThemeButton />
          {live && <MoreAction label={en ? "More actions" : "更多操作"} disabled={cannotSave}
            action={unpublish} onSelect={switchDraft} />}
          <Button className={live ? "pill unpublish" : "pill"} isDisabled={cannotSave} onPress={switchDraft}>
            {saving === "draft" ? admin("saveDrafting") : live ? unpublish : admin("saveDraft")}
          </Button>
          <Button className="major" isDisabled={cannotSave} onPress={() => void submit("published")}>
            {saving === "published" ? live ? en ? "Saving…" : "保存中…" : admin("publishing")
              : live ? en ? "Save changes" : "保存修改" : note ? t("publish") : admin("publish")}
          </Button>
        </div>
      </div>
      {saved && <p role="status">{en ? "Saved" : "已保存。"}</p>}
      {error && <p className="editor-warning" role="alert">{error}</p>}
      <div className="editor" onChange={() => fail("")}>
        <div className="paper glass">
          <input
            aria-label={note ? t("name") : admin("label_title")}
            placeholder={note ? t("name") : admin("placeholder_title")}
            id="write-title"
            aria-required="true"
            aria-invalid={problem?.id === "write-title"}
            aria-describedby={problem?.id === "write-title" ? "editor-problem" : undefined}
            maxLength={note ? 200 : undefined}
            disabled={!!saving}
            value={title}
            onChange={event => {
              setTitle(event.target.value);
              if (problem?.id === "write-title" && event.target.value.trim()) setProblem(undefined);
            }}
            onBlur={() => {
              if (!title.trim()) setProblem({ id: "write-title", error: titleError });
            }}
          />
          {problem?.id === "write-title" && <p id="editor-problem" role="alert">{problem.error}</p>}
          <div className="spread paper-bar">
            <div className="paper-mode" role="group" aria-label={en ? "Writing mode" : "写作模式"}>
              {modes.map(([key, text]) => <button key={key} type="button" aria-pressed={key === mode}
                disabled={locked} onClick={() => void switchMode(key)}>{text}</button>)}
            </div>
            <div className="tools">
              <IconButton label={en ? "Formatting" : "格式工具"} className="format-toggle"
                aria-controls="markdown-tools" aria-expanded={format && !show}
                disabled={cannotSave || show} onClick={() => setFormat(!format)}>Aa</IconButton>
              <ImageUploadButton inline onError={fail} disabled={cannotSave || show} onBusyChange={busy}
                onUploaded={url => editor.current?.insertImage(url)} />
              <button type="button" className="editor-import" disabled={cannotSave || show} onClick={pickFile}>
                <Upload aria-hidden="true" />{en ? "Import" : "导入"}
              </button>
              <MoreAction label={en ? "More tools" : "更多工具"} action={importLabel}
                disabled={cannotSave || show} onSelect={pickFile} />
            </div>
          </div>
          <div className="editor-state">
            <Status live={live} />
            {changed && !saved && <span>{en ? "Unsaved" : "未保存"}</span>}
            <button type="button" aria-controls="write-properties" aria-expanded={properties} onClick={toggleProperties}>
              {propertiesLabel}<ChevronDown />
            </button>
          </div>
          <div className="editor-body" hidden={show}>
            {problem?.id === "body" && <p id="editor-problem" role="alert">{problem.error}</p>}
            <MarkdownImageEditor ref={editor} sourceMode={source} formatOpen={format}
              onReady={setReady} onBusy={setWorking} invalid={problem?.id === "body"}
              value={content}
              onChange={value => {
                change(value);
                if (problem?.id === "body" && value.trim()) setProblem(undefined);
                fail("");
              }}
              disabled={!!saving || loading}
              placeholder={admin("placeholder_content")}
            />
          </div>
          {show && <div className="admin-note-preview preview prose" data-note={!!note} dangerouslySetInnerHTML={{ __html: html }} />}
        </div>
        <aside className="form glass" id="write-properties" data-expanded={properties}
          onBlur={event => {
            if (event.relatedTarget instanceof Element && event.relatedTarget.closest(".collapse-properties")) return;
            const issue = validate();
            if (issue?.id === event.target.id) setProblem(issue);
          }}
          onChange={event => {
            if (event.target instanceof HTMLInputElement && event.target.id === problem?.id) setProblem(undefined);
          }}>
          <div className="spread">
            <h3>{propertiesLabel}</h3>
            <Status live={live} />
          </div>
          {fields(title, !!saving || inserting, problem)}
          <label className="field">
            {admin("label_tags")}
            <input
              id="write-tags"
              disabled={!!saving}
              value={tags}
              aria-invalid={problem?.id === "write-tags"}
              aria-describedby={problem?.id === "write-tags" ? "editor-problem" : undefined}
              placeholder={en ? "Comma-separated" : "用逗号分隔"}
              onChange={event => setTags(event.target.value)}
              onBlur={() => { if (invalidTags) setProblem({ id: "write-tags", error: tagError }); }}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  setTags(splitTags(tags).join(", ") + ", ");
                }
              }}
            />
            {problem?.id === "write-tags" && <small id="editor-problem" role="alert">{problem.error}</small>}
          </label>
          {!!tags.trim() && <div className="pieces">
            {splitTags(tags).map(tag => (
              <button key={tag} disabled={!!saving} aria-label={(en ? "Remove " : "移除标签 ") + tag}
                className="chip" onClick={() => {
                  setTags(splitTags(tags).filter(v => v !== tag).join(", "));
                  if (problem?.id === "write-tags") setProblem(undefined);
                }}>
                {tag} ×
              </button>
            ))}
          </div>}
          <button className="collapse-properties pill" type="button" onMouseDown={event => event.preventDefault()} onClick={toggleProperties}>
            {en ? "Close properties" : "收起属性"}
          </button>
        </aside>
      </div>
      {confirming && <Dialog title={unpublish} close={() => setConfirming(false)}>
        <p>{en ? "Readers will no longer be able to access this content. Move it back to drafts?" :
          "转为草稿后，读者将无法通过原链接访问这篇内容。确定继续？"}</p>
        <div className="form-actions tools">
          <button type="button" className="pill" onClick={() => setConfirming(false)}>{en ? "Cancel" : "取消"}</button>
          <Button className="major" onPress={() => { setConfirming(false); void submit("draft", true); }}>
            {unpublish}
          </Button>
        </div>
      </Dialog>}
    </>
  );
}
