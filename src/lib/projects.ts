import { safeProjectUrl } from "./admin-fields";
import { eq, desc } from "drizzle-orm";
import { getDb, saveDb, schema } from "./db";
export type Project = typeof schema.projects.$inferSelect;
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

export async function getAdminProjects() {
  return (await getDb())
    .select()
    .from(schema.projects)
    .orderBy(desc(schema.projects.id))
    .all();
}
export async function persistProject(input: Omit<Project, "id"> & { id?: number }) {
  if (
    !input ||
    typeof input.title !== "string" ||
    typeof input.description !== "string" ||
    !input.title.trim() ||
    input.title.length > 200 ||
    !input.description?.trim() ||
    input.description.length > 5000 ||
    !Array.isArray(input.tags) ||
    input.tags.some((t) => typeof t !== "string" || t.length > 100) ||
    typeof input.status !== "string" ||
    input.status.length > 30 ||
    typeof input.published !== "boolean" ||
    ![input.url, input.sourceUrl, input.coverImage].every((v) => typeof v === "string" && safeProjectUrl(v)) ||
    (input.id !== undefined && (!Number.isSafeInteger(input.id) || input.id < 1))
  )
    throw new Error("Invalid project");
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
