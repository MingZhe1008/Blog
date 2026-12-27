"use client";
import { useState, type ReactElement } from "react";
import { NotesOverview } from "./notes-overview";
import { DesktopNotes, useWindowsNotes } from "./desktop-notes";
import type { NoteSummary } from "@/lib/notes";
import {
  notFound,
  usePathname,
  useSelectedLayoutSegment,
} from "next/navigation";
import { useLocale } from "next-intl";
import { SidebarToggle, useSidebarState } from "./sidebar-toggle";
export function NotesWorkspace({
  notes,
  sidebar,
  children,
}: {
  notes: NoteSummary[];
  sidebar: React.ReactNode;
  children: React.ReactNode;
}) {
  const { collapsed, toggle } = useSidebarState("notes-sidebar");
  const en = useLocale() === "en";
  const desktop = useWindowsNotes();
  const path = usePathname();
  const segment = useSelectedLayoutSegment();
  // Native history updates the URL without replacing the server layout slot.
  // Keep successfully loaded views for back/forward and desktop resizes.
  const [articles, setArticles] = useState(
    () => new Map<string, ReactElement>(),
  );
  const content =
    articles.get(path) ??
    (path === "/notes" && segment !== null ? (
      <NotesOverview notes={notes} />
    ) : (
      children
    ));
  // Keep the original site-level 404 outside the desktop reader.
  const detail =
    path !== "/notes" &&
    notes.some(
      (n) =>
        path === "/notes/" + n.id ||
        (/^\/notes\/\d+$/.test(path) && Number(path.slice(7)) === n.id),
    );
  if (desktop === false && path !== "/notes" && !detail) notFound();
  // The index keeps its platform layout. Every note uses the same reader.
  if (desktop || detail)
    return (
      <DesktopNotes
        remember={(href, article) =>
          setArticles((previous) => new Map(previous).set(href, article))
        }
        notes={notes}
        directory={{ collapsed, toggle }}
      >
        {path !== "/notes" &&
        path !== "/notes/" + segment &&
        !articles.has(path)
          ? null
          : content}
      </DesktopNotes>
    );
  return (
    <main
      className={`notes-workspace ${collapsed ? "is-sidebar-collapsed" : ""}`}
    >
      <aside className="notes-sidebar">
        <div className="notes-sidebar-heading">
          <span>{en ? "Directory" : "目录"}</span>
          <SidebarToggle
            collapsed={collapsed}
            onClick={toggle}
            controls="public-notes-tree"
            label={en ? "notes directory" : "笔记目录"}
          />
        </div>
        <div id="public-notes-tree" hidden={collapsed}>
          {sidebar}
        </div>
      </aside>
      <div className="notes-main">{content}</div>
    </main>
  );
}
