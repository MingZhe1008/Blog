"use client";

import type { Project } from "@/lib/projects";
import { useTranslations } from "next-intl";
import { sitePath, contentUrl } from "@/lib/site-paths";

export function ProjectsView({ projects }: { projects: Project[] }) {
  const t = useTranslations("projects");
  return (
    <main className="editorial-page projects-page">
      <header className="archive-heading">
        <h1>{t("title")}</h1>
      </header>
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
              <div className="project-badges"><span>{project.status}</span><span>{t("type")}</span></div>
              <h2>{project.title}</h2>
              <p className="project-description">{project.description}</p>
              <ul className="project-stack" aria-label="Tech stack">
                {project.tags.map(tech => <li key={tech}>{tech}</li>)}
              </ul>
              {source && <div className="project-links">
                <a className="primary-link" {...source}>{t("source")}</a>
              </div>}
            </div>
          </article>;
        })}
        {projects.length === 0 && <p>{t("empty")}</p>}
      </section>
    </main>
  );
}
