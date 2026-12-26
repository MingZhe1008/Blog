import { notFound } from "next/navigation";
import { getNote } from "@/lib/notes";
import { MDXContent } from "@/components/mdx-renderer";
import { noteTitle } from "@/lib/note-labels";
import { NoteMeta } from "@/components/note-meta";
import { readingMinutes } from "@/lib/reading-minutes";
export const dynamic = "force-dynamic";
export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const note = await getNote(Number(id));
  if (!note || note.status !== "published") notFound();
  const minutes = readingMinutes(note.content);
  return (
    <article data-note-id={note.id} data-reading-minutes={minutes} className="reading-panel note-reading">
      <header>
        <p className="note-path">{note.path.join(" / ")}</p>
        <h1>{noteTitle(note.title)}</h1>
        <NoteMeta tags={note.tags} minutes={minutes} />
      </header>
      <MDXContent source={note.content} note />
    </article>
  );
}
