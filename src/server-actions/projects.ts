"use server";
import { withImageContentWrite } from "@/lib/image-library";
import { refreshAfterWrite } from "@/lib/revalidate-site";
import { ContentConflict } from "@/lib/content-version";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { persistProject, removeProject } from "@/lib/projects";
const paths = ["/admin/images", "/projects", "/admin/projects"];

export async function saveProject(input: Parameters<typeof persistProject>[0]) {
  if (!await isAdminAuthenticated()) return { error: "登录已失效，请重新登录管理台。" };
  try {
    const { result: id, syncPending } = await withImageContentWrite(() => persistProject(input));
    return { success: true, id, ...refreshAfterWrite(paths, syncPending) };
  } catch (error) {
    return { error: error instanceof ContentConflict ? "conflict" : "保存失败，请检查标题、简介和链接。" };
  }
}
export async function deleteProject(id: number, version: string) {
  if (!await isAdminAuthenticated()) return { error: "登录已失效，请重新登录管理台。" };
  try {
    const { syncPending } = await withImageContentWrite(() => removeProject(id, version));
    return { success: true, ...refreshAfterWrite(paths, syncPending) };
  } catch (error) {
    return { error: error instanceof ContentConflict ? "conflict" : "删除失败，请重试。" };
  }
}
