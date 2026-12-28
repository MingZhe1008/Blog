"use server";
import { withImageContentWrite } from "@/lib/image-library";
import { refreshAfterWrite } from "@/lib/revalidate-site";
import { ContentConflict, InvalidContent, writeFailure } from "@/lib/content-version";
import { validatePublication } from "@/lib/markdown-render";
import { validateNote, persistNote, moveNotePath, moveNoteFolder, changeNoteTree, DuplicateFolder, type NoteTreeChange, type NoteSummary } from "@/lib/notes";
import { isAdminAuthenticated } from "@/lib/admin-auth";

function refreshNotes(syncPending: boolean) {
  return refreshAfterWrite([["/notes", "layout"], ["/admin/notes", "layout"], "/admin/images"], syncPending);
}

function treeFailure<T extends "moveFailed" | "operationFailed">(error: unknown, fallback: T) {
  if (error instanceof ContentConflict) return { error: "conflict" } as const;
  if (error instanceof DuplicateFolder) return { error: "duplicateFolder" } as const;
  return { error: fallback, ...writeFailure(error) } as const;
}

export async function manageNoteTree(target: NoteTreeChange, operation: "rename" | "delete", name: string, expected: NoteSummary[]) {
  if (!await isAdminAuthenticated()) return {error:"unauthorized"} as const;
  try {
    const { syncPending } = await withImageContentWrite(() => changeNoteTree(target,operation,name,expected));
    return { success: true, ...refreshNotes(syncPending) } as const;
  } catch (error) { return treeFailure(error, "operationFailed"); }
}

export async function moveNote(id: number, path: string[], expectedPath: string[]) {
  if (!await isAdminAuthenticated()) return { error: "unauthorized" } as const;
  try {
    const { result: changed, syncPending } = await withImageContentWrite(() => moveNotePath(id, path, expectedPath));
    return { success: true, ...(changed ? refreshNotes(syncPending) : {}) } as const;
  } catch (error) { return treeFailure(error, "moveFailed"); }
}
export async function moveFolder(source: string[], parent: string[], expected: {id:number;path:string[]}[]) {
  if (!await isAdminAuthenticated()) return {error:"unauthorized"} as const;
  try {
    const { syncPending } = await withImageContentWrite(() => moveNoteFolder(source,parent,expected));
    return { success: true, ...refreshNotes(syncPending) } as const;
  } catch (error) { return treeFailure(error, "moveFailed"); }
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
    if (error instanceof ContentConflict) return { error: "conflict" } as const;
    const code = error instanceof InvalidContent && error.reason === "required" ? "required" : "saveFailed";
    return { error: code, ...writeFailure(error) } as const;
  }
}
