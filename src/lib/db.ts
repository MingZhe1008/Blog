import { drizzle, type SQLJsDatabase } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic, type Database as SqlJsDb } from "sql.js";
import fs from "fs";
import path from "path";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import * as schema from "./db-schema";
import { ContentStorageError } from "./content-version";
import { collectImageNames, type ImageSource } from "./image-policy";

const DB_PATH = path.join(process.cwd(), "data", "blog.db");

// Share the database across route/action module instances and development reloads.
const globalDb = globalThis as typeof globalThis & { blogDatabase?: {
  drizzleDb: SQLJsDatabase<typeof schema> | null;
  sqlDb: SqlJsDb | null;
  SQL: SqlJsStatic | null;
  initialization: Promise<SQLJsDatabase<typeof schema>> | null;
  owner: Server | null;
  diskVersion: string | null;
} };
const state = globalDb.blogDatabase ??= {
  drizzleDb: null, sqlDb: null, SQL: null, initialization: null, owner: null, diskVersion: null,
};

function digest(data: Uint8Array | string) {
  return createHash("sha256").update(data).digest("hex");
}

// sql.js keeps a whole-file snapshot for the life of the process. Reserve the
// canonical data directory before the first read, including initial creation.
// Windows named pipes and Linux abstract sockets are released even on a crash.
async function claimDatabase() {
  if (state.owner?.listening) return;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const dir = fs.realpathSync.native(path.dirname(DB_PATH));
  const windows = process.platform === "win32";
  const name = "blog-db-" + digest(windows ? dir.toLowerCase() : dir).slice(0, 40);
  const endpoint = windows ? "\\\\.\\pipe\\" + name :
    process.platform === "linux" ? "\0" + name : path.join(tmpdir(), name + ".sock");
  const owner = createServer(socket => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    owner.once("error", reject);
    owner.listen({ path: endpoint, exclusive: true }, () => {
      owner.off("error", reject);
      resolve();
    });
  });
  owner.unref();
  state.owner = owner;
}

function readDatabase() {
  try { return fs.readFileSync(DB_PATH); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function verifyDiskVersion() {
  if (!state.owner?.listening) throw new ContentStorageError("databaseBusy");
  const current = readDatabase();
  if ((current ? digest(current) : null) !== state.diskVersion) throw new ContentStorageError("databaseChanged");
}

function discardSnapshot(error: unknown): never {
  const database = state.sqlDb;
  state.drizzleDb = null;
  state.sqlDb = null;
  state.initialization = null;
  database?.close();
  throw error instanceof ContentStorageError ? error : new ContentStorageError("databaseUnavailable");
}

// A deletion may not need an index write during synchronization. Validate
// the snapshot before acting on the cached "unused" result, not just on save.
export function assertCurrentDatabase() {
  if (!state.sqlDb) throw new ContentStorageError("databaseUnavailable");
  try { verifyDiskVersion(); }
  catch (error) { discardSnapshot(error); }
}

async function getSQL(): Promise<SqlJsStatic> {
  if (!state.SQL) {
    const wasmPath = path.join(
      process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm"
    );
    state.SQL = await initSqlJs({ locateFile: () => wasmPath });
  }
  return state.SQL;
}

function ensureTables(database: SqlJsDb) {
  database.run(`CREATE TABLE IF NOT EXISTS image_assets (
    name TEXT PRIMARY KEY, created_at TEXT NOT NULL,
    last_uploaded_at TEXT NOT NULL, unreferenced_since TEXT
  )`);
  const hasProjects = database.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='projects'").length > 0;
  database.run(`CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL,
    cover_image TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT '持续更新', published INTEGER NOT NULL DEFAULT 0
  )`);
  if (!hasProjects) database.run(`INSERT INTO projects (title, description, url, source_url, tags, published)
    VALUES ('MingZhe 个人博客', '记录编程与 AI 实践，整理学习笔记，分享读书摘录。', '/blog', 'https://github.com/MingZhe1008/Blog', '["Next.js","TypeScript","SQLite","Tailwind CSS"]', 1)`);
  database.run(`CREATE TABLE IF NOT EXISTS reading_excerpts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL,
    source TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
  )`);
  database.run(`
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      path TEXT NOT NULL DEFAULT '[]',
      tags TEXT NOT NULL DEFAULT '[]',
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  database.run(`
    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      content TEXT NOT NULL,
      excerpt TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      tags TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
}

export async function getDb(): Promise<SQLJsDatabase<typeof schema>> {
  if (state.drizzleDb) return state.drizzleDb;
  if (!state.initialization) state.initialization = initializeDb().catch(error => {
    state.initialization = null;
    if (error instanceof ContentStorageError) throw error;
    throw new ContentStorageError(error?.code === "EADDRINUSE" ? "databaseBusy" : "databaseUnavailable");
  });
  return state.initialization;
}

async function initializeDb(): Promise<SQLJsDatabase<typeof schema>> {
  const sql = await getSQL();

  await claimDatabase();
  const buffer = readDatabase();
  // Only an unused data directory may bootstrap a new database. A temporary
  // loss of a previously loaded file must never create a fresh empty site.
  if (buffer?.length === 0 || (!buffer && state.diskVersion !== null)) {
    throw new ContentStorageError("databaseUnavailable");
  }
  state.diskVersion = buffer ? digest(buffer) : null;
  const database = new sql.Database(buffer);
  const version = () => database.exec("PRAGMA schema_version")[0].values[0][0];
  try {
    const before = version();
    ensureTables(database);
    if (!buffer || before !== version()) persist(database);
    state.drizzleDb = drizzle(database, { schema });
    state.sqlDb = database;
    return state.drizzleDb;
  } catch (error) {
    database.close();
    throw error;
  }
}

function persist(database: SqlJsDb) {
  if (!state.owner?.listening) throw new Error("Database ownership lost");
  const data = database.export();
  const nextVersion = digest(data);
  // Stay on the same filesystem. Rename is the only step that changes the live file.
  const temp = `${DB_PATH}.${randomUUID()}.tmp`;
  const fd = fs.openSync(temp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, data);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    // Also fail closed after an external replacement, restore or removal.
    verifyDiskVersion();
    fs.renameSync(temp, DB_PATH);
    state.diskVersion = nextVersion;
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { console.warn("Database temporary file cleanup failed"); }
    throw error;
  }
}

type ImageChange = { before?: ImageSource["fields"]; after?: ImageSource["fields"] };

// Reset the grace period for a removed reference, even if the library isn't
// opened between adding and removing it. A shared file remains protected by
// the full live reference check before any deletion. Unknown files are left
// for first-time enrollment by the library, which grants a full seven days.
function updateImageDates(database: SqlJsDb, change: ImageChange) {
  const before = collectImageNames(change.before ?? []);
  const after = collectImageNames(change.after ?? []);
  const now = new Date().toISOString();
  for (const name of before) {
    if (!after.has(name)) database.run("UPDATE image_assets SET unreferenced_since = ? WHERE name = ?", [now, name]);
  }
  for (const name of after) {
    if (!before.has(name)) database.run("UPDATE image_assets SET unreferenced_since = NULL WHERE name = ?", [name]);
  }
}

export function saveDb(images?: ImageChange) {
  const database = state.sqlDb;
  if (!database) throw new Error("Database unavailable");
  try {
    // Keep the content and its image metadata in the same disk commit.
    if (images) updateImageDates(database, images);
    persist(database);
  } catch (error) {
    // Discard the dirty handle shared by all routes. The next read reloads the last commit.
    discardSnapshot(error);
  }
}

export { schema };
