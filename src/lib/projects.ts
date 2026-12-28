import { createHash } from "node:crypto";
import { safeProjectUrl } from "./admin-fields";
import { eq, desc } from "drizzle-orm";
import { getDb, saveDb, schema } from "./db";
import { checkText, checkTextList, ContentConflict, InvalidContent } from "./content-version";
type ProjectRow = typeof schema.projects.$inferSelect;
export type Project = ProjectRow & { version: string };
export type ProjectInput = Omit<ProjectRow, "id"> & { id?: number; version?: string };

// Projects have no updated_at column. Fingerprint the complete admin snapshot, including visibility.
function versionOf(row: ProjectRow) {
  return createHash("sha256").update(JSON.stringify(row)).digest("hex");
}

export async function getPublicProjects() {
  // Client component props are included in the public response, even for fields the view never renders.
  const { id, title, description, coverImage, sourceUrl, tags, status } = schema.projects;
  return (await getDb())
    .select({ id, title, description, coverImage, sourceUrl, tags, status })
    .from(schema.projects)
    .where(eq(schema.projects.published, true))
    .orderBy(desc(id))
    .all();
}
export type PublicProject = Awaited<ReturnType<typeof getPublicProjects>>[number];

export async function getAdminProjects(): Promise<Project[]> {
  return (await getDb())
    .select()
    .from(schema.projects)
    .orderBy(desc(schema.projects.id))
    .all()
    .map(row => ({ ...row, version: versionOf(row) }));
}

function changeProject(db: Awaited<ReturnType<typeof getDb>>, id: number, version?: string, values?: Omit<ProjectRow, "id">) {
  return db.transaction(tx => {
    const match = eq(schema.projects.id, id);
    const current = tx.select().from(schema.projects).where(match).get();
    if (!current || version !== versionOf(current)) throw new ContentConflict();
    if (values) tx.update(schema.projects).set(values).where(match).run();
    else tx.delete(schema.projects).where(match).run();
    return current;
  });
}

function imageFields(row: Omit<ProjectRow, "id">) {
  return [row.coverImage, row.description, row.url, row.sourceUrl];
}

export function validateProject(input: ProjectInput) {
  for (const key of ["title", "description", "status", "url", "sourceUrl", "coverImage"] as const) checkText(key, input?.[key]);
  checkTextList("tags", input.tags);
  if (!input.title.trim() || input.title.length > 200) throw new InvalidContent("title", input.title.trim() ? "tooLong" : "required");
  if (!input.description.trim() || input.description.length > 5000) throw new InvalidContent("description", input.description.trim() ? "tooLong" : "required");
  if (input.tags.some(t => t.length > 100)) throw new InvalidContent("tags", "tooLong");
  if (input.status.length > 30) throw new InvalidContent("status", "tooLong");
  if (typeof input.published !== "boolean") throw new InvalidContent("published");
  for (const key of ["url", "sourceUrl", "coverImage"] as const) {
    if (!safeProjectUrl(input[key])) throw new InvalidContent(key);
  }
  if (input.id !== undefined && (!Number.isSafeInteger(input.id) || input.id < 1)) throw new InvalidContent("id");
}

export async function persistProject(input: ProjectInput) {
  validateProject(input);
  const db = await getDb();
  const { id, title, description, coverImage, url, sourceUrl, tags, status, published } = input;
  const values = { title, description, coverImage, url, sourceUrl, tags, status, published };
  values.title = values.title.trim();
  values.tags = [...new Set(values.tags.map((t) => t.trim()).filter(Boolean))];
  const old = id ? changeProject(db, id, input.version, values) : undefined;
  const savedId = id ?? db.insert(schema.projects).values(values).returning({ id: schema.projects.id }).get().id;
  saveDb({ before: old && imageFields(old), after: imageFields(values) });
  return savedId;
}
export async function removeProject(id: number, version: string) {
  if (!Number.isSafeInteger(id) || id < 1) throw new InvalidContent("id");
  const old = changeProject(await getDb(), id, version);
  saveDb({ before: imageFields(old) });
}
