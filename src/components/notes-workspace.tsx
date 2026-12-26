"use client";

import { useState, type ReactElement, type ReactNode } from "react";
import { usePathname, useSelectedLayoutSegment } from "next/navigation";
import type { IndexNote } from "@/lib/note-index";
import { DesktopNotes } from "./desktop-notes";
import { useSidebarState } from "./sidebar-toggle";

export function NotesWorkspace({ notes, children }: { notes: IndexNote[]; children: ReactNode }) {
  const directory = useSidebarState("notes-sidebar");
  const path = usePathname();
  const segment = useSelectedLayoutSegment();
  // Native history can change the URL without replacing the server slot.
  const [articles, setArticles] = useState(() => new Map<string, ReactElement>());
  const current = path.match(/^\/notes\/(\d+)$/)?.[1];
  if (path !== "/notes" && (!current || !notes.some(n => n.id === Number(current)))) {
    // Let the server's not-found boundary render outside the reader.
    return children;
  }

  return (
    <DesktopNotes
      remember={(href, article) =>
        setArticles(previous => new Map(previous).set(href, article))
      }
      notes={notes}
      directory={directory}
    >
      {articles.get(path) ?? (current && current === segment ? children : null)}
    </DesktopNotes>
  );
}
