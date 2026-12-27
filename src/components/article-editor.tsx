"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEnglish } from "./admin-ui";
import { CoverField } from "./image-upload-button";
import { WritingEditor } from "./writing-editor";
import { safeProjectUrl, validSlug } from "@/lib/admin-fields";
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
  // Keep the version we opened until this editor commits its own changes.
  const [article, setArticle] = useState(loaded);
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
      makeCopy={() => {
        setArticle(undefined);
        setSlug(slug ? slug + "-copy" : undefined);
      }}
      dirty={
        slug !== article?.slug || cover !== (article?.coverImage ?? "") || excerpt !== (article?.excerpt ?? "")
      }
      uploading={uploading}
      validate={() => {
        if (slug !== undefined && !validSlug(slug))
          return { id: "write-slug", error: en ? "Enter a valid URL segment." : "请填写路径，不要包含斜杠、问号或 #。" };
        if (!safeProjectUrl(cover)) return { id: "write-cover" };
      }}
      fields={(title, disabled) => (
        <>
          <label className="field">
            {en ? "URL slug" : "文章路径"}
            <input
              id="write-slug"
              value={slug ?? (title ? autoSlug(title) : "")}
              disabled={disabled}
              onChange={(e) => setSlug(e.target.value)}
              placeholder={t("placeholder_slug")}
            />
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
          <CoverField id="write-cover" value={cover} onChange={setCover} disabled={disabled || uploading} onBusyChange={busy} />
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
        if (!("error" in result)) {
          const { row } = result;
          setArticle({
            ...data,
            ...row,
            title: draft.title.trim(),
            createdAt: article?.createdAt ?? row.updatedAt,
          });
          setSlug(row.slug);
          return { ...row, tags: data.tags, refreshPending: result.refreshPending };
        }
        if (result.error === "syntax") return notes("syntax", { line: result.line });
        if (result.error === "renderFailed") return notes("renderFailed");
        if (result.error === "coverImage") {
          requestAnimationFrame(() => document.getElementById("write-cover")?.focus());
          return en ? "Use an HTTP(S) URL or a site path for the cover." : "封面请输入 http(s) 地址或以 / 开头的站内路径。";
        }
        if (result.error === "duplicate") {
          requestAnimationFrame(() => document.getElementById("write-slug")?.focus());
          return en ? "URL already taken." : "路径已被其他博客使用，请更换。";
        }
        if (result.error === "conflict") return { issue: "conflict" };
        if (result.error === "unauthorized") return { issue: "unauthorized" };
        return { issue: "unconfirmed" };
      }}
    />
  );
}
