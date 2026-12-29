import { getArticleSummaries } from "@/lib/data";
import { MenuPreload } from "@/components/menu-preload";
import { AdminPageView } from "./admin-page-view";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const articles = await getArticleSummaries();
  return <>
    <MenuPreload area="/admin" />
    <AdminPageView articles={articles} />
  </>;
}
