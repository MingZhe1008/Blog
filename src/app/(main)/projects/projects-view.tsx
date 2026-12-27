"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Code2, FolderGit2, FolderOpen, Github, Maximize2, RefreshCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PublicProject } from "@/lib/projects";
import { contentUrl, sitePath } from "@/lib/site-paths";
import "./projects.css";

const visibleTags = 4;
const stageKeys = new Map([
  ["持续更新", "status"], ["开发中", "developing"], ["已完成", "completed"], ["已归档", "archived"],
]);

function ProjectInfo({ project, full = false }: { project: PublicProject; full?: boolean }) {
  const t = useTranslations("projects");
  const stage = stageKeys.get(project.status);
  const tags = full ? project.tags : project.tags.slice(0, visibleTags);
  return <>
    <div className="project-meta">
      {project.status && <span className="project-status">{stage ? t(stage) : project.status}</span>}
      <span>{t("type")}</span>
    </div>
    {!full && <h2>{project.title}</h2>}
    <p className="project-description">{project.description}</p>
    {tags.length > 0 && (
      <ul className="project-stack" aria-label={t("stack")}>
        {tags.map(tag => <li key={tag}>{tag}</li>)}
      </ul>
    )}
  </>;
}

function SourceLink({ project }: { project: PublicProject }) {
  const t = useTranslations("projects");
  const Icon = /^https?:\/\/(?:www\.)?github\.com\//i.test(project.sourceUrl) ? Github : Code2;
  return (
    <a className="primary-link" href={contentUrl(project.sourceUrl)} target="_blank" rel="noopener noreferrer"
      aria-label={`${t("source")} · ${project.title} · ${t("newTab")}`}>
      <Icon size={18} aria-hidden="true" />{t("source")}
    </a>
  );
}

function ProjectCover({ project, preview }: { project: PublicProject; preview: () => void }) {
  const t = useTranslations("projects");
  const [image, setImage] = useState<"portrait" | "failed" | null>(null);
  const cover = useRef<HTMLImageElement>(null);
  function inspect(img: HTMLImageElement) {
    if (!img.naturalWidth) setImage("failed");
    else if (img.naturalWidth <= img.naturalHeight) setImage("portrait");
  }
  useEffect(() => {
    // Cached images may finish loading (or fail) before React hydrates the page.
    if (cover.current?.complete) inspect(cover.current);
  }, []);

  if (!project.coverImage || image === "failed") {
    const label = <span>{project.title}</span>;
    return image === "failed" ? (
      <button type="button" className="project-cover project-placeholder" onClick={() => setImage(null)}>
        <RefreshCw aria-hidden="true" />{label}<span>{t("imageError")}</span>
      </button>
    ) : (
      <div className="project-cover project-placeholder" aria-hidden="true">
        <FolderGit2 size={44} strokeWidth={1.2} />{label}
      </div>
    );
  }
  return (
    <button type="button" className="project-cover" data-image={image} aria-haspopup="dialog"
      aria-label={`${t("preview")} · ${project.title}`} onClick={preview}>
      <img ref={cover} className="project-cover__image" src={sitePath(project.coverImage)} alt="" loading="lazy"
        onLoad={event => inspect(event.currentTarget)} onError={() => setImage("failed")} />
      <span className="project-expand"><Maximize2 size={16} aria-hidden="true" /></span>
    </button>
  );
}

type Panel = "image" | "details";

function ProjectDialog({ project, panel, onClose }: { project: PublicProject; panel: Panel; onClose: () => void }) {
  const t = useTranslations("projects");
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const title = useId();
  const [zoom, setZoom] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
    close.current?.focus({ preventScroll: true });
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby={title} className="project-dialog" data-panel={panel} onClose={onClose}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="project-dialog__bar">
        <h2 id={title}>{project.title}</h2>
        {panel === "image" && (
          <button type="button" className="project-zoom" onClick={() => setZoom(!zoom)} aria-label={t(zoom ? "fit" : "zoom")}>
            {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
            <span>{t(zoom ? "fit" : "zoom")}</span>
          </button>
        )}
        <button ref={close} type="button" onClick={() => dialog.current?.close()} aria-label={t("close")}><X size={20} /></button>
      </div>
      {panel === "image" ? (
        <div className="project-image" data-zoom={zoom} tabIndex={zoom ? 0 : -1}
          onPointerDown={event => {
            if (!zoom || event.pointerType !== "mouse" || event.button !== 0) return;
            const el = event.currentTarget;
            el.setPointerCapture(event.pointerId);
            drag.current = { x: el.scrollLeft + event.clientX, y: el.scrollTop + event.clientY };
          }}
          onPointerMove={event => {
            if (!drag.current) return;
            event.currentTarget.scrollLeft = drag.current.x - event.clientX;
            event.currentTarget.scrollTop = drag.current.y - event.clientY;
          }}
          onLostPointerCapture={() => { drag.current = null; }}>
          <img src={sitePath(project.coverImage)} alt={project.title} draggable={false} />
        </div>
      ) : (
        <div className="project-details" tabIndex={0}>
          <ProjectInfo project={project} full />
          {project.sourceUrl && <div className="project-links"><SourceLink project={project} /></div>}
        </div>
      )}
    </dialog>
  );
}

function ProjectEntry({ project }: { project: PublicProject }) {
  const t = useTranslations("projects");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [clipped, setClipped] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const extra = project.tags.length - visibleTags;

  // Text length alone cannot predict line breaks with mixed CJK, Latin and variable card widths.
  useEffect(() => {
    if (extra > 0) return;
    const parts = body.current!.querySelectorAll("h2, .project-description, li");
    const measure = () => setClipped(Array.from(parts).some(el =>
      el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
    ));
    const observer = new ResizeObserver(measure);
    parts.forEach(el => observer.observe(el));
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [extra, project]);

  const more = extra > 0 || clipped;
  const details = extra > 0 ? `${t("details")} · ${t("moreTags", { count: extra })}` : t("details");
  return (
    <article className="project-entry">
      <ProjectCover key={project.coverImage} project={project} preview={() => setPanel("image")} />
      <div className="project-entry__body" ref={body}>
        <ProjectInfo project={project} />
        {(project.sourceUrl || more) && (
          <div className="project-links">
            {project.sourceUrl && <SourceLink project={project} />}
            {more && <button type="button" aria-haspopup="dialog" aria-label={`${details} · ${project.title}`}
              onClick={() => setPanel("details")}>{details}</button>}
          </div>
        )}
      </div>
      {panel && <ProjectDialog project={project} panel={panel} onClose={() => setPanel(null)} />}
    </article>
  );
}

export function ProjectsView({ projects }: { projects: PublicProject[] }) {
  const t = useTranslations("projects");
  return (
    <main className="editorial-page projects-page" data-count={projects.length}>
      {projects.length === 1 ? <h1 className="sr-only">{t("title")}</h1> : (
        <header className="archive-heading">
          <div><h1>{t("title")}</h1>{projects.length > 0 && <span>{t("count", { count: projects.length })}</span>}</div>
        </header>
      )}
      {projects.length ? (
        <section className="projects-list" aria-label={t("title")}>
          {projects.map(project => <ProjectEntry key={project.id} project={project} />)}
        </section>
      ) : (
        <div className="archive-empty"><FolderOpen size={38} strokeWidth={1.2} aria-hidden="true" /><p>{t("empty")}</p></div>
      )}
    </main>
  );
}
