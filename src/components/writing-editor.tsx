"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Eye, PenLine } from "lucide-react";
import { MarkdownImageEditor, type MarkdownImageEditorHandle } from "./markdown-image-editor";
import { ImageUploadButton } from "./image-upload-button";
import { Button, Status, ThemeButton, useEnglish, useUnsaved } from "./admin-ui";
import { renderMarkdown } from "@/server-actions/preview";
import { splitTags } from "@/lib/admin-fields";

type Draft = { title: string; content: string; tags: string[]; status: "published" | "draft" };
type Props = {
  initial?: Omit<Draft, "tags"> & { tags: string[] | null };
  note?: boolean;
  dirty: boolean;
  uploading?: boolean;
  fields: (title: string, disabled: boolean) => ReactNode;
  validate: () => { id: string; error: string } | undefined;
  save: (data: Draft) => Promise<string | { refreshPending: true } | undefined>;
};
export function WritingEditor({ initial, note, dirty, uploading, fields, validate, save }: Props) {
  const en = useEnglish(),
    admin = useTranslations("admin"),
    t = useTranslations("notes"),
    router = useRouter();
  const home = note ? "/admin/notes" : "/admin";
  const heading = note ? t(initial ? "edit" : "new") : admin(initial ? "editPost" : "newPost");
  const [title, setTitle] = useState(initial?.title ?? ""),
    [content, change] = useState(initial?.content ?? ""),
    [tags, setTags] = useState(initial?.tags?.join(", ") ?? "");
  const [saving, setSaving] = useState<Draft["status"]>(),
    [error, fail] = useState(""),
    [saved, done] = useState<"saved" | "pending">();
  const [html, preview] = useState<string>(),
    [loading, wait] = useState(false),
    [inserting, busy] = useState(false);
  const editor = useRef<MarkdownImageEditorHandle>(null),
    live = initial?.status === "published",
    show = html !== undefined;
  const changed =
    dirty ||
    title !== (initial?.title ?? "") ||
    content !== (initial?.content ?? "") ||
    tags !== (initial?.tags?.join(", ") ?? "");
  const allow = useUnsaved(changed),
    readOnly = !!saving || !!saved,
    locked = readOnly || !!uploading || inserting || loading;
  const fromPreview = useSearchParams().get("preview") === "1",
    started = useRef(false);
  const cache = useRef<{ source: string; html: string } | null>(null);
  function edit() {
    preview(undefined);
    requestAnimationFrame(() => editor.current?.refresh());
  }
  async function toggle() {
    if (show) {
      edit();
      return;
    }
    if (locked || editor.current?.busy()) return;
    wait(true);
    fail("");
    try {
      const result = cache.current?.source === content ? cache.current.html : await renderMarkdown(content);
      if (typeof result !== "string") {
        fail(t("syntax", { line: result.line }));
        return;
      }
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
      void toggle();
    }
  }, [fromPreview]);
  function reject(id: string, error: string) {
    fail(error);
    if (id === "body") {
      edit();
      requestAnimationFrame(() => editor.current?.focus());
    } else requestAnimationFrame(() => document.getElementById(id)?.focus());
  }
  async function submit(status: Draft["status"]) {
    if (locked) return;
    if (editor.current?.busy()) {
      fail(en ? "Wait for import or upload to finish." : "请等待导入或上传完成。");
      return;
    }
    if (!title.trim()) return reject("write-title", en ? "Enter a title." : "请填写标题。");
    if (!content.trim()) return reject("body", en ? "Enter the body." : "请填写正文。");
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
      !confirm(en ? "Move back to drafts and hide this from readers?" : "转为草稿后读者将无法访问，确定继续？")
    )
      return;
    setSaving(status);
    fail("");
    try {
      const result = await save({ title, content, tags: values, status });
      if (typeof result === "string") {
        fail(result);
        setSaving(undefined);
        return;
      }
      done(result?.refreshPending ? "pending" : "saved");
      allow.current = true;
      if (result?.refreshPending) {
        setSaving(undefined);
        router.refresh();
        return;
      }
      router.push(home);
    } catch {
      fail(en ? "Save not confirmed. Check the list before retrying." : "保存结果未确认，请先核对列表再重试。");
      setSaving(undefined);
    }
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
          <Button className="pill" isDisabled={locked} onPress={() => void submit("draft")}>
            {saving === "draft"
              ? admin("saveDrafting")
              : live
                ? en
                  ? "Unpublish"
                  : "转为草稿"
                : admin("saveDraft")}
          </Button>
          <Button className="major" isDisabled={locked} onPress={() => void submit("published")}>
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
      {saved && <p role="status">{saved === "pending" ? t("backToList") : en ? "Saved" : "已保存。"}</p>}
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
            <span className="sub">Markdown</span>
            <div className="tools">
              {!show && (
                <ImageUploadButton
                  disabled={locked}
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
          {fields(title, readOnly || inserting)}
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
