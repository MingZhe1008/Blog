import { getDb, schema } from "@/lib/db";
import { eq, desc } from "drizzle-orm";


export type Article = typeof schema.articles.$inferSelect;
export type ArticleSummary = Pick<Article, "id" | "title" | "status" | "tags" | "updatedAt" | "slug" | "excerpt" | "coverImage">;

export async function getArticleById(id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return undefined;
  return (await getDb()).select().from(schema.articles).where(eq(schema.articles.id, id)).get();
}

export async function getArticleSummaries(): Promise<ArticleSummary[]> {
  return (await getDb()).select({ id: schema.articles.id, title: schema.articles.title,
    slug:schema.articles.slug,excerpt:schema.articles.excerpt,coverImage:schema.articles.coverImage,status: schema.articles.status, tags: schema.articles.tags, updatedAt: schema.articles.updatedAt,
  }).from(schema.articles).orderBy(desc(schema.articles.updatedAt)).all();
}

export async function getPublishedArticles(opts?: {
  tags?: string[];
  page?: number;
  limit?: number;
  query?: string;
}) {
  const db = await getDb();
  const { tags, page = 1, limit = 10 } = opts ?? {};

  const all = db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.status, "published"))
    .orderBy(desc(schema.articles.createdAt))
    .all();

  const tagged = tags?.length
    ? all.filter((a) => tags.some((t) => (a.tags ?? []).includes(t)))
    : all;
  const query = opts?.query?.trim().toLocaleLowerCase();
  const filtered = query ? tagged.filter(a =>
    [a.title, a.excerpt, a.content, ...(a.tags ?? [])].join(" ").toLocaleLowerCase().includes(query)
  ) : tagged;

  const total = filtered.length;
  const offset = (page - 1) * limit;
  const articles = filtered.slice(offset, offset + limit);

  return { articles, total, page, totalPages: Math.ceil(total / limit) };
}

export async function getArticleBySlug(slug: string) {
  const db = await getDb();
  return db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.slug, slug))
    .get();
}

export async function getAllArticles() {
  const db = await getDb();
  return db
    .select()
    .from(schema.articles)
    .orderBy(desc(schema.articles.updatedAt))
    .all();
}

export async function getAllTags(): Promise<string[]> {
  const db = await getDb();
  const all = db
    .select({ tags: schema.articles.tags })
    .from(schema.articles)
    .where(eq(schema.articles.status, "published"))
    .all();
  const tagSet = new Set<string>();
  for (const row of all) {
    for (const tag of row.tags ?? []) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).sort();
}

export async function getAdjacentArticles(slug: string) {
  const db = await getDb();
  const published = db
    .select({ slug: schema.articles.slug, title: schema.articles.title })
    .from(schema.articles)
    .where(eq(schema.articles.status, "published"))
    .orderBy(desc(schema.articles.createdAt))
    .all();

  const idx = published.findIndex((a) => a.slug === slug);
  return {
    prev: idx < published.length - 1 ? published[idx + 1] : null,
    next: idx > 0 ? published[idx - 1] : null,
  };
}

// Raw DB ops (no revalidation) — used by server actions
