"use server";
import { withImageContentWrite } from "@/lib/image-library";
import { refreshAfterWrite } from "@/lib/revalidate-site";
import { ContentConflict, invalidFields } from "@/lib/content-version";
import { validatePublication } from "@/lib/markdown-render";
import { validateNote, persistNote, moveNotePath, moveNoteFolder, changeNoteTree, DuplicateFolder, type NoteTreeChange, type NoteSummary } from "@/lib/notes";
import { isAdminAuthenticated } from "@/lib/admin-auth";

function refreshNotes(syncPending: boolean) {
  return refreshAfterWrite([["/notes", "layout"], ["/admin/notes", "layout"], "/admin/images"], syncPending);
}

function treeFailure(error: unknown) {
  if (error instanceof ContentConflict) return "conflict" as const;
  if (error instanceof DuplicateFolder) return "duplicateFolder" as const;
}

export async function manageNoteTree(target: NoteTreeChange, operation: "rename" | "delete", name: string, expected: NoteSummary[]) {
  if (!await isAdminAuthenticated()) return {error:"unauthorized"} as const;
  try {
    const { syncPending } = await withImageContentWrite(() => changeNoteTree(target,operation,name,expected));
    return { success: true, ...refreshNotes(syncPending) } as const;
  } catch (error) { return { error: treeFailure(error) ?? "operationFailed", ...invalidFields(error) } as const; }
}

export async function moveNote(id: number, path: string[], expectedPath: string[]) {
  if (!await isAdminAuthenticated()) return { error: "unauthorized" } as const;
  try {
    const { syncPending } = await withImageContentWrite(() => moveNotePath(id, path, expectedPath));
    return { success: true, ...refreshNotes(syncPending) } as const;
  } catch (error) { return { error: treeFailure(error) ?? "moveFailed", ...invalidFields(error) } as const; }
}
export async function moveFolder(source: string[], parent: string[], expected: {id:number;path:string[]}[]) {
  if (!await isAdminAuthenticated()) return {error:"unauthorized"} as const;
  try {
    const { syncPending } = await withImageContentWrite(() => moveNoteFolder(source,parent,expected));
    return { success: true, ...refreshNotes(syncPending) } as const;
  } catch (error) { return { error: treeFailure(error) ?? "moveFailed", ...invalidFields(error) } as const; }
}

export async function saveNote(input: Parameters<typeof persistNote>[0]) {
  // Server actions can be invoked independently of the page that displays them.
  if (!await isAdminAuthenticated()) {
    return { error: "unauthorized" } as const;
  }
  try {
    validateNote(input);
    const images = new Set<string>();
    if (input.status === "published") {
      const issue = await validatePublication(input.content, images);
      if (issue) return issue;
    }
    const { result, syncPending } = await withImageContentWrite(() => persistNote(input),
      input.status === "published" ? { images, note: true } : undefined);
    return { ...result, ...refreshNotes(syncPending) } as const;
  } catch (error) {
    return { error: error instanceof ContentConflict ? "conflict" : "saveFailed", ...invalidFields(error) } as const;
  }
}
