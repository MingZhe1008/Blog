import { and, eq, desc } from "drizzle-orm";
import { getDb, saveDb, schema } from "./db";
import { checkText, checkTextList, ContentConflict, InvalidContent, nextUpdatedAt, requireVersion } from "./content-version";

export type Note = typeof schema.notes.$inferSelect;
export type NoteSummary = Omit<Note, "content">;
export class DuplicateFolder extends Error {}
export async function getNotes(publishedOnly = true): Promise<NoteSummary[]> {
  return listNotes(await getDb(), publishedOnly);
}
function listNotes(db: Awaited<ReturnType<typeof getDb>>, publishedOnly: boolean) {
  return db.select({
    id: schema.notes.id, title: schema.notes.title, path: schema.notes.path,
    tags: schema.notes.tags, status: schema.notes.status,
    createdAt: schema.notes.createdAt, updatedAt: schema.notes.updatedAt,
  }).from(schema.notes).where(publishedOnly ? eq(schema.notes.status, "published") : undefined)
    .orderBy(desc(schema.notes.updatedAt), desc(schema.notes.id)).all();
}
export async function getNote(id: number) {
  return (await getDb()).select().from(schema.notes).where(eq(schema.notes.id, id)).get();
}
export async function moveNotePath(id: number, path: string[], expectedPath: string[]) {
  checkTextList("path", path);
  checkTextList("expectedPath", expectedPath);
  if (!Number.isSafeInteger(id) || id < 1) throw new InvalidContent("id");
  validatePath(path);
  const db = await getDb();
  const notes = listNotes(db, false);
  const note = notes.find(n => n.id === id);
  if (!note || JSON.stringify(note.path) !== JSON.stringify(expectedPath)) throw new ContentConflict();
  const target = path.map(p => p.trim());
  if (JSON.stringify(target) === JSON.stringify(note.path)) return false;
  if (!notes.some(n => target.every((p, i) => n.path[i] === p))) throw new ContentConflict();
  // Update only location; preserve the latest content, tags and publication state.
  db.update(schema.notes).set({ path: target, updatedAt: nextUpdatedAt(note.updatedAt) }).where(eq(schema.notes.id, id)).run();
  saveDb();
  return true;
}
export async function moveNoteFolder(source: string[], parent: string[], expected: {id: number; path: string[]}[]) {
  checkTextList("source", source);
  checkTextList("parent", parent);
  const valid = (path: string[]) => Array.isArray(path) && path.length <= 12 && path.every(p => typeof p === "string" && !!p.trim() && p.length <= 100 && p === p.trim());
  const starts = (path: string[], prefix: string[]) => prefix.every((p,i) => path[i] === p);
  if (!valid(source) || !source.length) throw new InvalidContent("source");
  if (!valid(parent) || starts(parent, source)) throw new InvalidContent("parent");
  validateSnapshot(expected, false);
  const db = await getDb();
  const notes = listNotes(db, false), destination = [...parent, source[source.length - 1]];
  if (parent.length && !notes.some(n => starts(n.path, parent))) throw new ContentConflict();
  const affected = notes.filter(n => starts(n.path, source));
  const snapshot = (items: {id: number; path: string[]}[]) => JSON.stringify(items.map(n => ({id:n.id,path:n.path})).sort((a,b) => a.id-b.id));
  if (!affected.length || snapshot(affected) !== snapshot(expected)) throw new ContentConflict();
  if (notes.some(n => starts(n.path, destination))) throw new DuplicateFolder();
  const updates = affected.map(n => ({id:n.id,path:[...destination,...n.path.slice(source.length)]}));
  if (updates.some(n => n.path.length > 12)) throw new InvalidContent("path", "tooDeep");
  const updatedAt = nextUpdatedAt(affected[0].updatedAt);
  db.transaction(tx => { for (const n of updates) tx.update(schema.notes).set({path:n.path,updatedAt}).where(eq(schema.notes.id,n.id)).run(); });
  saveDb();
}
export type NoteTreeChange = { kind: "note"; id: number } | { kind: "folder"; path: string[] };
function validateSnapshot(items: {id: number; path: string[]; updatedAt?: string}[], versioned: boolean) {
  if (!Array.isArray(items)) throw new InvalidContent("expected");
  for (const item of items) {
    if (!item || !Number.isSafeInteger(item.id) || item.id < 1) throw new InvalidContent("expected");
    checkTextList("expected", item.path);
    if (versioned) requireVersion(item.updatedAt);
  }
}

