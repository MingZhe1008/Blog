"use client";

import { articleTagLabel } from "@/lib/article-tags";
import { useRouter, useSearchParams } from "next/navigation";

export function TagFilter({
  tags,
  activeTag,
  allLabel,
  ariaLabel,
}: {
  tags: string[];
  activeTag?: string;
  allLabel: string;
  ariaLabel: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function setTag(tag: string | null) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");
    if (tag) params.set("tag", tag);
    else params.delete("tag");
    router.push("/articles" + (params.size ? "?" + params.toString() : ""));
  }

  if (!tags.length) return null;

  return (
    <div className="archive-topics" role="group" aria-label={ariaLabel}>
      <button type="button" onClick={() => setTag(null)} aria-pressed={!activeTag}>
        {allLabel}
      </button>
      {tags.map(tag => (
        <button type="button" key={tag} onClick={() => setTag(tag)} aria-pressed={activeTag === tag}>
          {articleTagLabel(tag)}
        </button>
      ))}
    </div>
  );
}
