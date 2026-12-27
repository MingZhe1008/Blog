"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";
import { articleTagLabel } from "@/lib/article-tags";

export function TagFilter({ tags, activeTag, ariaLabel, onSelect }: {
  tags: string[];
  activeTag?: string;
  ariaLabel: string;
  onSelect: (tag?: string) => void;
}) {
  const t = useTranslations("blog");
  const [expanded, setExpanded] = useState(false);
  const Chevron = expanded ? ChevronUp : ChevronDown;
  if (!tags.length) return null;

  return (
    <div className="archive-topics" role="group" aria-label={ariaLabel} data-expanded={expanded}>
      <button type="button" onClick={() => onSelect()} aria-pressed={!activeTag}>{t("all")}</button>
      {tags.map(tag => (
        <button type="button" key={tag} onClick={() => onSelect(tag)} aria-pressed={activeTag === tag}>
          {articleTagLabel(tag)}
        </button>
      ))}
      <button type="button" className="archive-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {t(expanded ? "less" : "more")}<Chevron size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
