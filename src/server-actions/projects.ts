"use server";
import { withImageContentWrite } from "@/lib/image-library";
import { refreshAfterWrite } from "@/lib/revalidate-site";
import { ContentConflict, writeFailure } from "@/lib/content-version";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { persistProject, removeProject, validateProject } from "@/lib/projects";
const paths = ["/admin/images", "/projects", "/admin/projects"];

export async function saveProject(input: Parameters<typeof persistProject>[0]) {
  if (!await isAdminAuthenticated()) return { error: "unauthorized" };
  try {
    validateProject(input);
    const id = await withImageContentWrite(() => persistProject(input),
      input.published ? { coverImage: input.coverImage } : undefined);
    return { success: true, id, ...refreshAfterWrite(paths) };
  } catch (error) {
    if (error instanceof ContentConflict) return { error: "conflict" };
    const failure = writeFailure(error);
    return { error: failure.message, ...failure };
  }
}
export async function deleteProject(id: number, version: string) {
  if (!await isAdminAuthenticated()) return { error: "unauthorized" };
  try {
    await withImageContentWrite(() => removeProject(id, version));
    return { success: true, ...refreshAfterWrite(paths) };
  } catch (error) {
    if (error instanceof ContentConflict) return { error: "conflict" };
    const failure = writeFailure(error);
    return { error: failure.message, ...failure };
  }
}
