"use server";
import { withImageContentWrite } from "@/lib/image-library";
import { revalidateSitePath as revalidatePath } from "@/lib/revalidate-site";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { invalidProjectField, persistProject, removeProject } from "@/lib/projects";
export async function saveProject(input: Parameters<typeof persistProject>[0]) {
  if (!await isAdminAuthenticated()) return { error: "登录已失效，请重新登录管理台。" };
  const field = invalidProjectField(input);
  if (field) return { field, error: "请检查项目填写内容。" };
  try {
    await withImageContentWrite(() => persistProject(input));
    revalidatePath("/admin/images");
    revalidatePath("/projects");
    revalidatePath("/admin/projects");
    return { success: true };
  } catch {
    return { error: "保存结果未确认，请先刷新项目列表核对。" };
  }
}
export async function deleteProject(id: number) {
  if (!await isAdminAuthenticated()) return { error: "登录已失效，请重新登录管理台。" };
  try { await withImageContentWrite(() => removeProject(id)); revalidatePath("/admin/images"); revalidatePath("/projects"); revalidatePath("/admin/projects"); return { success: true }; }
  catch { return { error: "删除失败，请重试。" }; }
}