function validatePath(path: string[]) {
  if (!path.length || path.some(p => !p.trim())) throw new InvalidContent("path", "required");
  if (path.length > 12) throw new InvalidContent("path", "tooDeep");
  if (path.some(p => p.length > 100)) throw new InvalidContent("path", "tooLong");
}

export async function changeNoteTree(target: NoteTreeChange, operation: "rename" | "delete", name: string, expected: NoteSummary[]) {
  if (!target || !["note","folder"].includes(target.kind)) throw new InvalidContent("target");
  if (!["rename","delete"].includes(operation)) throw new InvalidContent("operation");
  if (operation === "rename") {
    checkText("name", name);
    if (!name.trim()) throw new InvalidContent("name", "required");
    if (name.length > (target.kind === "folder" ? 100 : 200)) throw new InvalidContent("name", "tooLong");
  }
  if (target.kind === "note" && (!Number.isSafeInteger(target.id) || target.id < 1)) throw new InvalidContent("id");
  if (target.kind === "folder") {
    checkTextList("path", target.path);
    validatePath(target.path);
  }
  validateSnapshot(expected, true);
  const db = await getDb();
  const notes = listNotes(db, false);
  const affected = notes.filter(n => target.kind === "note" ? n.id === target.id : target.path.every((p,i) => n.path[i] === p));
  const snapshot = (items: NoteSummary[]) => JSON.stringify(items.map(n => ({id:n.id,path:n.path,updatedAt:n.updatedAt})).sort((a,b) => a.id-b.id));
  if (!affected.length || snapshot(affected) !== snapshot(expected)) throw new ContentConflict();
  const destination = operation === "rename" && target.kind === "folder" ? [...target.path.slice(0,-1),name.trim()] : [];
  if (operation === "rename" && target.kind === "folder" && notes.some(n => destination.every((p,i) => n.path[i] === p))) throw new DuplicateFolder();
  const updatedAt = nextUpdatedAt(affected[0].updatedAt);
  const removed: string[] = [];
  db.transaction(tx => { for (const note of affected) {
    if (operation === "delete") {
      const row = tx.delete(schema.notes).where(eq(schema.notes.id, note.id)).returning({ content: schema.notes.content }).get();
      if (!row) throw new ContentConflict();
      removed.push(row.content);
    }
    else tx.update(schema.notes).set(target.kind === "note" ? {title:name.trim(),updatedAt} : {path:[...destination,...note.path.slice(target.path.length)],updatedAt}).where(eq(schema.notes.id,note.id)).run();
  }});
  saveDb(removed.length ? { before: removed } : undefined);
}
type NoteInput = {
  id?: number; updatedAt?: string; title: string; path: string[]; tags: string[]; content: string; status: "draft" | "published";
};
export function validateNote(input: NoteInput) {
  checkText("title", input?.title);
  checkText("content", input?.content);
  checkTextList("path", input?.path);
  checkTextList("tags", input?.tags);
  if (!input.title.trim() || input.title.length > 200) throw new InvalidContent("title", input.title.trim() ? "tooLong" : "required");
  if (!input.content.trim()) throw new InvalidContent("content", "required");
  validatePath(input.path);
  if (input.tags.some(t => t.length > 100)) throw new InvalidContent("tags", "tooLong");
  if (!["draft", "published"].includes(input.status)) throw new InvalidContent("status");
  if (input.id !== undefined && (!Number.isSafeInteger(input.id) || input.id < 1)) throw new InvalidContent("id");
  return input.id === undefined ? undefined : requireVersion(input.updatedAt);
}

export async function persistNote(input: NoteInput) {
  const version = validateNote(input);
  const db = await getDb();
  const values = { title: input.title.trim(), content: input.content, path: input.path.map(p => p.trim()),
    tags: [...new Set(input.tags.map(t => t.trim()).filter(Boolean))],
    status: input.status, updatedAt: nextUpdatedAt(version) };
  if (input.id !== undefined) {
    const match = and(eq(schema.notes.id, input.id), eq(schema.notes.updatedAt, version!));
    const old = db.select({ content: schema.notes.content }).from(schema.notes).where(match).get();
    if (!old) throw new ContentConflict();
    const row = db.update(schema.notes).set(values)
      .where(match)
      .returning({ id: schema.notes.id }).get();
    if (!row) throw new ContentConflict();
    saveDb(old.content === input.content ? undefined : { before: [old.content], after: [input.content] });
    return { id: input.id, updatedAt: values.updatedAt };
  }
  const result = db.insert(schema.notes).values({ ...values, createdAt: values.updatedAt }).returning({ id: schema.notes.id }).get();
  saveDb({ after: [input.content] });
  return { id: result.id, updatedAt: values.updatedAt };
}
