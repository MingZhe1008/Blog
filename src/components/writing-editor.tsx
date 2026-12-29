"use client";
import { useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Copy, Download, Eye, PenLine, Save } from "lucide-react";
import { MarkdownImageEditor, type MarkdownImageEditorHandle } from "./markdown-image-editor";
import { ImageUploadButton } from "./image-upload-button";
import { FormSubmitted } from "./admin-form";
import { Button, ShellContext, Status, ThemeButton, useEnglish } from "./admin-ui";
import { useConfirm } from "./admin-confirmation";
import { useUnsaved } from "./use-unsaved";
import { renderMarkdown } from "@/server-actions/preview";
import { splitTags } from "@/lib/admin-fields";
import { isSessionExpired } from "@/lib/admin-session";

type Draft = { title: string; content: string; tags: string[]; status: "published" | "draft" };
type Issue = "conflict" | "unconfirmed" | "unauthorized";
type Commit = { id: number; updatedAt: string; tags: string[]; refreshPending?: true };
type Props = {
  initial?: Omit<Draft, "tags"> & { id: number; updatedAt: string; tags: string[] | null };
  note?: boolean;
  dirty: boolean;
  uploading?: boolean;
  fields: (title: string, disabled: boolean) => ReactNode;
  validate: () => { id: string; error?: string } | undefined;
  makeCopy: () => void;
  save: (data: Draft) => Promise<string | { issue: Issue } | Commit>;
};
export function WritingEditor({ initial, note, dirty, uploading, fields, validate, makeCopy, save }: Props) {
  const en = useEnglish(),
    admin = useTranslations("admin"),
    t = useTranslations("notes"),
    router = useRouter();
  const home = note ? "/admin/notes" : "/admin";
  const base = note ? home : "/admin/editor";
  const memory = useContext(ShellContext).lists[note ? "notes" : "articles"];
  // The first save replaces /new with the canonical edit route. Carry undo history
  // across that single mount only if the server returned exactly the version we wrote.
  const [resume] = useState(() => {
    const handoff = memory.handoff;
    if (handoff && handoff.id === initial?.id && handoff.updatedAt === initial.updatedAt) return handoff;
  });
  useEffect(() => { delete memory.handoff; }, [memory]);
  const [opening, navigate] = useTransition();
  const heading = note ? t(initial ? "edit" : "new") : admin(initial ? "editPost" : "newPost");
  const [title, setTitle] = useState(initial?.title ?? ""),
    [content, change] = useState(initial?.content ?? ""),
    [tags, setTags] = useState(initial?.tags?.join(", ") ?? "");
  const [saving, setSaving] = useState<Draft["status"]>(),
    [submitted, setSubmitted] = useState(false),
    [error, fail] = useState(""),
    [saved, done] = useState<"saved" | "pending" | undefined>(resume ? (resume.refreshPending ? "pending" : "saved") : undefined),
    [issue, warn] = useState<Issue>();
  const [html, preview] = useState<string>(),
    [loading, wait] = useState(false),
    [inserting, busy] = useState(false);
  const editor = useRef<MarkdownImageEditorHandle>(null),
    live = initial?.status === "published",
    show = html !== undefined;
  const [editorReady, setEditorReady] = useState(false);
  const changed =
    dirty ||
    title !== (initial?.title ?? "") ||
    content !== (initial?.content ?? "") ||
    tags !== (initial?.tags?.join(", ") ?? "");
  useUnsaved(changed);
  const ask = useConfirm();
  const readOnly = !!saving || opening,
    locked = readOnly || !!uploading || inserting || loading;
  const fromPreview = useSearchParams().get("preview") === "1",
    started = useRef(false);
  const cache = useRef<{ source: string; html: string } | null>(null);
  function readBody() {
    const latest = editor.current?.read();
    if (latest === undefined || latest === content || latest === content.replace(/\r\n?/g, "\n")) return content;
    change(latest);
    return latest;
  }
  function edit() {
    preview(undefined);
    requestAnimationFrame(() => editor.current?.refresh());
  }
  function previewExpired() {
    // A preview error must not release a conflict or an unconfirmed save.
    if (!issue) warn("unauthorized");
    else if (issue !== "unauthorized") fail(t("unauthorized"));
  }
  async function toggle() {
    if (show) {
      edit();
      return;
    }
    if (locked || editor.current?.busy()) return;
    const source = readBody();
    wait(true);
    fail("");
    try {
      const result = cache.current?.source === source ? cache.current.html : await renderMarkdown(source, note);
      if (typeof result !== "string") {
        if ("error" in result) return previewExpired();
        fail(t("syntax", { line: result.line }));
        return;
      }
      cache.current = { source, html: result };
      preview(result);
    } catch (error) {
      if (isSessionExpired(error)) previewExpired();
      else fail(admin("previewFailed"));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (fromPreview && !started.current) {
      started.current = true;
      void toggle();
    }
  }, [fromPreview]);
  function reject(id: string, error = "") {
    fail(error);
    if (id === "body") {
      edit();
      requestAnimationFrame(() => editor.current?.focus());
    } else requestAnimationFrame(() => document.getElementById(id)?.focus());
  }
  function exportMarkdown() {
    const file = URL.createObjectURL(new Blob([readBody()], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = file;
    link.download = `${note ? "note" : "article"}-${initial?.id ?? "draft"}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(file), 1000);
  }
  function copyDraft() {
    const suffix = en ? " (copy)" : "（副本）";
    setTitle((note ? title.slice(0, 200 - suffix.length) : title) + suffix);
    makeCopy();
    warn(undefined);
    fail("");
    done(undefined);
    document.getElementById("write-title")?.focus();
  }
  async function submit(status: Draft["status"]) {
    if (locked || issue) return;
    setSubmitted(true);
    if (editor.current?.busy()) {
      fail(en ? "Wait for import or upload to finish." : "请等待导入或上传完成。");
      return;
    }
    if (!title.trim()) return reject("write-title", en ? "Enter a title." : "请填写标题。");
    const body = readBody();
    if (!body.trim()) return reject("body", en ? "Enter the body." : "请填写正文。");
    const problem = validate();
    if (problem) return reject(problem.id, problem.error);
    const values = initial?.tags && tags === initial.tags.join(", ") ? initial.tags : splitTags(tags);
    if (note && values.some((v) => v.length > 100))
      return reject(
        "write-tags",
        en ? "Each tag must be 100 characters or less." : "单个标签不能超过 100 个字符。",
      );
    if (
      live &&
      status === "draft" &&
      !(await ask({
        title: en ? "Move to drafts?" : "转为草稿？",
        message: en ? "Readers will no longer be able to access this content." : "转为草稿后，读者将无法访问这篇内容。",
        action: en ? "Unpublish" : "转为草稿",
      }))
    )
      return;
    setSaving(status);
    done(undefined);
    fail("");
    let result: Awaited<ReturnType<Props["save"]>>;
    try {
      result = await save({ title, content: body, tags: values, status });
    } catch (error) {
      warn(isSessionExpired(error) ? "unauthorized" : "unconfirmed");
      return;
    } finally {
      setSaving(undefined);
    }
    if (typeof result === "string") return fail(result);
    if ("issue" in result) return warn(result.issue);
    setTitle(title.trim());
    setTags(result.tags.join(", "));
    memory.saved = result.id;
    done(result.refreshPending ? "pending" : "saved");
    if (!initial) {
      const { id, updatedAt, refreshPending } = result;
      memory.handoff = { id, updatedAt, refreshPending, session: editor.current?.snapshot() };
      navigate(() => router.replace(`${base}/${id}`, { scroll: false }));
    } else if (result.refreshPending) router.refresh();
  }
  return (
    <>
      <div className="top editor-head">
        <div className="title">
          <Link className="round" href={home} aria-label={en ? "Back to list" : "返回列表"}>
            <ArrowLeft />
          </Link>
          <h1>{heading}</h1>
        </div>
        <div className="tools">
          <ThemeButton />
          <Button className={live ? "pill" : "major"} isDisabled={locked || !!issue} onPress={() => void submit("draft")}>
            {!live && <Save />}
            {saving === "draft"
              ? admin("saveDrafting")
              : live
                ? en
                  ? "Unpublish"
                  : "转为草稿"
                : admin("saveDraft")}
          </Button>
          <Button className={live ? "major" : "pill"} isDisabled={locked || !!issue} onPress={() => void submit("published")}>
            {live && <Save />}
            {saving === "published"
              ? admin("publishing")
              : live
                ? en
                  ? "Save changes"
                  : "保存修改"
                : note
                  ? t("publish")
                  : admin("publish")}
          </Button>
        </div>
      </div>
      {issue && (
        <div className="editor-recovery glass" role="alert">
          <p>
            {issue === "unauthorized"
              ? t("unauthorized") + (en ? " Your edits are still here." : "当前输入仍在本页。")
              : issue === "conflict"
              ? en ? "Content changed or was deleted. Your edits are still here." : "内容已被修改或删除，未覆盖原稿。当前输入仍在本页。"
              : en ? "Save not confirmed. Check the list before retrying." : "保存结果未确认，请先核对列表，避免重复保存。"}
          </p>
          <div className="tools">
            <Link className="pill" href={issue === "conflict" && initial ? `${base}/${initial.id}` : home} target="_blank">
              {issue === "unauthorized"
                ? en ? "Open sign-in tab" : "在新窗口登录"
                : en ? "Check in new tab" : "在新窗口核对"}
            </Link>
            <button className="pill" onClick={exportMarkdown}><Download />{en ? "Export Markdown" : "导出 Markdown"}</button>
            {issue === "conflict" ? (
              <button className="major" disabled={locked} onClick={copyDraft}><Copy />{en ? "Create a copy" : "创建副本"}</button>
            ) : (
              <button className="soft" onClick={() => warn(undefined)}>
                {issue === "unauthorized"
                  ? en ? "Signed in, continue" : "已登录，继续编辑"
                  : en ? "Checked, continue" : "已核对，继续编辑"}
              </button>
            )}
          </div>
        </div>
      )}
      {saved === "pending" && <p role="status">{t("backToList")}</p>}
      {error && (
        <p className="editor-warning" role="alert">
          {error}
        </p>
      )}
      <div className="editor" onChange={() => fail("")}>
        <div className="paper glass">
          <input
            aria-label={admin("label_title")}
            placeholder={note ? t("name") : admin("placeholder_title")}
            id="write-title"
            maxLength={note ? 200 : undefined}
            disabled={readOnly}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              if (!title.trim()) fail(en ? "Enter a title." : "请填写标题。");
            }}
          />
          <div className="spread paper-bar">
            <span className="sub" role="status">
              Markdown
              {readOnly ? (en ? " · Saving…" : " · 保存中…")
                : changed ? (en ? " · Unsaved" : " · 未保存")
                : saved === "saved" ? (live ? (en ? " · Published" : " · 已发布") : (en ? " · Draft saved" : " · 草稿已保存")) : ""}
            </span>
            <div className="tools">
              {!show && (
                <ImageUploadButton
                  disabled={locked || !editorReady}
                  onBusyChange={busy}
                  onUploaded={(url) => editor.current?.insertImage(url)}
                />
              )}
              <button className="pill sm" disabled={locked} onClick={toggle}>
                {show ? <PenLine /> : <Eye />}
                {loading ? "…" : admin(show ? "editMode" : "previewMode")}
              </button>
            </div>
          </div>
          <div hidden={show}>
            <MarkdownImageEditor
              ref={editor}
              onReadyChange={setEditorReady}
              note={note}
              resume={resume?.session}
              value={content}
              onChange={(v) => {
                change(v);
                fail("");
              }}
              disabled={readOnly || loading}
              placeholder={admin("placeholder_content")}
            />
          </div>
          {show && <div className="admin-note-preview preview prose" dangerouslySetInnerHTML={{ __html: html }} />}
        </div>
        <aside className="form glass">
          <div className="spread">
            <h3>{en ? "Properties" : note ? "笔记属性" : "博客属性"}</h3>
            <Status live={live} />
          </div>
          <FormSubmitted.Provider value={submitted}>{fields(title, readOnly || inserting)}</FormSubmitted.Provider>
          <label className="field">
            {admin("label_tags")}
            <input
              id="write-tags"
              disabled={readOnly}
              value={tags}
              placeholder={en ? "Comma-separated" : "用逗号分隔"}
              onChange={(e) => setTags(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  setTags(splitTags(tags).join(", ") + ", ");
                }
              }}
            />
          </label>
          {!!tags.trim() && (
            <div className="pieces">
              {splitTags(tags).map((tag) => (
                <button
                  key={tag}
                  disabled={readOnly}
                  aria-label={(en ? "Remove " : "移除标签 ") + tag}
                  className="chip"
                  onClick={() =>
                    setTags(
                      splitTags(tags)
                        .filter((v) => v !== tag)
                        .join(", "),
                    )
                  }
                >
                  {tag} ×
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
