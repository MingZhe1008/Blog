"use server";

import { isAdminAuthenticated } from "@/lib/admin-auth";
import { ContentSyntaxError, renderPreview } from "@/lib/markdown-render";

export async function renderMarkdown(source: string, note = false) {
  if (!await isAdminAuthenticated()) return { error: "unauthorized" } as const;
  if (typeof source !== "string" || typeof note !== "boolean") throw new Error("Preview unavailable");
  if (!source.trim()) return "";
  try {
    return await renderPreview(source, note);
  } catch (error) {
    if (error instanceof ContentSyntaxError) return { line: error.line };
    throw new Error("Preview unavailable");
  }
}
