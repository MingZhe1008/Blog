"use client";

import Link from "next/link";
import type { Project } from "@/lib/projects";
import { useTranslations } from "next-intl";
import { sitePath, contentUrl, appPath } from "@/lib/site-paths";

export function ProjectsView({ projects }: { projects: Project[] }) {
  const t = useTranslations("projects");
  return (
    <main className="editorial-page projects-page">
      <header className="archive-heading">
        <h1>{t("title")}</h1>
      </header>
      <section className="projects-list" aria-label={t("title")}>
        {projects.map(project => {
          const href = appPath(contentUrl(project.url || project.sourceUrl || "/projects"));
          const visit = href === "/" ? t("visitBlog") : t("visit");
          return <article className="project-entry" key={project.id}>
            <Link href={href} className="project-cover" aria-label={visit}>
              {project.coverImage ? <img className="project-cover__image" src={sitePath(project.coverImage)} alt={project.title} loading="lazy" /> : <div className="project-preview" aria-hidden="true">
                <span className="project-preview__brand">MingZhe.</span>
                <span className="project-preview__title">{project.title}</span>
                <span className="project-preview__line" /><span className="project-preview__line" />
                <span className="project-preview__tags">Blog / Notes / Projects</span>
              </div>}
            </Link>
            <div className="project-entry__body">
              <div className="project-badges"><span>{project.status}</span><span>{t("type")}</span></div>
              <h2>{project.title}</h2>
              <p className="project-description">{project.description}</p>
              <ul className="project-stack" aria-label="Tech stack">
                {project.tags.map(tech => <li key={tech}>{tech}</li>)}
              </ul>
              <div className="project-links">
                {project.sourceUrl && <a className="primary-link" href={contentUrl(project.sourceUrl)} target="_blank" rel="noopener noreferrer">{t("source")}</a>}
                {project.url && <Link className="primary-link" href={href}>{visit}</Link>}
              </div>
            </div>
          </article>;
        })}
        {projects.length === 0 && <p>{t("empty")}</p>}
      </section>
    </main>
  );
}
