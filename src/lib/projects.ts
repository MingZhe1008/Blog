import { safeProjectUrl } from "./admin-fields";
import { eq, desc } from "drizzle-orm";
import { getDb, saveDb, schema } from "./db";
export type Project = typeof schema.projects.$inferSelect;
export async function getProjects(all = false) {
  return (await getDb())
    .select()
    .from(schema.projects)
    .where(all ? undefined : eq(schema.projects.published, true))
    .orderBy(desc(schema.projects.id))
    .all();
}
type ProjectInput = Omit<Project, "id"> & { id?: number };

export function invalidProjectField(input: ProjectInput) {
  if (!input || typeof input.title !== "string" || !input.title.trim() || input.title.length > 200) return "title";
  if (typeof input.description !== "string" || !input.description.trim() || input.description.length > 5000) return "description";
  if (!Array.isArray(input.tags) || input.tags.some(t => typeof t !== "string" || t.length > 100)) return "tags";
  if (typeof input.status !== "string" || input.status.length > 30) return "status";
  if (typeof input.published !== "boolean") return "published";
  for (const field of ["url", "sourceUrl", "coverImage"] as const) {
    if (typeof input[field] !== "string" || !safeProjectUrl(input[field])) return field;
  }
  if (input.id !== undefined && (!Number.isSafeInteger(input.id) || input.id < 1)) return "id";
}

export async function persistProject(input: ProjectInput) {
  if (invalidProjectField(input)) throw new Error("Invalid project");
  const db = await getDb();
  const { id, title, description, coverImage, url, sourceUrl, tags, status, published } = input;
  const values = { title, description, coverImage, url, sourceUrl, tags, status, published };
  values.title = values.title.trim();
  values.tags = [...new Set(values.tags.map((t) => t.trim()).filter(Boolean))];
  if (id) {
    if (!db.select().from(schema.projects).where(eq(schema.projects.id, id)).get())
      throw new Error("Project not found");
    db.update(schema.projects).set(values).where(eq(schema.projects.id, id)).run();
  } else db.insert(schema.projects).values(values).run();
  saveDb();
}
export async function removeProject(id: number) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Invalid id");
  if (
    !(await getDb())
      .delete(schema.projects)
      .where(eq(schema.projects.id, id))
      .returning({ id: schema.projects.id })
      .get()
  )
    throw new Error("Missing project");
  saveDb();
}
