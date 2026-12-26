import { getPublishedArticles } from "@/lib/data";
import { getNotes } from "@/lib/notes";
import { getProjects } from "@/lib/projects";
import { noteTitle } from "@/lib/note-labels";
import { AboutView } from "./about-view";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const [{ articles }, notes, projects] = await Promise.all([
    getPublishedArticles({ limit: 1 }), getNotes(), getProjects(),
  ]);
  const post = articles[0];
  const note = notes.find(item => item.tags.includes("高频")) ?? notes[0];
  return <AboutView
    post={post && { title: post.title, slug: post.slug }}
    note={note && { id: note.id, title: noteTitle(note.title) }}
    projects={projects.map(project => project.title)}
  />;
}
