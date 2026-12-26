import type { Metadata } from "next";
import { ProjectsView } from "./projects-view";
import { getProjects } from "@/lib/projects";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "项目 | MingZhe" };

export default async function ProjectsPage() {
  const projects = (await getProjects()).map(({ id, title, description, coverImage, sourceUrl, tags, status }) => ({
    id, title, description, coverImage, sourceUrl, tags, status,
  }));
  return <ProjectsView projects={projects} />;
}
