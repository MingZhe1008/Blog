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
  searchPreview?: boolean;
  bodyText?: (article: Article) => string;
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
  // The archive filters visible summaries. Site-wide search also looks inside the post.
  const terms = opts?.searchPreview ? query?.split(/\s+/) : query && [query];
  const ranks = new Map<number, number>();
  const filtered = terms ? tagged.filter(a => {
    const fields = [a.title, a.excerpt, ...(a.tags ?? [])];
    if (opts?.searchPreview) {
      const text = fields.join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    }
    const field = fields.findIndex(value => value?.toLowerCase().includes(terms[0]));
    if (field !== -1) ranks.set(a.id, field === 0 ? 0 : 1);
    else if (opts?.bodyText?.(a).toLowerCase().includes(terms[0])) ranks.set(a.id, 2);
    return ranks.has(a.id);
  }) : tagged;
  if (ranks.size) filtered.sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);

  const total = filtered.length;
  const totalPages = Math.ceil(total / limit);
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const offset = (currentPage - 1) * limit;
  const articles = filtered.slice(offset, offset + limit);

  return { articles, total, page: currentPage, totalPages };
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

// Home links include secondary tags, in the order of the five newest public posts.
export async function getHomeTopics(): Promise<string[]> {
  const recent = (await getDb())
    .select({ tags: schema.articles.tags })
    .from(schema.articles)
    .where(eq(schema.articles.status, "published"))
    .orderBy(desc(schema.articles.createdAt))
    .limit(5)
    .all();
  return [...new Set(recent.flatMap(row => row.tags ?? []))].slice(0, 8);
}

// The first tag is the archive topic. Secondary tags remain searchable and linkable.
export async function getArticleTopics(): Promise<string[]> {
  const db = await getDb();
  const all = db
    .select({ tags: schema.articles.tags })
    .from(schema.articles)
    .where(eq(schema.articles.status, "published"))
    .all();
  const topics = new Set<string>();
  for (const row of all) {
    if (row.tags?.[0]) topics.add(row.tags[0]);
  }
  return Array.from(topics).sort();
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
