import { getHomeTopics } from "@/lib/data";
import { HomeView } from "./home-view";
import { MenuPreload } from "@/components/menu-preload";
import { getReadingExcerpts } from "@/lib/reading-excerpts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [topics, excerpts] = await Promise.all([getHomeTopics(), getReadingExcerpts()]);
  return <>
    <MenuPreload area="/(main)" />
    <HomeView topics={topics} excerpts={excerpts} />
  </>;
}
