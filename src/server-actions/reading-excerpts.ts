"use server";
import { refreshAfterWrite } from "@/lib/revalidate-site";
import { ContentConflict, InvalidContent, writeFailure } from "@/lib/content-version";
import { persistReadingExcerpt, type ExcerptInput } from "@/lib/reading-excerpts";
import { isAdminAuthenticated } from "@/lib/admin-auth";
export async function saveReadingExcerpt(input: ExcerptInput) {
  if (!await isAdminAuthenticated()) return { error: "unauthorized" } as const;
  try {
    const id = await persistReadingExcerpt(input);
    return { id, ...refreshAfterWrite(["/", "/admin/excerpts"]) } as const;
  } catch (error) {
    if (error instanceof ContentConflict) return { error: "conflict" } as const;
    return { error: error instanceof InvalidContent ? "saveFailed" : "operationFailed", ...writeFailure(error) } as const;
  }
}
