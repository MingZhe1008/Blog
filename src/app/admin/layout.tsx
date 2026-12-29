import "./admin.css";
import "./articles.css";
import "codemirror/lib/codemirror.css";
import { getDb, schema } from "@/lib/db";
import { count } from "drizzle-orm";
import { readdir } from "node:fs/promises";
import { validImageName } from "@/lib/image-policy";
import { AdminShell } from "./shell";
export const dynamic = "force-dynamic";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const db = await getDb();
  const counts = [schema.articles, schema.projects, schema.notes, schema.readingExcerpts].map(
    (table) => db.select({ total: count() }).from(table).get()!.total,
  );
  const images = await readdir("public/uploads", { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  return (
    <AdminShell counts={[...counts, images.filter((i) => i.isFile() && validImageName(i.name)).length]}>
      {children}
    </AdminShell>
  );
}
