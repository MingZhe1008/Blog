"use server";

import { revalidateSitePath as revalidatePath } from "@/lib/revalidate-site";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getImageLibrary, storeImage, retainImage, removeImages, type UploadedImage } from "@/lib/image-library";
import { uploadExtension } from "@/lib/upload-format";

const unauthorized = "登录已失效，请重新登录管理台。 / Please sign in again.";

export async function uploadImageFile(formData: FormData): Promise<{ url: string; reused: boolean } | { error: string }> {
  if (!await isAdminAuthenticated()) return { error: unauthorized };
  try {
    const file = formData.get("file");
    if (!(file instanceof File) || !file.size) return { error: "未找到图片文件 / Image file missing" };
    if (file.size > 10 * 1024 * 1024) return { error: "图片最大 10MB / Maximum image size: 10MB" };
    const bytes = Buffer.from(await file.arrayBuffer());
    const ext = await uploadExtension(file.type, bytes);
    if (!ext) return { error: "图片损坏或格式不符，请选择 JPG、PNG、GIF、WebP 或 SVG。 / Invalid image. Choose a JPG, PNG, GIF, WebP or SVG file." };
    const result = await storeImage(bytes, ext);
    revalidatePath("/admin/images");
    return result;
  } catch {
    return { error: "上传结果未确认，请先核对图片库。 / Upload not confirmed. Check the library first." };
  }
}

export async function listUploadedImages(): Promise<UploadedImage[]> {
  if (!await isAdminAuthenticated()) throw new Error("Unauthorized");
  return getImageLibrary();
}

export async function retainUploadedImage(name: string) {
  if (!await isAdminAuthenticated()) return { error: unauthorized };
  try { await retainImage(name); revalidatePath("/admin/images"); return { success: true }; }
  catch { return { error: "图片不存在或续期失败 / Image unavailable" }; }
}

export async function deleteUploadedImage(name: string): Promise<{ success: true } | { error: string }> {
  if (!await isAdminAuthenticated()) return { error: unauthorized };
  try {
    const result = await removeImages([name], false);
    revalidatePath("/admin/images");
    if (!result.deleted.length) return { error: "图片正在使用或已不存在，未删除。 / Image is in use or no longer exists." };
    return { success: true };
  } catch { return { error: "删除失败，请重试。 / Delete failed. Please try again." }; }
}

export async function cleanupUnusedImages(names: string[]) {
  if (!await isAdminAuthenticated()) return { error: unauthorized };
  try {
    if(!Array.isArray(names)||names.some(v=>typeof v!=="string"))return {error:"无效的图片选择 / Invalid image selection"}
    const result = await removeImages(names, true);
    revalidatePath("/admin/images"); return result;
  } catch { return { error: "清理失败，请刷新后重试。 / Cleanup failed. Please refresh and retry." }; }
}
