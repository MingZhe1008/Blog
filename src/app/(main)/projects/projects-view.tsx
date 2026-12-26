"use client";

import type { Project } from "@/lib/projects";
import { Github } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { sitePath, contentUrl } from "@/lib/site-paths";

type PublicProject = Pick<Project, "id" | "title" | "description" | "coverImage" | "sourceUrl" | "tags" | "status">;

export function ProjectsView({ projects }: { projects: PublicProject[] }) {
  const en = useLocale() === "en";
  const status: Record<string, string> = { "持续更新": "Maintained", "开发中": "In progress", "已完成": "Completed", "已归档": "Archived" };
  const t = useTranslations("projects");
  return (
    <main className="editorial-page projects-page">
      <h1 className="sr-only">{t("title")}</h1>
      <section className="projects-list" aria-label={t("title")}>
        {projects.map(project => {
          const source = project.sourceUrl && {
            href: contentUrl(project.sourceUrl),
            target: "_blank",
            rel: "noopener noreferrer",
            "aria-label": `${t("source")} · ${project.title}`,
          };
          const cover = project.coverImage
            ? <img className="project-cover__image" src={sitePath(project.coverImage)} alt={project.title} loading="lazy" />
            : <div className="project-preview" aria-hidden="true">
                <span className="project-preview__brand">MingZhe.</span>
                <span className="project-preview__title">{project.title}</span>
                <span className="project-preview__line" /><span className="project-preview__line" />
                <span className="project-preview__tags">Blog / Notes / Projects</span>
              </div>;
          return <article className="project-entry" key={project.id}>
            {source
              ? <a className="project-cover" {...source} tabIndex={-1}>{cover}</a>
              : <div className="project-cover">{cover}</div>}
            <div className="project-entry__body">
              <div className="project-heading">
                <h2>{project.title}</h2>
                <span className="project-stage">{en ? status[project.status] ?? project.status : project.status}</span>
              </div>
              <p className="project-description">{project.description}</p>
              <ul className="project-stack" aria-label={en ? "Tech stack" : "技术栈"}>
                {project.tags.map(tech => <li key={tech}>{tech}</li>)}
              </ul>
              {source && <div className="project-links">
                <a {...source}><Github size={18} aria-hidden="true" />{t("source")}</a>
              </div>}
            </div>
          </article>;
        })}
        {projects.length === 0 && <p>{t("empty")}</p>}
      </section>
    </main>
  );
}
