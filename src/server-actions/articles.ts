"use server";
import { validSlug } from "@/lib/admin-fields";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, saveDb, schema } from "@/lib/db";
import { withImageContentWrite } from "@/lib/image-library";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { revalidateSitePath } from "@/lib/revalidate-site";
import type { Article } from "@/lib/data";

type Draft = Pick<Article, "title" | "content" | "slug" | "status"> & {
  excerpt: string;
  coverImage: string;
  tags: string[];
};
type Target = Pick<Article, "id" | "updatedAt">;
function validate(data: Draft) {
  if (!data || typeof data.title !== "string" || !data.title.trim()) return "title";
  if (typeof data.content !== "string" || !data.content.trim()) return "content";
  if (typeof data.slug !== "string" || !validSlug(data.slug)) return "slug";
  if (
    typeof data.excerpt !== "string" ||
    typeof data.coverImage !== "string" ||
    !Array.isArray(data.tags) ||
    data.tags.some((v) => typeof v !== "string") ||
    !["draft", "published"].includes(data.status)
  )
    return "invalid";
}
const table = schema.articles;
async function write(target: Target | null, draft?: Draft) {
  try {
    if (!(await isAdminAuthenticated())) return { error: "unauthorized" } as const;
    if (
      target !== null &&
      (!target ||
        !Number.isSafeInteger(target.id) ||
        target.id < 1 ||
        typeof target.updatedAt !== "string" ||
        !target.updatedAt)
    )
      return { error: "invalid" } as const;
    if (draft !== undefined) {
      const error = validate(draft);
      if (error) return { error } as const;
    }
    const result = await withImageContentWrite(async () => {
      const db = await getDb();
      const old = target
        ? db
            .select({ slug: table.slug, updatedAt: table.updatedAt })
            .from(table)
            .where(eq(table.id, target.id))
            .get()
        : null;
      if (target && (!old || old.updatedAt !== target.updatedAt)) return { error: "conflict" } as const;
      const condition = target ? and(eq(table.id, target.id), eq(table.updatedAt, target.updatedAt)) : undefined;
      const fields = { id: table.id, slug: table.slug, updatedAt: table.updatedAt };
      let row;
      if (draft) {
        const { title, content, status, coverImage, excerpt, tags } = draft;
        let slug = draft.slug.trim();
        const duplicate = db.select({ id: table.id }).from(table).where(eq(table.slug, slug)).get();
        if (duplicate && duplicate.id !== target?.id) {
          if (target) return { error: "duplicate" } as const;
          slug += "-" + randomBytes(3).toString("hex");
        }
        const now = new Date(Math.max(Date.now(), (Date.parse(old?.updatedAt ?? "") || 0) + 1)).toISOString();
        const values = { title: title.trim(), content, status, slug, coverImage, excerpt, tags, updatedAt: now };
        row = target
          ? db.update(table).set(values).where(condition).returning(fields).get()
          : db
              .insert(table)
              .values({ ...values, createdAt: now })
              .returning(fields)
              .get();
      } else if (target) row = db.delete(table).where(condition).returning(fields).get();
      if (!row) return { error: "conflict" } as const;
      saveDb();
      return { row, previous: old?.slug };
    });
    if ("error" in result) return result;
    for (const url of new Set([
      "/",
      "/articles",
      "/admin",
      "/admin/images",
      `/admin/editor/${result.row.id}`,
      ...[result.previous, result.row.slug].filter(Boolean).map((s) => "/articles/" + encodeURIComponent(s!)),
    ]))
      revalidateSitePath(url);
    return { row: result.row };
  } catch {
    return { error: "failed" } as const;
  }
}
export async function createArticle(data: Draft) {
  if (!data) return { error: "invalid" } as const;
  return write(null, data);
}
export async function updateArticle(target: Target, data: Draft) {
  if (!target || !data) return { error: "invalid" } as const;
  return write(target, data);
}
export async function deleteArticle(target: Target) {
  if (!target) return { error: "invalid" } as const;
  return write(target);
}
