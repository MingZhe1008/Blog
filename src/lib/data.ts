import { getDb, schema } from "@/lib/db";
import { validSqlText } from "./content-version";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";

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

const table = schema.articles;
const published = eq(table.status, "published");
const newest = [desc(table.createdAt), asc(table.id)];
const summaryFields = { id: table.id, title: table.title, excerpt: table.excerpt, tags: table.tags };

function pagination(total: number, requested: number, limit: number) {
  const totalPages = Math.ceil(total / limit);
  const page = Math.max(1, Math.min(requested, totalPages));
  return { total, totalPages, page, offset: (page - 1) * limit };
}

// Archive filters apply to visible summary text. Only the current page needs
// full bodies to compute reading time. Preserve Unicode case folding in JS.
export async function getPublishedArticles(opts?: {
  tags?: string[]; page?: number; limit?: number; query?: string; searchPreview?: boolean;
}) {
  const db = await getDb();
  const { page = 1, limit = 10 } = opts ?? {};
  const tags = opts?.tags?.filter(validSqlText);
  if (opts?.tags?.length && !tags?.length) return { articles: [], total: 0, page: 1, totalPages: 0 };
  const filter = tags?.length ? and(published, sql`exists (
    select 1 from json_each(${table.tags}) as tag where ${inArray(sql`tag.value`, tags)}
  )`) : published;
  const terms = opts?.query?.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = terms?.length
    ? db.select(summaryFields).from(table).where(filter).orderBy(...newest).all().filter(row => {
        const text = [row.title, row.excerpt, ...(row.tags ?? [])].join(" ").toLowerCase();
        return terms.every(term => text.includes(term));
      })
    : undefined;
  const total = matches?.length ?? db.select({ total: count() }).from(table).where(filter).get()!.total;
  const { offset, ...info } = pagination(total, page, limit);
  const ids = matches?.slice(offset, offset + limit).map(row => row.id);
  const articles = total ? db.select().from(table).where(ids ? and(published, inArray(table.id, ids)) : filter)
    .orderBy(...newest).limit(limit).offset(ids ? 0 : offset).all() : [];
  return { articles, ...info };
}

export type SearchArticle = Pick<Article, "id" | "title" | "slug" | "excerpt" | "tags"> & { content?: string };

// Rank before truncating. When summaries already fill the result list no
// bodies are needed. Otherwise read candidates in small, newest-first groups.
export async function getPublishedArticlesForSearch(term: string, limit: number, bodyText: (content: string) => string) {
  const db = await getDb();
  const summaries = db.select({ ...summaryFields, slug: table.slug }).from(table)
    .where(published).orderBy(...newest).all();
  const titles: SearchArticle[] = [], metadata: SearchArticle[] = [], remaining: SearchArticle[] = [];
  for (const row of summaries) {
    if (row.title.toLowerCase().includes(term)) titles.push(row);
    else if ([row.excerpt, ...(row.tags ?? [])].some(value => value?.toLowerCase().includes(term))) metadata.push(row);
    else remaining.push(row);
  }
  const results = [...titles, ...metadata].slice(0, limit);
  const batch = 16;
  for (let i = 0; results.length < limit && i < remaining.length; i += batch) {
    const group = remaining.slice(i, i + batch);
    const rows = db.select({ id: table.id, content: table.content }).from(table)
      .where(and(published, inArray(table.id, group.map(row => row.id)))).all();
    const bodies = new Map(rows.map(row => [row.id, row.content]));
    for (const row of group) {
      const content = bodies.get(row.id);
      if (content && bodyText(content).toLowerCase().includes(term)) results.push({ ...row, content });
      if (results.length === limit) break;
    }
  }
  return results;
}

export async function getArticleBySlug(slug: string) {
  if (!validSqlText(slug)) return undefined;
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
    .orderBy(...newest)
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
