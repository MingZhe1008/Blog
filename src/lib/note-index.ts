import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "./db";
import { getNotes, type NoteSummary } from "./notes";
import { noteSections } from "./note-sections";
import { readingMinutes } from "./reading-minutes";

type Stats = { updatedAt: string; sections: number; minutes: number };
export type IndexNote = NoteSummary & Partial<Pick<Stats, "sections" | "minutes">>;

// Only cache derived counts. The current published set always comes from the DB.
const stats = new Map<number, Stats>();

export async function getNoteIndex(): Promise<IndexNote[]> {
  const db = await getDb();
  const notes = await getNotes();
  const published = new Set(notes.map(note => note.id));
  for (const id of stats.keys()) {
    if (!published.has(id)) stats.delete(id);
  }
  const changed = notes.filter(note => stats.get(note.id)?.updatedAt !== note.updatedAt);
  if (changed.length) {
    const { id, title, content, updatedAt, status } = schema.notes;
    const rows = db.select({ id, title, content, updatedAt }).from(schema.notes)
      .where(and(eq(status, "published"), inArray(id, changed.map(note => note.id)))).all();
    for (const row of rows) {
      stats.set(row.id, {
        updatedAt: row.updatedAt,
        minutes: readingMinutes(row.content),
        sections: noteSections(row.content, row.title),
      });
    }
  }
  return notes.map(note => {
    const values = stats.get(note.id);
    if (!values || values.updatedAt !== note.updatedAt) return note;
    return { ...note, minutes: values.minutes, sections: values.sections };
  });
}
