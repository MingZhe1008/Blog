"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEnglish } from "./admin-ui";
import { CoverField } from "./image-upload-button";
import { WritingEditor } from "./writing-editor";
import { validSlug } from "@/lib/admin-fields";
import type { Article } from "@/lib/data";
import { createArticle, updateArticle } from "@/server-actions/articles";

function autoSlug(title: string) {
  return (
    title
      .toLowerCase()
      .replace(/[\s/\\]+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "untitled"
  );
}
export function ArticleEditor({ article: loaded }: { article?: Article }) {
  const [article] = useState(loaded);
  const en = useEnglish(),
    t = useTranslations("admin"),
    notes = useTranslations("notes");
  const [slug, setSlug] = useState(article?.slug),
    [excerpt, setExcerpt] = useState(article?.excerpt ?? ""),
    [cover, setCover] = useState(article?.coverImage ?? ""),
    [uploading, busy] = useState(false);
  return (
    <WritingEditor
      initial={article}
      dirty={
        slug !== article?.slug || cover !== (article?.coverImage ?? "") || excerpt !== (article?.excerpt ?? "")
      }
      uploading={uploading}
      validate={() =>
        slug !== undefined && !validSlug(slug)
          ? { id: "write-slug", error: en ? "Enter a valid URL segment." : "请填写路径，不要包含斜杠、问号或 #。" }
          : undefined
      }
      fields={(title, disabled, problem) => (
        <>
          <label className="field">
            {en ? "URL slug" : "文章路径"}
            <input
              id="write-slug"
              aria-invalid={problem?.id === "write-slug"}
              aria-describedby={problem?.id === "write-slug" ? "editor-problem" : undefined}
              value={slug ?? (title ? autoSlug(title) : "")}
              disabled={disabled}
              onChange={(e) => setSlug(e.target.value)}
              placeholder={t("placeholder_slug")}
            />
            {problem?.id === "write-slug" && <small id="editor-problem" role="alert">{problem.error}</small>}
          </label>
          <label className="field">
            {t("label_excerpt")}
            <textarea
              rows={4}
              value={excerpt}
              disabled={disabled}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder={t("placeholder_excerpt")}
            />
          </label>
          <CoverField value={cover} onChange={setCover} disabled={disabled || uploading} onBusyChange={busy} />
          {article?.status === "published" && (
            <Link className="soft" href={"/articles/" + encodeURIComponent(article.slug)} target="_blank">
              {t("viewPost")}
            </Link>
          )}
        </>
      )}
      save={async (draft) => {
        const data = {
          ...draft,
          slug: slug ?? autoSlug(draft.title),
          excerpt,
          coverImage: cover,
          tags: [...new Set(draft.tags.map((tag) => (article?.tags?.includes(tag) ? tag : tag.toLowerCase())))],
        };
        const result = article
          ? await updateArticle({ id: article.id, updatedAt: article.updatedAt }, data)
          : await createArticle(data);
        if (!("error" in result)) return;
        if (result.error === "duplicate" || result.error === "slug") {
          return { id: "write-slug", error: result.error === "duplicate"
            ? en ? "URL already taken." : "路径已被其他博客使用，请更换。"
            : en ? "Enter a valid URL segment." : "请填写有效的文章路径。" };
        }
        if (result.error === "conflict")
          return en
            ? "Article changed or deleted. Copy your work before refreshing."
            : "文章已被修改或删除，请复制当前内容后刷新核对。";
        if (result.error === "unauthorized") return notes("unauthorized");
        return en ? "Check the article list before retrying." : "保存未确认，请先核对博客列表。";
      }}
    />
  );
}
