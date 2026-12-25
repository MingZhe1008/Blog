"use client";

import { Clock3 } from "lucide-react";
import { useTranslations } from "next-intl";

export function NoteMeta({ tags, minutes }: { tags: string[]; minutes?: number }) {
  const t = useTranslations("post");
  return (
    <div className="nr-meta">
      <div className="note-tags">
        {tags.map(tag => <span className="article-tag" key={tag}>{tag}</span>)}
      </div>
      {minutes !== undefined && (
        <span className="nr-minutes">
          <Clock3 size={14} aria-hidden="true" />{minutes} {t("minRead")}
        </span>
      )}
    </div>
  );
}
