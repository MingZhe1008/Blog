"use client";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { openSiteSearch } from "./global-search";

export function MissingContent({ note = false }: { note?: boolean }) {
  const en = useLocale() === "en";
  const t = useTranslations("search");
  return (
    <main className="error-wrap">
      <small>404</small>
      <h1>{note
        ? en ? "This note is unavailable" : "这篇笔记暂时无法访问"
        : en ? "Article not found" : "没有找到这篇博客"}</h1>
      <p>{en ? "Check the link. The content may have been removed." : "链接可能有误，或内容已下线。"}</p>
      <div className="error-actions">
        <Link className="primary-link" href={note ? "/notes" : "/articles"}>
          {note ? en ? "All notes" : "返回全部笔记" : en ? "All articles" : "返回博客列表"}
        </Link>
        <button type="button" onClick={openSiteSearch}>{t("label")}</button>
      </div>
    </main>
  );
}
