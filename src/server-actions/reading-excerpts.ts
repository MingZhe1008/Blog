"use server";
import { refreshAfterWrite } from "@/lib/revalidate-site";
import { ContentConflict, invalidFields } from "@/lib/content-version";
import { persistReadingExcerpt, type ExcerptInput } from "@/lib/reading-excerpts";
import { isAdminAuthenticated } from "@/lib/admin-auth";
export async function saveReadingExcerpt(input: ExcerptInput) {
  if (!await isAdminAuthenticated()) return { error: "unauthorized" } as const;
  try {
    const id = await persistReadingExcerpt(input);
    return { id, ...refreshAfterWrite(["/", "/admin/excerpts"]) } as const;
  } catch (error) {
    return { error: error instanceof ContentConflict ? "conflict" : "saveFailed", ...invalidFields(error) } as const;
  }
}
