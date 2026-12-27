"use server";

import { revalidateSitePath as revalidatePath } from "@/lib/revalidate-site";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getImageLibrary, storeImage, retainImage, removeImages, validImageSelection, type UploadedImage } from "@/lib/image-library";
import { validateUpload, type UploadIssue } from "@/lib/upload-format";

export type ImageFailure = {
  error: UploadIssue | "unauthorized" | "uploadUnconfirmed" | "imageUnavailable" |
    "invalidSelection" | "deleteFailed" | "imageProtected" | "cleanupFailed";
};
const unauthorized = { error: "unauthorized" } as const;

export async function uploadImageFile(formData: FormData): Promise<{ url: string; reused: boolean } | ImageFailure> {
  if (!await isAdminAuthenticated()) return unauthorized;
  try {
    const upload = await validateUpload(formData instanceof FormData ? formData.get("file") : null);
    if ("error" in upload) return upload;
    const result = await storeImage(upload.bytes, upload.extension);
    revalidatePath("/admin/images");
    return result;
  } catch {
    return { error: "uploadUnconfirmed" };
  }
}

export async function listUploadedImages(): Promise<UploadedImage[] | typeof unauthorized> {
  if (!await isAdminAuthenticated()) return unauthorized;
  try { return await getImageLibrary(); }
  catch { throw new Error("Image library unavailable"); }
}

export async function retainUploadedImage(name: string): Promise<{ success: true } | ImageFailure> {
  if (!await isAdminAuthenticated()) return unauthorized;
  if (!validImageSelection([name])) return { error: "invalidSelection" };
  try { await retainImage(name); revalidatePath("/admin/images"); return { success: true }; }
  catch { return { error: "imageUnavailable" }; }
}

export async function deleteUploadedImage(name: string): Promise<{ success: true; refreshPending?: true } | ImageFailure> {
  if (!await isAdminAuthenticated()) return unauthorized;
  if (!validImageSelection([name])) return { error: "invalidSelection" };
  try {
    const result = await removeImages([name], false);
    const refreshed = revalidatePath("/admin/images");
    if (result.failed.length) return { error: "deleteFailed" };
    if (!result.deleted.length) return { error: "imageProtected" };
    return result.refreshPending || !refreshed ? { success: true, refreshPending: true } : { success: true };
  } catch { return { error: "deleteFailed" }; }
}

export async function cleanupUnusedImages(names: string[]): Promise<Awaited<ReturnType<typeof removeImages>> | ImageFailure> {
  if (!await isAdminAuthenticated()) return unauthorized;
  if (!validImageSelection(names)) return { error: "invalidSelection" };
  try {
    const result = await removeImages(names, true);
    return revalidatePath("/admin/images") ? result : { ...result, refreshPending: true };
  } catch { return { error: "cleanupFailed" }; }
}
