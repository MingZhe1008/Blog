import { createHash } from "node:crypto";
import { safeProjectUrl } from "./admin-fields";
import { eq, desc } from "drizzle-orm";
import { getDb, saveDb, schema } from "./db";
import { ContentConflict } from "./content-version";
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
  db.transaction(tx => {
    const match = eq(schema.projects.id, id);
    const current = tx.select().from(schema.projects).where(match).get();
    if (!current || version !== versionOf(current)) throw new ContentConflict();
    if (values) tx.update(schema.projects).set(values).where(match).run();
    else tx.delete(schema.projects).where(match).run();
  });
}

export async function persistProject(input: ProjectInput) {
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
  if (id) changeProject(db, id, input.version, values);
  const savedId = id ?? db.insert(schema.projects).values(values).returning({ id: schema.projects.id }).get().id;
  saveDb();
  return savedId;
}
export async function removeProject(id: number, version: string) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Invalid id");
  changeProject(await getDb(), id, version);
  saveDb();
}
