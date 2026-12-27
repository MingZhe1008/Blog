import { and, desc, eq } from "drizzle-orm";
import { getDb, saveDb, schema } from "./db";
import { ContentConflict, nextUpdatedAt, requireVersion } from "./content-version";
export type ReadingExcerpt = typeof schema.readingExcerpts.$inferSelect;
export type ExcerptInput = { id?: number; updatedAt?: string; text: string; source: string; enabled: boolean };
export async function getReadingExcerpts(enabledOnly = true) {
  return (await getDb()).select().from(schema.readingExcerpts)
    .where(enabledOnly ? eq(schema.readingExcerpts.enabled, true) : undefined)
    .orderBy(desc(schema.readingExcerpts.id)).all();
}
export async function persistReadingExcerpt(input: ExcerptInput) {
  if (!input || typeof input.text !== "string" || !input.text.trim() || input.text.length > 2000 ||
      typeof input.source !== "string" || !input.source.trim() || input.source.length > 200 ||
      typeof input.enabled !== "boolean" ||
      (input.id !== undefined && (!Number.isSafeInteger(input.id) || input.id < 1))) throw new Error("Invalid excerpt");
  const version = input.id === undefined ? undefined : requireVersion(input.updatedAt);
  const db = await getDb();
  const values = { text: input.text.trim(), source: input.source.trim(), enabled: input.enabled, updatedAt: nextUpdatedAt(version) };
  let id = input.id;
  if (id !== undefined) {
    const table = schema.readingExcerpts;
    const row = db.update(table).set(values).where(and(eq(table.id, id), eq(table.updatedAt, version!)))
      .returning({ id: table.id }).get();
    if (!row) throw new ContentConflict();
  } else {
    id = db.insert(schema.readingExcerpts).values(values).returning({ id: schema.readingExcerpts.id }).get().id;
  }
  saveDb();
  return id;
}
