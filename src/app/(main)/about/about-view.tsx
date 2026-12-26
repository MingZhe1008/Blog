"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { GitHubLink } from "@/components/github-link";

type Highlights = {
  post?: { title: string; slug: string };
  note?: { title: string; id: number };
  projects: string[];
};

export function AboutView({ post, note, projects }: Highlights) {
  const en = useLocale() === "en";
  const t = useTranslations("common");
  const tools = projects.includes("Focus") && projects.includes("ToZ");
  return (
    <main className="editorial-page about-page">
      <div>
        <h1>{en ? "Hi, I’m " : "你好，我是 "}<em>MingZhe.</em></h1>
        <p>{tools
          ? en ? "I build tools for my daily work. Focus helps me find files on Windows. ToZ keeps my tasks and notes together."
               : "我做了两个日常会用到的工具。Focus 帮我在 Windows 上快速找文件，ToZ 把待办和笔记收在一起。"
          : en ? "I write about programming, AI and the tools I build." : "我写代码，也在这里记录编程语言与 AI 工具的实践。"}</p>
        <p>{en ? "I start with a concrete problem, then write down how I reproduced it, what I tried and how I checked the fix."
               : "写博客时，我会从一个具体问题讲起，把复现过程、走过的弯路和验证方法都留下来。"}</p>
        <GitHubLink label="GitHub · MingZhe1008" />
      </div>
      {(post || note || projects.length > 0) && <section className="about-links">
        <h2>{en ? "A few places to start" : "从这里读起"}</h2>
        {post && <Link href={`/articles/${encodeURIComponent(post.slug)}`}><small>{t("articles")}</small>{post.title}</Link>}
        {note && <Link href={`/notes/${note.id}`}><small>{t("notes")}</small>{note.title}</Link>}
        {projects.length > 0 && <Link href="/projects"><small>{t("projects")}</small>
          {tools && projects.includes("MingZhe 个人博客")
            ? en ? "Focus, ToZ and this blog" : "Focus、ToZ 和这个博客"
            : projects.slice(0, 3).join(en ? ", " : "、")}
        </Link>}
      </section>}
    </main>
  );
}
