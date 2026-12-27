"use server";

import { isAdminAuthenticated } from "@/lib/admin-auth";
import { ContentSyntaxError, renderPreview } from "@/lib/markdown-render";

export async function renderMarkdown(source: string) {
  if (!await isAdminAuthenticated() || typeof source !== "string") throw new Error("Preview unavailable");
  if (!source.trim()) return "";
  try {
    return await renderPreview(source);
  } catch (error) {
    if (error instanceof ContentSyntaxError) return { line: error.line };
    throw new Error("Preview unavailable");
  }
}
