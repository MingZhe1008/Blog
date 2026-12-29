"use server";

import { revalidateSitePath as revalidatePath } from "@/lib/revalidate-site";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { writeFailure } from "@/lib/content-version";
import { getImageLibrary, storeImage, retainImage, removeImages, validImageSelection, type UploadedImage } from "@/lib/image-library";
import { validateUpload, type UploadIssue } from "@/lib/upload-format";

export type ImageFailure = {
  reason?: string;
  message?: string;
  error: UploadIssue | "unauthorized" | "uploadUnconfirmed" | "imageUnavailable" |
    "invalidSelection" | "deleteFailed" | "imageProtected" | "cleanupFailed";
};
const unauthorized = { error: "unauthorized" } as const;

export async function uploadImageFile(formData: FormData): Promise<{ url: string; reused: boolean; refreshPending?: true } | ImageFailure> {
  if (!await isAdminAuthenticated()) return unauthorized;
  try {
    const upload = await validateUpload(formData instanceof FormData ? formData.get("file") : null);
    if ("error" in upload) return upload;
    const result = await storeImage(upload.bytes, upload.extension);
    return revalidatePath("/admin/images") ? result : { ...result, refreshPending: true };
  } catch (error) {
    return { error: "uploadUnconfirmed", ...writeFailure(error) };
  }
}

export async function listUploadedImages(): Promise<UploadedImage[] | typeof unauthorized> {
  if (!await isAdminAuthenticated()) return unauthorized;
  try {
    const images = await getImageLibrary();
    // Invalidate the old snapshot in the action response, before navigation
    // can cancel a separate client refresh and restore that snapshot.
    if (revalidatePath("/admin/images")) return images;
  } catch { throw new Error("Image library unavailable"); }
  throw new Error("Image library refresh unavailable");
}

export async function retainUploadedImage(name: string): Promise<{ success: true; refreshPending?: true } | ImageFailure> {
  if (!await isAdminAuthenticated()) return unauthorized;
  if (!validImageSelection([name])) return { error: "invalidSelection" };
  try {
    await retainImage(name);
    return revalidatePath("/admin/images") ? { success: true } : { success: true, refreshPending: true };
  } catch (error) { return { error: "imageUnavailable", ...writeFailure(error) }; }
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
  } catch (error) { return { error: "deleteFailed", ...writeFailure(error) }; }
}

export async function cleanupUnusedImages(names: string[]): Promise<Awaited<ReturnType<typeof removeImages>> | ImageFailure> {
  if (!await isAdminAuthenticated()) return unauthorized;
  if (!validImageSelection(names)) return { error: "invalidSelection" };
  try {
    const result = await removeImages(names, true);
    return revalidatePath("/admin/images") ? result : { ...result, refreshPending: true };
  } catch (error) { return { error: "cleanupFailed", ...writeFailure(error) }; }
}
