import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getImageLibrarySnapshot } from "@/lib/image-library";
import { redirect } from "next/navigation";
import { ImagesPageView } from "./images-page-view";

export const dynamic = "force-dynamic";

export default async function ImagesPage() {
  if (!await isAdminAuthenticated()) redirect("/admin-login?next=/admin/images");
  const images = await getImageLibrarySnapshot().catch(() => {
    // The opened page can retry with a visible error and recovery controls.
    console.warn("Image library snapshot unavailable");
    return null;
  });
  return <ImagesPageView images={images} />;
}
