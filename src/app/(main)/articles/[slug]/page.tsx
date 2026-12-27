import { getArticleBySlug, getAdjacentArticles } from "@/lib/data";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { MDXContent } from "@/components/mdx-renderer";
import { PostView } from "./post-view";
import { readingMinutes } from "@/lib/reading-minutes";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ slug: string }>;
}

function articleSlug(segment:string){
 // App Router provides the encoded route segment, even for literal percent signs.
 try{return decodeURIComponent(segment)}catch{notFound()}
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug=articleSlug((await params).slug);
  const article = await getArticleBySlug(slug);
  if (!article || article.status!=="published") return { title: "Not Found" };
  return {
    title: article.title,
    description: article.excerpt ?? undefined,
    openGraph: {
      title: article.title,
      description: article.excerpt ?? undefined,
      type: "article",
      publishedTime: article.createdAt,
      modifiedTime: article.updatedAt,
      tags: article.tags ?? [],
    },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const slug=articleSlug((await params).slug);
  const article = await getArticleBySlug(slug);
  if (!article || article.status !== "published") notFound();

  const { prev, next } = await getAdjacentArticles(slug);
  const { title, createdAt, tags, content } = article;

  return (
    <PostView key={slug} article={{ title, createdAt, tags }} minutes={readingMinutes(content)} prev={prev} next={next}>
      <MDXContent source={content} articleTitle={title} />
    </PostView>
  );
}
