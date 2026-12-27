import { listUploadedImages } from "@/server-actions/upload";
import { redirect } from "next/navigation";
import { ImagesPageView } from "./images-page-view";

export const dynamic = "force-dynamic";

export default async function ImagesPage() {
  const images = await listUploadedImages();
  if ("error" in images) redirect("/admin-login?next=/admin/images");
  return <ImagesPageView images={images} />;
}
