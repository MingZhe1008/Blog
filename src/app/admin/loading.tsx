"use client";
import { useEnglish } from "@/components/admin-ui";
export default function Loading() {
  const en = useEnglish();
  return (
    <div role="status" aria-live="polite" className="admin-loading">
      <span className="admin-spinner" aria-hidden="true" />
      <span>{en ? "Loading…" : "加载中…"}</span>
    </div>
  );
}
