"use server";
import { safeProjectUrl, validSlug } from "@/lib/admin-fields";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, saveDb, schema } from "@/lib/db";
import { withImageContentWrite } from "@/lib/image-library";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { refreshAfterWrite } from "@/lib/revalidate-site";
import { checkText, checkTextList, InvalidContent, writeFailure, nextUpdatedAt } from "@/lib/content-version";
import { validatePublication } from "@/lib/markdown-render";
import type { Article } from "@/lib/data";

type Draft = Pick<Article, "title" | "content" | "slug" | "status"> & {
  excerpt: string;
  coverImage: string;
  tags: string[];
};
type Target = Pick<Article, "id" | "updatedAt">;
function validate(data: Draft) {
  for (const key of ["title", "content", "slug", "coverImage", "excerpt"] as const) checkText(key, data[key]);
  checkTextList("tags", data.tags);
  if (!data.title.trim()) throw new InvalidContent("title", "required");
  if (!data.content.trim()) throw new InvalidContent("content", "required");
  if (!validSlug(data.slug)) throw new InvalidContent("slug");
  if (!safeProjectUrl(data.coverImage)) throw new InvalidContent("coverImage");
  if (!["draft", "published"].includes(data.status)) throw new InvalidContent("status");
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
        !target.updatedAt || target.updatedAt.includes("\0"))
    )
      return { error: "invalid" } as const;
    const images = new Set<string>();
    if (draft !== undefined) {
      validate(draft);
      if (draft.status === "published") {
        const issue = await validatePublication(draft.content, images);
        if (issue) return issue;
      }
    }
    const result = await withImageContentWrite(async () => {
      const db = await getDb();
      const old = target
        ? db
            .select({ slug: table.slug, updatedAt: table.updatedAt, content: table.content,
              coverImage: table.coverImage, excerpt: table.excerpt })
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
        const now = nextUpdatedAt(old?.updatedAt);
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
      saveDb({
        before: old ? [old.content, old.coverImage, old.excerpt] : [],
        after: draft ? [draft.content, draft.coverImage, draft.excerpt] : [],
      });
      return { row, previous: old?.slug };
    }, draft?.status === "published" ? { images, coverImage: draft.coverImage } : undefined);
    if (result.error) return { error: result.error } as const;
    const paths = new Set([
      "/",
      "/articles",
      "/admin",
      "/admin/images",
      `/admin/editor/${result.row.id}`,
      ...[result.previous, result.row.slug].filter(s => s && validSlug(s)).map(s => "/articles/" + encodeURIComponent(s!)),
    ]);
    return { row: result.row, ...refreshAfterWrite([...paths]) };
  } catch (error) {
    if (error instanceof InvalidContent) {
      const { field } = error;
      const code = field === "title" || field === "content" || field === "slug" || field === "coverImage" ? field : "invalid";
      return { error: code, ...writeFailure(error) } as const;
    }
    return { error: "failed", ...writeFailure(error) } as const;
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
