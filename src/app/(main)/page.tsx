import { getHomeTopics } from "@/lib/data";
import { HomeView } from "./home-view";
import { getReadingExcerpts } from "@/lib/reading-excerpts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [topics, excerpts] = await Promise.all([getHomeTopics(), getReadingExcerpts()]);
  return <HomeView topics={topics} excerpts={excerpts} />;
}
