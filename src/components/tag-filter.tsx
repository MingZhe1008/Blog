"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";
import { articleTagLabel } from "@/lib/article-tags";
import { articleListPath } from "@/lib/article-path";
import { useRouteIntent } from "./intent-link";

function Topic({ tag, label, query, active, select }: {
  tag?: string; label: string; query: string; active: boolean; select: (tag?: string) => void;
}) {
  const intent = useRouteIntent(active ? undefined : articleListPath({ tag, query }));
  return <button type="button" aria-pressed={active} {...intent} onClick={() => select(tag)}>{label}</button>;
}

export function TagFilter({ tags, activeTag, ariaLabel, onSelect, query }: {
  tags: string[];
  activeTag?: string;
  ariaLabel: string;
  query: string;
  onSelect: (tag?: string) => void;
}) {
  const t = useTranslations("blog");
  const [expanded, setExpanded] = useState(false);
  const Chevron = expanded ? ChevronUp : ChevronDown;
  if (!tags.length) return null;

  return (
    <div className="archive-topics" role="group" aria-label={ariaLabel} data-expanded={expanded}>
      <Topic label={t("all")} query={query} active={!activeTag} select={onSelect} />
      {tags.map(tag => (
        <Topic key={tag} tag={tag} label={articleTagLabel(tag)} query={query} active={activeTag === tag} select={onSelect} />
      ))}
      <button type="button" className="archive-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {t(expanded ? "less" : "more")}<Chevron size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
